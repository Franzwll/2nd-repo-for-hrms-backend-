"""CLI runner that writes resume files and one manifest line per attempt."""
from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from pathlib import Path

from training.synthetic.jsonl import append_jsonl, truncate_broken_tail
from training.synthetic.render.fonts import FontsNotFound, find_fonts
from training.synthetic.render.jobs import load_render_jobs
from training.synthetic.render.output import render_one

DEFAULT_SEED = 20261201
SUMMARY_KEYS = ("file_format", "layout", "quality_level")


def _read_manifest(path: Path) -> list[dict]:
    """Read manifest rows, skipping blank or half-written lines."""
    path = Path(path)
    if not path.exists():
        return []
    rows: list[dict] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def summary_counts(records: Sequence[dict]) -> dict[str, dict[str, dict[str, int]]]:
    """Count records by file_format, layout, and quality_level, split by status."""
    counts: dict[str, dict[str, dict[str, int]]] = {key: {} for key in SUMMARY_KEYS}
    for record in records:
        status = str(record.get("status", "unknown"))
        for key in SUMMARY_KEYS:
            bucket = counts[key].setdefault(str(record.get(key)), {})
            bucket[status] = bucket.get(status, 0) + 1
    return counts


def format_summary(counts: dict[str, dict[str, dict[str, int]]]) -> str:
    """Render the three count tables as plain text."""
    lines: list[str] = []
    for key in SUMMARY_KEYS:
        lines.append(f"by {key}")
        for value in sorted(counts[key]):
            statuses = counts[key][value]
            detail = ", ".join(f"{status}={statuses[status]}" for status in sorted(statuses))
            lines.append(f"  {value:<22} {detail}")
        lines.append("")
    return "\n".join(lines).rstrip()


def main(argv: Sequence[str] | None = None) -> int:
    """Render every pending resume, appending one manifest line per attempt."""
    parser = argparse.ArgumentParser(description="Render verified resumes into files.")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--ids", nargs="+", default=None)
    parser.add_argument("--out-dir", type=Path, default=Path("data/synthetic/files"))
    parser.add_argument(
        "--manifest", type=Path, default=Path("data/synthetic/render_manifest.jsonl")
    )
    parser.add_argument("--font-dir", nargs="+", default=[])
    parser.add_argument("--retry-failed", action="store_true")
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Re-render ids that already have an ok file (use with --ids).",
    )
    parser.add_argument(
        "--results", type=Path, default=Path("data/synthetic/results.jsonl")
    )
    parser.add_argument(
        "--ground-truth", type=Path, default=Path("data/synthetic/ground_truth.jsonl")
    )
    parser.add_argument("--profiles", type=Path, default=Path("data/synthetic/profiles.jsonl"))
    args = parser.parse_args(argv)

    try:
        sans, serif = find_fonts(tuple(Path(item) for item in args.font_dir))
    except FontsNotFound as exc:
        print(f"error: {exc}")
        return 2

    jobs = load_render_jobs(args.results, args.ground_truth, args.profiles, ids=args.ids)
    if args.limit is not None:
        jobs = jobs[: args.limit]

    latest: dict[str, dict] = {}
    for record in _read_manifest(args.manifest):
        if isinstance(record.get("id"), str):
            latest[record["id"]] = record
    # A killed run can leave a half-written last line; drop it before appending.
    truncate_broken_tail(args.manifest)

    rendered = 0
    for job in jobs:
        previous = latest.get(job.id)
        if previous is not None:
            target = Path(args.out_dir) / f"{job.id}.{job.plan.file_extension}"
            if (
                not args.overwrite
                and previous.get("status") == "ok"
                and target.is_file()
                and target.stat().st_size > 0
            ):
                continue
            if previous.get("status") != "ok" and not args.retry_failed:
                continue

        record = render_one(job, args.seed, args.out_dir, sans, serif)
        append_jsonl(args.manifest, record)
        latest[job.id] = record
        rendered += 1

    print(f"rendered {rendered} of {len(jobs)} jobs")
    print(format_summary(summary_counts(_read_manifest(args.manifest))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
