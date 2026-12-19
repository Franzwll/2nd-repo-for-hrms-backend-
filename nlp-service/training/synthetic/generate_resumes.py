"""Resume generation runner, verification loop, summary table, and CLI."""
from __future__ import annotations

import argparse
import os
import re
import threading
import time
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from training.synthetic.catalog import SECTION_NAME_OPTIONS
from training.synthetic.failover import AllProvidersExhausted, ProviderPool
from training.synthetic.jsonl import (
    append_jsonl,
    read_jsonl,
    read_jsonl_tolerant,
    truncate_broken_tail,
)
from training.synthetic.prompts import SYSTEM_PROMPT, build_user_prompt
from training.synthetic.providers import (
    AuthError,
    BadRequest,
    ProviderError,
    ProviderSpec,
    QuotaExhausted,
    RateLimited,
    ServerError,
    call_openai_compat,
    load_env,
    load_providers,
)
from training.synthetic.reply import ReplyFormatError, parse_reply
from training.synthetic.spans import normalize_text
from training.synthetic.verify import verify_resume

_PERSONAL_DETAILS_HEADINGS = frozenset(
    heading.strip().lower() for heading in SECTION_NAME_OPTIONS["personal_details"]
)

_MAX_CONSECUTIVE_PROVIDER_ERRORS = 5


def _feedback_suffix(reasons: Sequence[str]) -> str:
    """Retry instruction listing missing strings and forbidden words, max 10 each."""
    missing = [
        reason.split(":", 1)[1]
        for reason in reasons
        if reason.startswith("missing_fact:")
    ][:10]
    forbidden = [
        reason.split(":", 1)[1]
        for reason in reasons
        if reason.startswith("leaked_internal_name:")
    ][:10]
    if not missing and not forbidden:
        return ""
    return (
        "\n\nYour previous reply was rejected. It was missing these exact "
        f"strings: {missing}. It also used these forbidden words: {forbidden}. "
        "Rewrite the resume and include each missing string exactly, character "
        "for character, in the right section (projects and awards go under "
        "their own heading). Do not use the forbidden words."
    )


class _ErrorLimitReached(Exception):
    """Raised inside the provider callback to stop the run after too many errors."""


def _error_reason(exc: ProviderError) -> str:
    """Short plain-words reason for a provider error progress line."""
    lowered = str(exc).lower()
    if isinstance(exc, QuotaExhausted):
        return "http 429 tokens per day"
    if isinstance(exc, RateLimited):
        return "http 429 rate limited"
    if isinstance(exc, AuthError):
        return "http 401/403 authentication error"
    if isinstance(exc, ServerError):
        if "timeout" in lowered or "timed out" in lowered:
            return "timeout"
        match = re.search(r"http (\d{3})", lowered)
        if match:
            return f"http {match.group(1)} server error"
        return "network error"
    match = re.search(r"http (\d{3})", lowered)
    if match:
        return f"http {match.group(1)} bad request"
    return "bad request"


@dataclass(frozen=True)
class RunSummary:
    """Counts and per-model breakdown returned by `generate_resumes`."""

    attempted: int
    verified: int
    failed_final: int
    skipped: int
    stopped_early: bool
    per_model: dict[str, dict[str, int]]


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _make_row(
    *,
    profile_id: str,
    attempt: int,
    provider: str | None,
    model: str | None,
    status: str,
    reasons: list[str],
    raw: str,
    text: str,
    spans: list[dict],
) -> dict:
    return {
        "id": profile_id,
        "attempt": attempt,
        "provider": provider,
        "model": model,
        "status": status,
        "reasons": reasons,
        "raw": raw,
        "text": text,
        "spans": spans,
        "ts": _utc_now_iso(),
    }


def _record_model_stat(
    per_model: dict[str, dict[str, int]], row: dict
) -> None:
    status = row.get("status")
    if status == "failed_final":
        return
    provider = row.get("provider")
    model = row.get("model")
    if provider and model:
        key = f"{provider}/{model}"
    elif status == "error":
        key = "unknown/unknown"
    else:
        return

    bucket = per_model.setdefault(
        key, {"attempts": 0, "verified": 0, "rejected": 0, "errors": 0}
    )
    bucket["attempts"] += 1
    if status == "verified":
        bucket["verified"] += 1
    elif status == "rejected":
        bucket["rejected"] += 1
    elif status == "error":
        bucket["errors"] += 1


