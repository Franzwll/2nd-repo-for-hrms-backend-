"""Plan the synthetic supporting documents and their answer key."""
from __future__ import annotations

import argparse
from collections.abc import Sequence
from pathlib import Path

from training.synthetic.documents.doc_catalog import DOC_KINDS
from training.synthetic.documents.facts import load_doc_applicants
from training.synthetic.documents.planner import build_plan
from training.synthetic.jsonl import write_jsonl

DEFAULT_SEED = 20261201
MUTATION_GROUPS: tuple[str, ...] = (
    "matched",
    "benign",
    "discrepancy",
    "unable",
    "unclaimed",
)
SUMMARY_KEYS: tuple[str, ...] = ("kind", "group", "split", "coverage", "format")


def _value(row: dict, key: str) -> str:
    if key == "group":
        return row["mutation"]["group"]
    if key == "format":
        return row["file_format"]
    return str(row[key])


def summary_counts(coverage: Sequence[dict], documents: Sequence[dict]) -> dict[str, dict[str, int]]:
    """Count documents by kind, group, split, and format, and coverage by split."""
    counts: dict[str, dict[str, int]] = {key: {} for key in SUMMARY_KEYS}
    for row in documents:
        for key in ("kind", "group", "split", "format"):
            value = _value(row, key)
            counts[key][value] = counts[key].get(value, 0) + 1
    for row in coverage:
        value = str(row["coverage"])
        counts["coverage"][value] = counts["coverage"].get(value, 0) + 1
    return counts


def format_summary(counts: dict[str, dict[str, int]]) -> str:
    """Render the count tables as plain text."""
    lines: list[str] = []
    order = {
        "kind": DOC_KINDS,
        "group": MUTATION_GROUPS,
        "split": ("train", "dev", "test"),
        "coverage": ("full", "partial", "none"),
        "format": (),
    }
    for key in SUMMARY_KEYS:
        lines.append(f"by {key}")
        values = order[key] or tuple(sorted(counts[key]))
        for value in values:
            lines.append(f"  {value:<22} {counts[key].get(value, 0)}")
        lines.append("")
    return "\n".join(lines).rstrip()


def main(argv: Sequence[str] | None = None) -> int:
    """Write `document_plan.jsonl` and `document_coverage.jsonl`, then print counts."""
    parser = argparse.ArgumentParser(description="Plan synthetic supporting documents.")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--out", type=Path, default=Path("data/synthetic"))
    parser.add_argument("--ids", nargs="+", default=None)
    args = parser.parse_args(argv)

    applicants = load_doc_applicants(
        args.out / "profiles.jsonl",
        args.out / "ground_truth.jsonl",
        ids=args.ids,
    )
    coverage, documents = build_plan(applicants, args.seed)
    write_jsonl(args.out / "document_coverage.jsonl", coverage)
    write_jsonl(args.out / "document_plan.jsonl", documents)

    print(f"applicants {len(coverage)}")
    print(f"documents {len(documents)}")
    print(format_summary(summary_counts(coverage, documents)))
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
