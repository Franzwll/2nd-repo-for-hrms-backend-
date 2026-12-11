"""CLI and dataset builder for synthetic profiles and ground-truth JSONL files."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import random

from training.synthetic.catalog import JOBS, OUTCOMES, QUIRKS
from training.synthetic.jsonl import write_jsonl
from training.synthetic.models import Applicant
from training.synthetic.plans import assign_rendering, assign_splits, sample_style
from training.synthetic.records import build_ground_truth, render_profile
from training.synthetic.sampler import SamplingError, compatible_backgrounds, sample_applicant

DEFAULT_N = 300
DEFAULT_SEED = 42


def build_dataset(
    n: int, seed: int
) -> tuple[list[Applicant], list[dict], list[dict], dict[str, int]]:
    """Build applicants, profiles, ground truths, and outcome counts without writing files."""
    if n < 0:
        raise ValueError(f"n must be non-negative, got {n}")

    rng = random.Random(seed)
    splits = assign_splits(n, rng)

    outcome_counts: dict[str, int] = {outcome: 0 for outcome in OUTCOMES}
    bg_cursors: dict[tuple[str, str], int] = {}

    used_first_last: set[tuple[str, str]] = set()
    used_full_names: set[str] = set()
    used_emails: set[str] = set()

    profiles: list[dict] = []
    ground_truths: list[dict] = []
    applicants: list[Applicant] = []

    for idx in range(n):
        applicant_id = f"app_{idx + 1:04d}"
        target = OUTCOMES[idx % len(OUTCOMES)]
        job_idx = outcome_counts[target]
        job = JOBS[job_idx % len(JOBS)]

        bgs = compatible_backgrounds(job, target)
        key = (job.job_id, target)
        cursor = bg_cursors.get(key, job_idx)
        background = bgs[cursor % len(bgs)]
        bg_cursors[key] = cursor + 1
        outcome_counts[target] += 1

        quirks = tuple(q for q in QUIRKS if rng.random() < 0.25)
        style = sample_style(rng, splits[idx])
        plan = assign_rendering(rng, splits[idx])

        applicant = None
        profile = None
        for _ in range(40):
            candidate = sample_applicant(rng, applicant_id, job, target, background, quirks=quirks)
            cand_profile = render_profile(candidate, style)
            fl = (candidate.first_name, candidate.last_name)
            full_name = cand_profile["person"]["full_name"]
            if (
                fl not in used_first_last
                and full_name not in used_full_names
                and candidate.email not in used_emails
            ):
                applicant = candidate
                profile = cand_profile
                used_first_last.add(fl)
                used_full_names.add(full_name)
                used_emails.add(candidate.email)
                break

        if applicant is None or profile is None:
            raise SamplingError(f"Could not sample unique name/email for {applicant_id}")

        gt = build_ground_truth(applicant, job, target, style, plan, JOBS, quirks)
        profiles.append(profile)
        ground_truths.append(gt)
        applicants.append(applicant)

    return applicants, profiles, ground_truths, outcome_counts


def generate_profiles(n: int, seed: int, out_dir: Path) -> dict:
    """Generate `n` balanced profiles and ground-truth records deterministically."""
    applicants, profiles, ground_truths, outcome_counts = build_dataset(n, seed)
    out_dir = Path(out_dir)
    write_jsonl(out_dir / "profiles.jsonl", profiles)
    write_jsonl(out_dir / "ground_truth.jsonl", ground_truths)
    return {"n": n, "outcomes": outcome_counts}


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for synthetic profile generation."""
    parser = argparse.ArgumentParser(
        description="Generate synthetic hospitality applicant profiles and ground-truth JSONL."
    )
    parser.add_argument("--n", type=int, default=DEFAULT_N, help="Number of profiles to generate")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED, help="PRNG seed")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("data/synthetic"),
        help="Output directory for profiles.jsonl and ground_truth.jsonl",
    )
    args = parser.parse_args(argv)
    summary = generate_profiles(args.n, args.seed, args.out)
    print(f"Generated {summary['n']} profiles in {args.out}:")
    for outcome in OUTCOMES:
        print(f"  {outcome}: {summary['outcomes'][outcome]}")
    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