def _attempt_routing(
    attempt: int, first_provider: str | None, third_provider: str | None
) -> tuple[str | None, frozenset[str]]:
    if attempt == 1:
        return None, frozenset()
    if attempt == 2:
        return first_provider, frozenset()
    if attempt == 3:
        excluded = frozenset({first_provider}) if first_provider else frozenset()
        return None, excluded
    if third_provider:
        return third_provider, frozenset()
    excluded = frozenset({first_provider}) if first_provider else frozenset()
    return None, excluded


def _find_contact_target_index(
    sections: Sequence[dict], include_personal_details: bool, preferred_heading: str
) -> int | None:
    if not include_personal_details:
        return next(
            (
                idx
                for idx, section in enumerate(sections)
                if section["heading"].strip().lower() == "contact"
            ),
            None,
        )
    preferred = preferred_heading.strip().lower()
    exact = next(
        (
            idx
            for idx, section in enumerate(sections)
            if section["heading"].strip().lower() == preferred
        ),
        None,
    )
    if exact is not None:
        return exact
    return next(
        (
            idx
            for idx, section in enumerate(sections)
            if section["heading"].strip().lower() in _PERSONAL_DETAILS_HEADINGS
        ),
        None,
    )


def insert_personal_details(profile: dict, sections: Sequence[dict]) -> list[dict]:
    """Insert script-owned name, email, and phone lines into Personal Details or Contact."""
    person = profile["person"]
    pairs = (
        (f"Full Name: {person['full_name']}", person["full_name"]),
        (f"Email: {person['email']}", person["email"]),
        (f"Phone: {person['phone']}", person["phone"]),
    )
    copied = [
        {"heading": section["heading"], "lines": list(section["lines"])}
        for section in sections
    ]
    style = profile["style"]
    include_pd = style["include_personal_details"]
    pd_heading = style["section_names"].get("personal_details") or "Personal Details"
    default_heading = pd_heading if include_pd else "Contact"

    target_idx = _find_contact_target_index(copied, include_pd, pd_heading)
    if target_idx is None:
        copied.insert(0, {"heading": default_heading, "lines": [line for line, _ in pairs]})
        return copied

    existing = normalize_text("\n".join(copied[target_idx]["lines"]))
    to_add = [line for line, value in pairs if normalize_text(value) not in existing]
    copied[target_idx]["lines"] = [*to_add, *copied[target_idx]["lines"]]
    return copied


def check_providers(specs: list[ProviderSpec], env: dict[str, str]) -> None:
    """Test each provider with a tiny prompt and print diagnostic results."""
    test_system = "You are a helpful assistant."
    test_user = "Reply with the word OK"
    
    print(f"{'Provider':<20} {'Model':<30} {'Status':<8} {'Seconds':<8} Result")
    print("-" * 100)
    
    for spec in specs:
        api_key = env.get(spec.api_key_env, "")
        if not api_key:
            print(f"{spec.name:<20} {spec.model:<30} {'N/A':<8} {'0.00':<8} no API key")
            continue
        
        start = time.time()
        status = "N/A"
        result_msg = ""
        
        try:
            response = call_openai_compat(spec, api_key, test_system, test_user, timeout=60.0)
            elapsed = time.time() - start
            status = "200"
            if response.strip():
                result_msg = "works"
            else:
                result_msg = "empty response"
        except AuthError as exc:
            elapsed = time.time() - start
            status = "401/403"
            result_msg = "bad key"
        except QuotaExhausted as exc:
            elapsed = time.time() - start
            status = "429"
            result_msg = "quota used for the day"
        except RateLimited as exc:
            elapsed = time.time() - start
            status = "429"
            result_msg = "rate limited"
        except BadRequest as exc:
            elapsed = time.time() - start
            status = "4xx"
            msg = str(exc).lower()
            if "not found" in msg or "does not exist" in msg:
                result_msg = "model not found"
            else:
                result_msg = "bad request"
        except ServerError as exc:
            elapsed = time.time() - start
            status = "5xx"
            result_msg = "server error"
        except (TimeoutError, Exception) as exc:
            elapsed = time.time() - start
            status = "timeout"
            if elapsed >= 59.0:
                result_msg = "timeout"
            else:
                result_msg = f"error: {type(exc).__name__}"
        
        print(f"{spec.name:<20} {spec.model:<30} {status:<8} {elapsed:<8.2f} {result_msg}")


