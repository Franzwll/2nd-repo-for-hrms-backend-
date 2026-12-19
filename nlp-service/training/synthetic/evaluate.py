"""CLI entrypoint: python -m training.synthetic.evaluate run|report|expected-counts."""
from __future__ import annotations

import argparse
from collections.abc import Sequence
from pathlib import Path
import sys

from training.synthetic.evaluation import runner


def _expected_counts(argv: Sequence[str] | None) -> int:
    parser = argparse.ArgumentParser(description="Print answer-key expected counts (no service calls).")
    parser.add_argument("--data-dir", type=Path, default=Path("data/synthetic"))
    parser.add_argument("--split", choices=("train", "dev", "test"), default=None)
    parser.add_argument("--ids", nargs="+", default=None)
    args = parser.parse_args(argv)

    from training.synthetic.evaluation.cases import load_eval_cases
    from training.synthetic.evaluation.sop12 import expected_counts
    from training.synthetic.evaluation.sop35 import fair_removal_counts

    cases, _problems = load_eval_cases(Path(args.data_dir), split=args.split, ids=args.ids)
    counts = expected_counts(cases)
    print("per SOP 2 label:")
    for label, values in counts["per_label"].items():
        print(f"  {label}: applicants={values['applicants']} items={values['items']}")
    print(f"REQUIREMENT_GAP applicants={counts['requirement_gap_applicants']}")
    levels = counts["per_qualification_level"]
    print(
        "qualification levels: "
        + " ".join(f"{level}={levels[level]}" for level in ("0", "1", "2", "3"))
    )
    print(
        "per split: "
        + " ".join(
            f"{name}={count}" for name, count in counts["cases_per_split"].items()
        )
    )
    print("outcomes per split:")
    for split_name, outcomes in counts["outcomes_per_split"].items():
        for stage, values in outcomes.items():
            print(f"  {split_name} {stage}: " + " ".join(f"{k}={v}" for k, v in values.items()))
    print(
        "post-document INVALID_CREDENTIAL (discrepancy document): "
        f"{counts['post_invalid_credential_applicants']} applicants"
    )
    print(
        "documents per group: "
        + " ".join(f"{k}={v}" for k, v in counts["documents_per_group"].items())
    )
    print(
        "documents per strength: "
        + " ".join(f"{k}={v}" for k, v in counts["documents_per_strength"].items())
    )
    removals = fair_removal_counts(cases)
    print("fair view removals:")
    for stage in ("pre", "post"):
        for split_name in sorted(removals[stage]):
            reasons = removals[stage][split_name]
            print(
                f"  {stage} {split_name}: "
                + " ".join(f"{reason}={count}" for reason, count in reasons.items())
            )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    """Delegate to the evaluation runner CLI (or expected-counts)."""
    effective = list(argv) if argv is not None else sys.argv[1:]
    if effective and effective[0] == "expected-counts":
        return _expected_counts(effective[1:])
    return runner.main(argv)


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
