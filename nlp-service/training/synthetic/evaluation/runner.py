"""Run evaluation cases through the service: score, verify, reclassify."""
from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import platform
import shutil
import subprocess
import time

from training.synthetic.evaluation.cases import EvalCase, load_eval_cases
from training.synthetic.evaluation.client import (
    DEFAULT_SCREENING_SETTINGS,
    CallRecord,
    ServiceClient,
    ServiceDown,
)
from training.synthetic.skill_labels import _git_commit


@dataclass(frozen=True)
class RunSummary:
    """Counts from one run_cases invocation."""

    applicants: int
    skipped: int
    failures: int
    calls: int


def service_fingerprint(app_dir: Path | None = None) -> tuple[str, int]:
    """SHA-256 over every file under the service app dir (sorted relative paths)."""
    root = Path(app_dir) if app_dir is not None else Path(__file__).resolve().parents[3] / "app"
    files = sorted(
        (
            path
            for path in root.rglob("*")
            if path.is_file()
            and "__pycache__" not in path.parts
            and path.suffix != ".pyc"
        ),
        key=lambda path: path.relative_to(root).as_posix(),
    )
    digest = hashlib.sha256()
    for path in files:
        digest.update(path.relative_to(root).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest(), len(files)


def _service_dirty(app_dir: Path | None = None) -> bool | None:
    root = Path(app_dir) if app_dir is not None else Path(__file__).resolve().parents[3] / "app"
    for parent in (root.resolve(), *root.resolve().parents):
        if (parent / ".git").exists():
            try:
                result = subprocess.run(
                    [
                        "git",
                        "-C",
                        str(parent),
                        "status",
                        "--porcelain",
                        "--",
                        "nlp-service/app",
                    ],
                    capture_output=True,
                    text=True,
                    timeout=30,
                    check=True,
                )
            except (OSError, subprocess.SubprocessError):
                return None
            return bool(result.stdout.strip())
    return None


def _tesseract_info() -> tuple[bool, str | None]:
    """Locate Tesseract via PATH or the default Windows install path."""
    found = shutil.which("tesseract")
    candidates = [found] if found else []
    candidates.append(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            try:
                result = subprocess.run(
                    [str(candidate), "--version"],
                    capture_output=True,
                    text=True,
                    timeout=15,
                    check=False,
                )
            except (OSError, subprocess.SubprocessError):
                continue
            lines = (result.stdout or result.stderr).strip().splitlines()
            if result.returncode == 0 and lines:
                return True, lines[0].strip()
            return False, None
    return False, None


def stratified_sample(cases, n: int, seed: int = 20261201):
    """Deterministic stratified sample by (resume_format x resume_layout).

    Proportional allocation; at least one per non-empty stratum when n allows.
    Returns (ids sorted, strata table rows). Only applicants with a case count.
    """
    import random as _random

    cases = list(cases)
    if n <= 0:
        return [], []
    n = min(n, len(cases))
    groups: dict[tuple[str, str], list[str]] = {}
    for case in cases:
        groups.setdefault((case.resume_format, case.resume_layout), []).append(case.applicant_id)
    strata_keys = sorted(groups)
    total = len(cases)
    alloc = {key: 0 for key in strata_keys}
    if n >= len(strata_keys):
        for key in strata_keys:
            alloc[key] = 1
    remaining = n - sum(alloc.values())
    while remaining > 0:
        candidates = [key for key in strata_keys if alloc[key] < len(groups[key])]
        if not candidates:
            break
        # largest deficit, tie-break by stratum order (earliest wins via negative index in max)
        best = max(candidates, key=lambda key: (n * len(groups[key]) / total - alloc[key], -strata_keys.index(key)))
        alloc[best] += 1
        remaining -= 1
    rng = _random.Random(seed)
    selected: list[str] = []
    table = []
    for key in strata_keys:
        ids = sorted(groups[key])
        chosen = rng.sample(ids, alloc[key]) if alloc[key] else []
        selected.extend(chosen)
        table.append(
            {
                "stratum": f"{key[0]} x {key[1]}",
                "resume_format": key[0],
                "resume_layout": key[1],
                "population": len(ids),
                "sampled": len(chosen),
                "ids": sorted(chosen),
            }
        )
    return sorted(selected), table


def _next_unfinished(items, done_ids, limit, key):
    """Items not in done_ids (in order), truncated to limit when given."""
    remaining = [item for item in items if key(item) not in done_ids]
    return remaining[:limit] if limit is not None else remaining


def oracle_profile(case: EvalCase) -> dict:
    """Resume profile built only from case facts (never answer-key fields)."""
    facts = case.facts or {}
    return {
        "name": case.applicant_name,
        "personal_information": {"name": case.applicant_name},
        "education": facts.get("education") or [],
        "work_history": [
            {"title": title} for title in facts.get("job_titles") or []
        ],
        "certifications": facts.get("certifications") or [],
        "skills": facts.get("skills") or [],
    }


def _tesseract_found(health: dict) -> bool | None:
    if not isinstance(health, dict):
        return None
    for key, value in health.items():
        if "tesseract" in str(key).lower():
            return bool(value)
        found = _tesseract_found(value)  # type: ignore[arg-type]
        if found is not None:
            return found
    return None


def _library_versions() -> dict:
    versions: dict[str, str] = {"python": platform.python_version()}
    for name in ("httpx", "fastapi"):
        try:
            import importlib.metadata

            versions[name] = importlib.metadata.version(name)
        except Exception:  # noqa: BLE001 - informational only
            versions[name] = "unknown"
    return versions


def _dictionary_fingerprint(data_dir: Path) -> str | None:
    path = Path(data_dir) / "skill_labels.jsonl"
    if not path.exists():
        return None
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("record") == "header":
            return row.get("dictionary_fingerprint")
    return None


def _read_response_rows(path: Path) -> list[dict]:
    rows: list[dict] = []
    if not Path(path).exists():
        return rows
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def run_cases(
    cases: Sequence[EvalCase],
    client,
    out_dir: Path,
    run_header: dict,
    out=print,
    resume: bool = False,
    oracle: bool = False,
) -> RunSummary:
    """Run score→verify→reclassify per applicant, appending responses.jsonl."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    responses_path = out_dir / "responses.jsonl"

    done: set[str] = set()
    existing_header: dict | None = None
    if resume and responses_path.exists():
        for row in _read_response_rows(responses_path):
            if row.get("record") == "header":
                existing_header = row
            elif row.get("applicant_id"):
                done.add(str(row["applicant_id"]))

    planned_calls = sum(2 + len(case.documents) for case in cases)
    latencies: list[float] = []
    estimate_printed = False

    def note_latency(record: CallRecord | None) -> None:
        nonlocal estimate_printed
        if record is None:
            return
        latencies.append(record.latency_s)
        if len(latencies) == 5 and not estimate_printed:
            estimate_printed = True
            estimated = sum(latencies) / len(latencies) * planned_calls
            out(
                f"Estimated total time: {estimated:.1f}s for {planned_calls} calls "
                f"(from first 5 latencies)"
            )

    handle = responses_path.open("a", encoding="utf-8", newline="\n")
    try:
        if existing_header is None:
            header_to_write = dict(run_header)
            header_to_write.setdefault("record", "header")
            handle.write(json.dumps(header_to_write, ensure_ascii=False) + "\n")
            handle.flush()
        applicants = 0
        skipped = 0
        failures = 0
        calls = 0
        for case in cases:
            if case.applicant_id in done:
                skipped += 1
                continue
            row: dict = {
                "applicant_id": case.applicant_id,
                "split": case.split,
                "score": None,
                "verifications": [],
                "reclassify": None,
                "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            failed = False
            try:
                score = client.score(case, settings=DEFAULT_SCREENING_SETTINGS)
                calls += 1
                note_latency(score)
                row["score"] = asdict(score)
                if not score.ok:
                    failed = True
                else:
                    service_profile = (score.body or {}).get("profile") or {}
                    validation = (score.body or {}).get("validation") or {}
                    verify_profile = oracle_profile(case) if oracle else service_profile
                    document_verifications = []
                    for document in case.documents:
                        verify_record = client.verify(case, document, verify_profile)
                        calls += 1
                        note_latency(verify_record)
                        entry = {"doc_id": document.doc_id}
                        entry.update(asdict(verify_record))
                        row["verifications"].append(entry)
                        if verify_record.ok and isinstance(verify_record.body, dict):
                            document_verifications.append(
                                {
                                    "applicant_document_id": document.doc_id,
                                    "doc_type": document.scorer_type,
                                    "verification_status": verify_record.body.get(
                                        "verification_status"
                                    ),
                                    "verification_result": {
                                        "checks": verify_record.body.get("checks") or {},
                                        "summary": verify_record.body.get("summary"),
                                    },
                                }
                            )
                        else:
                            failed = True
                    reclassify = client.reclassify(
                        case,
                        service_profile,
                        validation,
                        document_verifications,
                        screening_settings=DEFAULT_SCREENING_SETTINGS,
                    )
                    calls += 1
                    note_latency(reclassify)
                    row["reclassify"] = asdict(reclassify)
                    if not reclassify.ok:
                        failed = True
            except Exception as exc:  # noqa: BLE001 - one applicant never stops the run
                row["error"] = str(exc)
                failed = True
            if failed:
                failures += 1
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")
            handle.flush()
            applicants += 1
    finally:
        handle.close()
    return RunSummary(applicants=applicants, skipped=skipped, failures=failures, calls=calls)


def run_variants(variants, cases_by_id, client, out_dir, run_header, out=print, resume=False) -> RunSummary:
    """Score-only flow over missing-information variant files."""
    from dataclasses import replace as _replace

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    responses_path = out_dir / "responses.jsonl"
    done: set[str] = set()
    existing_header = None
    if resume and responses_path.exists():
        for row in _read_response_rows(responses_path):
            if row.get("record") == "header":
                existing_header = row
            elif row.get("variant_id"):
                done.add(str(row["variant_id"]))

    handle = responses_path.open("a", encoding="utf-8", newline="\n")
    try:
        if existing_header is None:
            header = dict(run_header)
            header.setdefault("record", "header")
            handle.write(json.dumps(header, ensure_ascii=False) + "\n")
            handle.flush()
        applicants = skipped = failures = calls = 0
        for variant in variants:
            if variant.variant_id in done:
                skipped += 1
                continue
            row: dict = {
                "variant_id": variant.variant_id,
                "source_applicant_id": variant.source_applicant_id,
                "split": variant.split,
                "kind": variant.kind,
                "expected_missing": list(variant.expected_missing),
                "score": None,
                "verifications": [],
                "reclassify": None,
                "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            failed = False
            try:
                base_case = cases_by_id[variant.source_applicant_id]
                shim = _replace(
                    base_case,
                    resume_path=variant.path,
                    resume_format=variant.file_format,
                    resume_layout=variant.layout,
                    resume_quality=variant.quality_level,
                )
                score = client.score(shim, settings=DEFAULT_SCREENING_SETTINGS)
                calls += 1
                row["score"] = asdict(score)
                failed = not score.ok
            except Exception as exc:  # noqa: BLE001 - one variant never stops the run
                row["error"] = str(exc)
                failed = True
            if failed:
                failures += 1
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")
            handle.flush()
            applicants += 1
    finally:
        handle.close()
    return RunSummary(applicants=applicants, skipped=skipped, failures=failures, calls=calls)


def run_preflight(
    service_url: str = "http://127.0.0.1:8001",
    data_dir: Path = Path("data/synthetic"),
    client=None,
    tesseract_exe=None,
    model_loader=None,
    current_fingerprint: str | None = None,
    disk_usage_fn=None,
    sample_size: int = 20,
    seed: int = 20261201,
    timeout_s: float = 120.0,
) -> tuple[list[str], bool]:
    """Run preflight checks; return (PASS/FAIL lines, all_passed). No scoring calls."""
    import random as _random
    import subprocess

    lines: list[str] = []
    all_ok = True

    def add(name: str, passed: bool, detail: str) -> None:
        nonlocal all_ok
        all_ok = all_ok and passed
        lines.append(f"{'PASS' if passed else 'FAIL'} {name}: {detail}")

    active_client = client if client is not None else ServiceClient(service_url, timeout_s=timeout_s)
    try:
        health = active_client.health()
        add("health", True, f"reachable at {service_url} status={health.get('status')}")
    except Exception as exc:  # noqa: BLE001 - reported as FAIL line
        add("health", False, str(exc))

    if tesseract_exe is not None:
        exe_path: Path | None = Path(tesseract_exe)
    else:
        found = shutil.which("tesseract")
        default_path = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
        exe_path = Path(found) if found else (default_path if default_path.is_file() else None)
    if exe_path is not None and exe_path.is_file():
        try:
            result = subprocess.run(
                [str(exe_path), "--version"],
                capture_output=True,
                text=True,
                timeout=15,
                check=False,
            )
            version = (result.stdout or result.stderr).strip().splitlines()
            add(
                "tesseract",
                result.returncode == 0 and bool(version),
                version[0] if version else f"exit {result.returncode}",
            )
        except Exception as exc:  # noqa: BLE001
            add("tesseract", False, str(exc))
    else:
        add("tesseract", False, "not found on PATH or default install path")

    def _default_model_loader():
        import spacy

        from app import config as app_config

        nlp = spacy.load(str(app_config.CUSTOM_NER_MODEL_DIR))
        for pipe_name in ("ner", "entityruler"):
            if pipe_name in nlp.pipe_names:
                return list(nlp.get_pipe(pipe_name).labels)
        return []

    try:
        labels = (model_loader or _default_model_loader)()
        add("model", True, f"custom NER model loads: labels={list(labels)}")
    except Exception as exc:  # noqa: BLE001
        add("model", False, str(exc))

    header_fingerprint = _dictionary_fingerprint(Path(data_dir))
    if current_fingerprint is None:
        from training.synthetic.skill_labels import _fingerprint, _reference_files

        dictionary_dir = Path(__file__).resolve().parents[3] / "app" / "data"
        current_fingerprint = _fingerprint(
            dictionary_dir, _reference_files(dictionary_dir)
        )
    add(
        "dictionary",
        header_fingerprint is not None and header_fingerprint == current_fingerprint,
        f"skill_labels fingerprint={header_fingerprint} current={current_fingerprint}",
    )

    cases, problems = load_eval_cases(Path(data_dir))
    sample = (
        _random.Random(seed).sample(cases, min(sample_size, len(cases))) if cases else []
    )
    checked = 0
    missing: list[str] = []
    for case in sample:
        for path in [case.resume_path, *[doc.path for doc in case.documents]]:
            checked += 1
            if not path.is_file() or path.stat().st_size == 0:
                missing.append(str(path))
    add(
        "sample",
        not missing,
        f"{checked} files across {len(sample)} sampled cases present"
        + (f"; first missing: {missing[0]}" if missing else ""),
    )

    usage = (disk_usage_fn or shutil.disk_usage)(Path(data_dir))
    add(
        "disk",
        usage.free >= 3_000_000_000,
        f"{usage.free / 1e9:.3f} GB free",
    )

    per_split = Counter(case.split for case in cases)
    add(
        "cases",
        not problems,
        ", ".join(f"{name}={per_split.get(name, 0)}" for name in ("train", "dev", "test"))
        + f" problems={len(problems)}",
    )

    fingerprint, file_count = service_fingerprint()
    add(
        "service",
        True,
        f"fingerprint={fingerprint} files={file_count} dirty={_service_dirty()}",
    )
    return lines, all_ok


def run_documents_only(cases, client, out_dir, run_header, out=print, resume=False) -> RunSummary:
    """Verify-only flow with oracle profiles (no score or reclassify calls)."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    responses_path = out_dir / "responses.jsonl"
    done: set[str] = set()
    existing_header = None
    if resume and responses_path.exists():
        for row in _read_response_rows(responses_path):
            if row.get("record") == "header":
                existing_header = row
            elif row.get("applicant_id"):
                done.add(str(row["applicant_id"]))
    handle = responses_path.open("a", encoding="utf-8", newline="\n")
    try:
        if existing_header is None:
            header = dict(run_header)
            header.setdefault("record", "header")
            handle.write(json.dumps(header, ensure_ascii=False) + "\n")
            handle.flush()
        applicants = skipped = failures = calls = 0
        for case in cases:
            if case.applicant_id in done:
                skipped += 1
                continue
            row: dict = {
                "applicant_id": case.applicant_id,
                "split": case.split,
                "score": None,
                "verifications": [],
                "reclassify": None,
                "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            failed = False
            try:
                profile = oracle_profile(case)
                for document in case.documents:
                    record = client.verify(case, document, profile)
                    calls += 1
                    entry = {"doc_id": document.doc_id}
                    entry.update(asdict(record))
                    row["verifications"].append(entry)
                    if not record.ok:
                        failed = True
            except Exception as exc:  # noqa: BLE001 - one applicant never stops the run
                row["error"] = str(exc)
                failed = True
            if failed:
                failures += 1
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")
            handle.flush()
            applicants += 1
    finally:
        handle.close()
    return RunSummary(applicants=applicants, skipped=skipped, failures=failures, calls=calls)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI: `evaluate run` and `evaluate report` subcommands."""
    import argparse

    parser = argparse.ArgumentParser(description="Evaluate the NLP service on synthetic data.")
    subparsers = parser.add_subparsers(dest="command", required=True)

    run_parser = subparsers.add_parser("run", help="Run cases through the service")
    run_parser.add_argument("--service-url", default="http://127.0.0.1:8001")
    run_parser.add_argument("--split", choices=("train", "dev", "test"), default=None)
    run_parser.add_argument("--allow-test", action="store_true")
    run_parser.add_argument("--limit", type=int, default=None)
    run_parser.add_argument("--ids", nargs="+", default=None)
    run_parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))
    run_parser.add_argument("--out-dir", type=Path, default=Path("data/synthetic/eval_runs"))
    run_parser.add_argument("--run-id", default=None)
    run_parser.add_argument("--resume", action="store_true")
    run_parser.add_argument("--oracle-profile", action="store_true")
    run_parser.add_argument("--documents-only", action="store_true")
    run_parser.add_argument("--transport", choices=("inprocess", "http"), default="inprocess")
    run_parser.add_argument("--variants", action="store_true")
    run_parser.add_argument("--timeout-s", type=float, default=120.0)

    report_parser = subparsers.add_parser("report", help="Report on a finished run")
    report_parser.add_argument("--run-dir", type=Path, required=True)
    report_parser.add_argument("--split", choices=("train", "dev", "test"), default=None)
    report_parser.add_argument("--allow-test", action="store_true")
    report_parser.add_argument("--model-path", type=Path, default=None)
    report_parser.add_argument("--allow-mixed-transport", action="store_true")

    progress_parser = subparsers.add_parser("progress", help="Report run progress")
    progress_parser.add_argument("--run-dir", type=Path, required=True)
    progress_parser.add_argument("--split", default=None)
    progress_parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))
    report_parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))

    sample_parser = subparsers.add_parser("sample", help="Print deterministic stratified applicant ids (no files written)")
    sample_parser.add_argument("--split", choices=("train", "dev", "test"), default=None)
    sample_parser.add_argument("--n", type=int, default=50)
    sample_parser.add_argument("--seed", type=int, default=20261201)
    sample_parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))

    preflight_parser = subparsers.add_parser("preflight", help="Check service, Tesseract, model, data and disk")
    preflight_parser.add_argument("--service-url", default="http://127.0.0.1:8001")
    preflight_parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))
    preflight_parser.add_argument("--timeout-s", type=float, default=120.0)

    args = parser.parse_args(argv)

    if args.command == "sample":
        if args.n <= 0:
            print("--n must be positive.")
            return 2
        cases, _problems = load_eval_cases(Path(args.data_dir), split=args.split)
        ids, table = stratified_sample(cases, args.n, args.seed)
        for applicant_id in ids:
            print(applicant_id)
        print("strata:")
        print("| Stratum | Population | Sampled |")
        print("|---|---|---|")
        for row in table:
            print(f"| {row['stratum']} | {row['population']} | {row['sampled']} |")
        return 0

    if args.command == "preflight":
        lines, ok = run_preflight(
            args.service_url,
            Path(args.data_dir),
            timeout_s=args.timeout_s,
        )
        for line in lines:
            print(line)
        return 0 if ok else 1

    if args.command == "progress":
        from statistics import mean

        rows = _read_response_rows(Path(args.run_dir) / "responses.jsonl")
        data_rows = [
            row
            for row in rows
            if isinstance(row, dict)
            and row.get("applicant_id")
            and (args.split is None or row.get("split") == args.split)
        ]
        cases, _problems = load_eval_cases(Path(args.data_dir), split=args.split)
        done_ids = {str(row["applicant_id"]) for row in data_rows}
        remaining = [case for case in cases if case.applicant_id not in done_ids]
        cases_by_id = {case.applicant_id: case for case in cases}
        plan_formats: dict[str, str] = {}
        plan_path = Path(args.data_dir) / "document_plan.jsonl"
        if plan_path.exists():
            for line in plan_path.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    try:
                        plan_row = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(plan_row, dict) and plan_row.get("doc_id"):
                        plan_formats[str(plan_row["doc_id"])] = str(
                            plan_row.get("file_format", "")
                        )
        failed: Counter = Counter()
        score_lat: dict[str, list[float]] = {}
        verify_lat: dict[str, list[float]] = {}
        all_latencies: list[float] = []
        total_calls = 0
        for row in data_rows:
            case = cases_by_id.get(str(row["applicant_id"]))
            score = row.get("score") or {}
            if isinstance(score, dict):
                if score.get("error_kind"):
                    failed[str(score["error_kind"])] += 1
                if isinstance(score.get("latency_s"), (int, float)):
                    all_latencies.append(float(score["latency_s"]))
                    total_calls += 1
                    if case is not None:
                        score_lat.setdefault(case.resume_format, []).append(
                            float(score["latency_s"])
                        )
            for entry in row.get("verifications") or []:
                if not isinstance(entry, dict):
                    continue
                if entry.get("error_kind"):
                    failed[str(entry["error_kind"])] += 1
                if isinstance(entry.get("latency_s"), (int, float)):
                    all_latencies.append(float(entry["latency_s"]))
                    total_calls += 1
                    fmt = plan_formats.get(str(entry.get("doc_id")), "")
                    if fmt:
                        verify_lat.setdefault(fmt, []).append(float(entry["latency_s"]))
            reclassify = row.get("reclassify") or {}
            if isinstance(reclassify, dict) and reclassify:
                if reclassify.get("error_kind"):
                    failed[str(reclassify["error_kind"])] += 1
                if isinstance(reclassify.get("latency_s"), (int, float)):
                    all_latencies.append(float(reclassify["latency_s"]))
                    total_calls += 1
        print(f"applicants done={len(done_ids)} remaining={len(remaining)}")
        print(
            "failed calls by error_kind: "
            + (", ".join(f"{k}={v}" for k, v in sorted(failed.items())) or "none")
        )
        for fmt in sorted(set(score_lat) | set(verify_lat)):
            parts = []
            if score_lat.get(fmt):
                parts.append(f"score mean {mean(score_lat[fmt]):.2f}s")
            if verify_lat.get(fmt):
                parts.append(f"verify mean {mean(verify_lat[fmt]):.2f}s")
            print(f"mean latency {fmt}: " + ", ".join(parts))
        if data_rows and all_latencies:
            mean_latency = mean(all_latencies)
            calls_per_applicant = total_calls / len(data_rows)
            projected = mean_latency * calls_per_applicant * len(remaining)
            print(
                f"projected time to finish: {projected:.1f}s "
                f"(mean latency {mean_latency:.2f}s x {calls_per_applicant:.1f} calls/applicant x {len(remaining)} remaining)"
            )
        else:
            print("projected time to finish: n/a (no completed calls yet)")
        return 0

    if args.command == "report":
        if args.split == "test" and not args.allow_test:
            print("Refusing to report on the test split without --allow-test.")
            return 2
        responses_path = Path(args.run_dir) / "responses.jsonl"
        rows = _read_response_rows(responses_path)
        header = next((row for row in rows if row.get("record") == "header"), None)
        if header is None:
            print(f"No run header found in {responses_path}")
            return 2
        sources = set()
        if header.get("profile_source"):
            sources.add(str(header["profile_source"]))
        for row in rows:
            if row.get("profile_source"):
                sources.add(str(row["profile_source"]))
        if len(sources) > 1:
            print(
                "Refusing to merge oracle and service runs in one report: "
                f"profile sources {sorted(sources)}"
            )
            return 2
        for field in ("service_fingerprint", "dictionary_fingerprint"):
            values = {
                str(row[field]) for row in rows if row.get(field) is not None
            }
            if len(values) > 1:
                print(
                    f"Refusing to merge runs with different {field} values: "
                    f"{sorted(values)}"
                )
                return 2
        transports = {
            str(row["transport"]) for row in rows if row.get("transport") is not None
        }
        if len(transports) > 1:
            if not args.allow_mixed_transport:
                print(
                    "Refusing to merge runs with different transports: "
                    f"{sorted(transports)} (pass --allow-mixed-transport to list both)"
                )
                return 2
            print(f"Mixed transports listed: {sorted(transports)}")
        applicants = [row for row in rows if row.get("applicant_id")]
        if args.split == "test" and args.allow_test:
            print("WARNING: reporting on the test split (locked holdout).")
            log_path = Path(args.run_dir).parent / "test_split_runs.log"
            with log_path.open("a", encoding="utf-8", newline="\n") as handle:
                handle.write(
                    json.dumps(
                        {
                            "run_id": header.get("run_id"),
                            "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                            "applicants": len(applicants),
                            "commit": header.get("service_commit"),
                        },
                        ensure_ascii=False,
                    )
                    + "\n"
                )
        from training.synthetic.evaluation.report import build_report

        try:
            report_path = build_report(
                Path(args.run_dir),
                Path(args.data_dir),
                model_path=args.model_path,
                model_split=args.split,
            )
        except ValueError as exc:
            print(str(exc))
            return 2
        print(report_path)
        return 0

    # run subcommand
    if args.split == "test" and not args.allow_test:
        print(
            "Refusing to run --split test without --allow-test: the test split "
            "is a locked holdout; debug on train/dev only."
        )
        return 2

    if args.documents_only and not args.oracle_profile:
        print("--documents-only requires --oracle-profile.")
        return 2

    profile_source = "n/a" if args.variants else ("oracle" if args.oracle_profile else "service")
    cases, _problems = load_eval_cases(Path(args.data_dir), split=args.split, ids=args.ids)

    variants = []
    cases_by_id: dict = {}
    if args.variants:
        from training.synthetic.evaluation.sop12 import load_missing_variants

        variants, _variant_problems = load_missing_variants(
            Path(args.data_dir) / "missing_variants"
        )
        if args.split:
            variants = [variant for variant in variants if variant.split == args.split]
        if args.ids:
            wanted = set(args.ids)
            variants = [v for v in variants if v.source_applicant_id in wanted]
        source_cases, _source_problems = load_eval_cases(
            Path(args.data_dir), ids={variant.source_applicant_id for variant in variants}
        )
        cases_by_id = {case.applicant_id: case for case in source_cases}

    done_ids: set[str] = set()
    if args.resume and args.run_id:
        for row in _read_response_rows(Path(args.out_dir) / args.run_id / "responses.jsonl"):
            if row.get("applicant_id"):
                done_ids.add(str(row["applicant_id"]))
            if row.get("variant_id"):
                done_ids.add(str(row["variant_id"]))
    if args.variants:
        variants = _next_unfinished(
            variants, done_ids, args.limit, key=lambda variant: variant.variant_id
        )
    else:
        cases = _next_unfinished(
            cases, done_ids, args.limit, key=lambda case: case.applicant_id
        )

    if args.transport == "inprocess":
        from fastapi.testclient import TestClient

        from app.main import app as service_app

        transport_client = TestClient(service_app)
        client = ServiceClient(
            "http://testserver", timeout_s=args.timeout_s, transport=transport_client
        )
        service_url_value = "in-process (ASGI)"
    else:
        client = ServiceClient(args.service_url, timeout_s=args.timeout_s)
        service_url_value = args.service_url
    try:
        health = client.health()
    except ServiceDown as exc:
        print(str(exc))
        return 1

    commit = _git_commit(Path(args.data_dir))
    fingerprint, file_count = service_fingerprint()
    tesseract_found, tesseract_version = _tesseract_info()
    started_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    run_id = args.run_id or (
        f"{profile_source}-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}"
        + (f"-{commit[:7]}" if commit else "")
    )
    splits = (
        [args.split]
        if args.split
        else sorted({variant.split for variant in variants})
        if args.variants
        else sorted({case.split for case in cases})
    )
    header = {
        "record": "header",
        "run_id": run_id,
        "service_url": service_url_value,
        "transport": args.transport,
        "tesseract_found": tesseract_found,
        "tesseract_version": tesseract_version,
        "service_commit": commit,
        "service_fingerprint": fingerprint,
        "service_file_count": file_count,
        "service_dirty": _service_dirty(),
        "dictionary_fingerprint": _dictionary_fingerprint(Path(args.data_dir)),
        "splits": splits,
        "started_at": started_at,
        "library_versions": _library_versions(),
        "health": health,
        "profile_source": profile_source,
        "phases": "documents_only" if args.documents_only else "full",
    }

    Path(args.out_dir).mkdir(parents=True, exist_ok=True)
    planned_calls = (
        sum(len(case.documents) for case in cases)
        if args.documents_only
        else len(variants)
        if args.variants
        else sum(2 + len(case.documents) for case in cases)
    )
    applicant_count = len(variants) if args.variants else len(cases)
    usage = shutil.disk_usage(Path(args.out_dir))
    print(f"Applicants: {applicant_count}")
    print(f"Calls: {planned_calls}")
    print(f"Free disk space: {usage.free / 1e9:.3f} GB")

    if args.split == "test" and args.allow_test:
        print("WARNING: running on the test split (locked holdout).")
        log_path = Path(args.out_dir) / "test_split_runs.log"
        with log_path.open("a", encoding="utf-8", newline="\n") as handle:
            handle.write(
                json.dumps(
                    {
                        "run_id": run_id,
                        "ts": started_at,
                        "applicants": applicant_count,
                        "commit": commit,
                    },
                    ensure_ascii=False,
                )
                + "\n"
            )

    run_dir = Path(args.out_dir) / run_id
    if args.documents_only:
        summary = run_documents_only(
            cases, client, run_dir, header, out=print, resume=args.resume
        )
    elif args.variants:
        summary = run_variants(
            variants, cases_by_id, client, run_dir, header, out=print, resume=args.resume
        )
    else:
        summary = run_cases(
            cases,
            client,
            run_dir,
            header,
            out=print,
            resume=args.resume,
            oracle=args.oracle_profile,
        )
    print(
        f"Run {run_id} complete: applicants={summary.applicants} "
        f"skipped={summary.skipped} failures={summary.failures} calls={summary.calls}"
    )
    return 0