def generate_resumes(
    profiles_path: Path,
    results_path: Path,
    pool: ProviderPool,
    workers: int = 1,
    limit: int | None = None,
    rotate_start: bool = False,
    retry_failed: bool = False,
    regenerate_ids: set[str] | None = None,
    max_attempts: int = 4,
) -> RunSummary:
    """Generate and verify synthetic resumes from `profiles_path` into `results_path`."""
    if workers < 1:
        raise ValueError(f"workers must be at least 1, got {workers}")
    if limit is not None and limit < 0:
        raise ValueError(f"limit must be non-negative, got {limit}")
    if max_attempts < 1:
        raise ValueError(f"max_attempts must be at least 1, got {max_attempts}")

    profiles_path = Path(profiles_path)
    results_path = Path(results_path)

    existing = read_jsonl_tolerant(results_path)
    truncate_broken_tail(results_path)
    latest_status: dict[str, str] = {}
    for row in existing:
        rid = row.get("id")
        status = row.get("status")
        if isinstance(rid, str) and isinstance(status, str):
            latest_status[rid] = status

    all_profiles = read_jsonl(profiles_path)
    forced = set(regenerate_ids or ())
    known_ids = {profile["id"] for profile in all_profiles}
    unknown = forced - known_ids
    if unknown:
        raise ValueError(f"unknown ids: {sorted(unknown)}")

    pending: list[tuple[int, dict]] = []
    skipped = 0
    for idx, profile in enumerate(all_profiles):
        if profile["id"] in forced:
            pending.append((idx, profile))
            continue
        status = latest_status.get(profile["id"])
        if status == "verified" or (status == "failed_final" and not retry_failed):
            skipped += 1
            continue
        pending.append((idx, profile))

    if limit is not None:
        pending = pending[:limit]

    write_lock = threading.Lock()
    stop_event = threading.Event()
    per_model: dict[str, dict[str, int]] = {}
    error_lock = threading.Lock()
    error_streak = 0

    def record_row(row: dict) -> None:
        with write_lock:
            append_jsonl(results_path, row)
            _record_model_stat(per_model, row)

    def process_one(item: tuple[int, dict]) -> tuple[bool, bool, bool]:
        nonlocal error_streak
        idx, profile = item
        if stop_event.is_set():
            return False, False, False

        profile_id = profile["id"]
        user_prompt = build_user_prompt(profile)
        retry_note = ""
        start_index = idx if rotate_start else 0

        first_provider: str | None = None
        third_provider: str | None = None
        had_recorded_attempt = False
        attempt = 1

        def on_provider_error(provider_name: str, exc: Exception) -> None:
            nonlocal had_recorded_attempt, error_streak
            reason = _error_reason(exc)  # type: ignore[arg-type]
            print(
                f"[{profile_id}] attempt {attempt}/{max_attempts} -> "
                f"{provider_name} error: {reason}"
            )
            row = _make_row(
                profile_id=profile_id,
                attempt=attempt,
                provider=getattr(exc, "provider", provider_name),
                model=getattr(exc, "model", None),
                status="error",
                reasons=[str(exc)],
                raw="",
                text="",
                spans=[],
            )
            record_row(row)
            had_recorded_attempt = True
            with error_lock:
                error_streak += 1
                streak = error_streak
            if streak >= _MAX_CONSECUTIVE_PROVIDER_ERRORS:
                stop_event.set()
                print(
                    f"Stopping: {streak} provider errors in a row with no "
                    "verified or rejected reply."
                )
                raise _ErrorLimitReached

        while attempt <= max_attempts:
            if stop_event.is_set():
                return had_recorded_attempt, False, False

            prefer, exclude = _attempt_routing(attempt, first_provider, third_provider)
            attempt_start = time.time()
            try:
                completion = pool.complete(
                    SYSTEM_PROMPT,
                    user_prompt + retry_note,
                    start_index=start_index,
                    prefer=prefer,
                    exclude=exclude,
                    on_error=on_provider_error,
                )
                elapsed = time.time() - attempt_start
                print(f"[{profile_id}] attempt {attempt}/{max_attempts} -> {completion.provider}/{completion.model} ({elapsed:.2f}s)")
            except _ErrorLimitReached:
                return had_recorded_attempt, False, False
            except BadRequest:
                continue
            except AllProvidersExhausted:
                elapsed = time.time() - attempt_start
                print(f"[{profile_id}] attempt {attempt}/{max_attempts} -> all providers exhausted ({elapsed:.2f}s)")
                stop_event.set()
                return had_recorded_attempt, False, False

            if attempt == 1:
                first_provider = completion.provider
            elif attempt == 3:
                third_provider = completion.provider

            try:
                sections = parse_reply(completion.text)
            except ReplyFormatError as exc:
                row = _make_row(
                    profile_id=profile_id,
                    attempt=attempt,
                    provider=completion.provider,
                    model=completion.model,
                    status="rejected",
                    reasons=[f"reply_format:{exc}"],
                    raw=completion.text,
                    text="",
                    spans=[],
                )
                record_row(row)
                had_recorded_attempt = True
                with error_lock:
                    error_streak = 0
                retry_note = ""
                attempt += 1
                continue

            sections = insert_personal_details(profile, sections)
            verdict = verify_resume(profile, sections)
            if verdict.ok:
                row = _make_row(
                    profile_id=profile_id,
                    attempt=attempt,
                    provider=completion.provider,
                    model=completion.model,
                    status="verified",
                    reasons=[],
                    raw=completion.text,
                    text=verdict.text,
                    spans=verdict.spans,
                )
                record_row(row)
                with error_lock:
                    error_streak = 0
                return True, True, False

            row = _make_row(
                profile_id=profile_id,
                attempt=attempt,
                provider=completion.provider,
                model=completion.model,
                status="rejected",
                reasons=verdict.reasons,
                raw=completion.text,
                text=verdict.text,
                spans=[],
            )
            record_row(row)
            had_recorded_attempt = True
            with error_lock:
                error_streak = 0
            retry_note = _feedback_suffix(verdict.reasons)
            attempt += 1

        final_row = _make_row(
            profile_id=profile_id,
            attempt=max_attempts,
            provider=None,
            model=None,
            status="failed_final",
            reasons=["max_attempts_exceeded"],
            raw="",
            text="",
            spans=[],
        )
        record_row(final_row)
        return True, False, True

    outcomes: list[tuple[bool, bool, bool]] = []
    if workers == 1:
        for item in pending:
            if stop_event.is_set():
                break
            outcomes.append(process_one(item))
    else:
        with ThreadPoolExecutor(max_workers=workers) as executor:
            futures = [executor.submit(process_one, item) for item in pending]
            for fut in futures:
                outcomes.append(fut.result())

    attempted = sum(1 for had_attempt, _, _ in outcomes if had_attempt)
    verified = sum(1 for _, ok, _ in outcomes if ok)
    failed_final = sum(1 for _, _, failed in outcomes if failed)

    return RunSummary(
        attempted=attempted,
        verified=verified,
        failed_final=failed_final,
        skipped=skipped,
        stopped_early=stop_event.is_set(),
        per_model=per_model,
    )


