"""CLI: derive current skill labels and write skill_labels.jsonl."""
from __future__ import annotations

import argparse
from collections.abc import Sequence
from pathlib import Path

from training.synthetic.jsonl import write_jsonl
from training.synthetic.skill_labels import derive_skill_labels


def main(argv: Sequence[str] | None = None) -> int:
    """Derive skill labels and print checked/flipped/applicant counts."""
    parser = argparse.ArgumentParser(description="Re-derive skill dictionary flags.")
    parser.add_argument(
        "--profiles", type=Path, default=Path("data/synthetic/profiles.jsonl")
    )
    parser.add_argument(
        "--ground-truth", type=Path, default=Path("data/synthetic/ground_truth.jsonl")
    )
    parser.add_argument(
        "--out", type=Path, default=Path("data/synthetic/skill_labels.jsonl")
    )
    args = parser.parse_args(argv)

    rows = derive_skill_labels(args.profiles, args.ground_truth)
    write_jsonl(args.out, rows)
    data_rows = rows[1:]
    flipped = [row for row in data_rows if row["flipped"]]
    print(f"wordings checked: {len(data_rows)}")
    print(f"flipped: {len(flipped)}")
    print(f"applicants affected: {len({row['id'] for row in flipped})}")
    print(f"fingerprint: {rows[0]['dictionary_fingerprint']}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
