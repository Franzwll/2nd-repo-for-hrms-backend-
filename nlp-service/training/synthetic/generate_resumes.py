"""Resume generation runner, verification loop, summary table, and CLI."""
from __future__ import annotations

import argparse
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from training.synthetic.failover import AllProvidersExhausted, ProviderPool
from training.synthetic.jsonl import (
    append_jsonl,
    read_jsonl,
    read_jsonl_tolerant,
    truncate_broken_tail,
)
from training.synthetic.prompts import SYSTEM_PROMPT, build_user_prompt
from training.synthetic.providers import (
    BadRequest,
    ProviderSpec,
    call_openai_compat,
    load_env,
    load_providers,
)
from training.synthetic.reply import ReplyFormatError, parse_reply
from training.synthetic.verify import verify_resume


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


def generate_resumes(
    profiles_path: Path,
    results_path: Path,
    pool: ProviderPool,
    workers: int = 1,
    limit: int | None = None,
    rotate_start: bool = False,
    retry_failed: bool = False,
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
    pending: list[tuple[int, dict]] = []
    skipped = 0
    for idx, profile in enumerate(all_profiles):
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

    def record_row(row: dict) -> None:
        with write_lock:
            append_jsonl(results_path, row)
            _record_model_stat(per_model, row)

    def process_one(item: tuple[int, dict]) -> tuple[bool, bool, bool]:
        idx, profile = item
        if stop_event.is_set():
            return False, False, False

        profile_id = profile["id"]
        user_prompt = build_user_prompt(profile)
        start_index = idx if rotate_start else 0

        first_provider: str | None = None
        third_provider: str | None = None
        had_recorded_attempt = False

        for attempt in range(1, max_attempts + 1):
            if stop_event.is_set():
                return had_recorded_attempt, False, False

            prefer, exclude = _attempt_routing(attempt, first_provider, third_provider)
            try:
                completion = pool.complete(
                    SYSTEM_PROMPT,
                    user_prompt,
                    start_index=start_index,
                    prefer=prefer,
                    exclude=exclude,
                )
            except AllProvidersExhausted:
                stop_event.set()
                return had_recorded_attempt, False, False
            except BadRequest as exc:
                row = _make_row(
                    profile_id=profile_id,
                    attempt=attempt,
                    provider=getattr(exc, "provider", None),
                    model=getattr(exc, "model", None),
                    status="error",
                    reasons=[str(exc)],
                    raw="",
                    text="",
                    spans=[],
                )
                record_row(row)
                had_recorded_attempt = True
                continue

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
                continue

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
    args = parser.parse_args(argv)

    env = _load_runtime_env()
    specs = load_providers(args.providers, env)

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
    )
    print(
        f"Run complete: attempted={summary.attempted}, verified={summary.verified}, "
        f"failed_final={summary.failed_final}, skipped={summary.skipped}, "
        f"stopped_early={summary.stopped_early}"
    )
    print(_format_summary_table(summarize(args.results)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