def summarize(results_path: Path) -> dict[str, dict[str, float]]:
    """Aggregate attempt, verified, rejected, error counts and rejection rate per model."""
    rows = read_jsonl_tolerant(Path(results_path))
    raw_stats: dict[str, dict[str, int]] = {}
    for row in rows:
        _record_model_stat(raw_stats, row)

    table: dict[str, dict[str, float]] = {}
    for key, counts in sorted(raw_stats.items()):
        attempts = counts["attempts"]
        rejection_rate = counts["rejected"] / attempts if attempts > 0 else 0.0
        table[key] = {
            "attempts": float(attempts),
            "verified": float(counts["verified"]),
            "rejected": float(counts["rejected"]),
            "errors": float(counts["errors"]),
            "rejection_rate": float(rejection_rate),
        }
    return table


def _format_summary_table(table: dict[str, dict[str, float]]) -> str:
    if not table:
        return "No model attempts recorded."
    headers = ("provider/model", "attempts", "verified", "rejected", "errors", "rejection_rate")
    rows = [
        (
            model_key,
            str(int(stats["attempts"])),
            str(int(stats["verified"])),
            str(int(stats["rejected"])),
            str(int(stats["errors"])),
            f"{stats['rejection_rate']:.1%}",
        )
        for model_key, stats in table.items()
    ]
    widths = [
        max(len(headers[i]), *(len(row[i]) for row in rows))
        for i in range(len(headers))
    ]
    sep = "  "
    lines = [
        sep.join(headers[i].ljust(widths[i]) for i in range(len(headers))),
        sep.join("-" * widths[i] for i in range(len(headers))),
    ]
    for row in rows:
        lines.append(
            sep.join(
                row[i].ljust(widths[i]) if i == 0 else row[i].rjust(widths[i])
                for i in range(len(headers))
            )
        )
    return "\n".join(lines)


def _print_provider_states(pool: ProviderPool) -> None:
    """Print each provider's state and when it should be usable again."""
    print("Provider state:")
    for item in pool.state_report():
        if item.usable_at is None or item.seconds_left is None:
            when = "not usable again this run"
        else:
            stamp = datetime.fromtimestamp(item.usable_at, tz=timezone.utc)
            when = (
                f"usable again at {stamp.isoformat(timespec='seconds')} "
                f"(in {item.seconds_left:.0f} s)"
            )
        reason = f" ({item.reason})" if item.reason else ""
        print(f"  {item.name:<12} {item.state:<10} {when}{reason}")


def _load_runtime_env() -> dict[str, str]:
    env = dict(os.environ)
    env_file = Path(".env")
    if not env_file.exists():
        candidate = Path(__file__).resolve().parents[2] / ".env"
        if candidate.exists():
            env_file = candidate
    for key, value in load_env(env_file).items():
        if value:
            env[key] = value
    return env


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for generating and verifying synthetic resumes."""
    parser = argparse.ArgumentParser(
        description="Generate and verify synthetic resume text using configured free LLM APIs."
    )
    parser.add_argument(
        "--profiles",
        type=Path,
        default=Path("data/synthetic/profiles.jsonl"),
        help="Input profiles JSONL path",
    )
    parser.add_argument(
        "--results",
        type=Path,
        default=Path("data/synthetic/results.jsonl"),
        help="Output results JSONL path",
    )
    parser.add_argument(
        "--providers",
        type=Path,
        default=Path("training/synthetic/providers.json"),
        help="Provider configuration JSON path",
    )
    parser.add_argument(
        "--workers",
        type=int,
        choices=(1, 2, 3),
        default=1,
        help="Number of worker threads (1-3)",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Maximum number of pending profiles to process",
    )
    parser.add_argument(
        "--rotate-start",
        action="store_true",
        help="Rotate starting provider by profile index",
    )
    parser.add_argument(
        "--retry-failed",
        action="store_true",
        help="Reprocess ids whose latest row is failed_final",
    )
    parser.add_argument(
        "--regenerate-ids",
        nargs="+",
        default=None,
        metavar="ID",
        help="Reprocess these ids even if their latest row is verified",
    )
    parser.add_argument(
        "--check-providers",
        action="store_true",
        help="Test each provider with a tiny prompt and exit",
    )
    args = parser.parse_args(argv)

    env = _load_runtime_env()
    specs = load_providers(args.providers, env)

    if args.check_providers:
        check_providers(specs, env)
        return 0

    def caller(spec: ProviderSpec, system: str, user: str) -> str:
        return call_openai_compat(spec, env[spec.api_key_env], system, user)

    pool = ProviderPool(
        specs,
        caller,
        state_path=Path("data/synthetic/provider_state.json"),
    )
    summary = generate_resumes(
        args.profiles,
        args.results,
        pool,
        workers=args.workers,
        limit=args.limit,
        rotate_start=args.rotate_start,
        retry_failed=args.retry_failed,
        regenerate_ids=set(args.regenerate_ids or ()),
    )
    print(
        f"Run complete: attempted={summary.attempted}, verified={summary.verified}, "
        f"failed_final={summary.failed_final}, skipped={summary.skipped}, "
        f"stopped_early={summary.stopped_early}"
    )
    print(_format_summary_table(summarize(args.results)))
    if summary.stopped_early:
        _print_provider_states(pool)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
