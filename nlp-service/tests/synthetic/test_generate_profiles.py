"""Tests for the synthetic dataset generator and CLI."""
import json
import os
from pathlib import Path
import subprocess
import sys

from training.synthetic.catalog import BACKGROUNDS, JOBS, OUTCOMES, QUIRKS, REFERENCE_DATE
from training.synthetic.generate_profiles import generate_profiles
from training.synthetic.jsonl import read_jsonl
from training.synthetic.models import (
    Applicant,
    Certification,
    Education,
    Experience,
    Extra,
    SkillItem,
)
from training.synthetic.qualification import decide_outcome


def _reconstruct_applicant(profile: dict, gt: dict) -> Applicant:
    bday_str = profile["person"]["birthdate"]
    from datetime import date, datetime

    bday = datetime.strptime(bday_str, "%B %d, %Y").date()
    exps = tuple(
        Experience(
            title=p_exp["title"],
            employer=p_exp["employer"],
            city=p_exp["city"],
            role_family=iso_exp["role_family"],
            start=date.fromisoformat(iso_exp["start"] + "-01"),
            end=None if iso_exp["end"] == "present" else date.fromisoformat(iso_exp["end"] + "-01"),
            duty_hints=tuple(p_exp["duty_hints"]),
        )
        for p_exp, iso_exp in zip(profile["experience"], gt["experience_iso"], strict=True)
    )
    edus = tuple(
        Education(
            degree=e["degree"],
            school=e["school"],
            level=e["level"],
            start_year=e["start_year"],
            end_year=e["end_year"],
            status=e["status"],
        )
        for e in profile["education"]
    )
    skills = tuple(
        SkillItem(
            canonical=s["canonical"],
            written_as=s["written_as"],
            in_dictionary=s["in_dictionary"],
        )
        for s in gt["skills"]
    )
    certs = tuple(
        Certification(name=c["name"], issuer=c["issuer"], year=c["year"])
        for c in profile["certifications"]
    )
    extras = tuple(
        Extra(kind=x["kind"], text=x["text"], year=x["year"])
        for x in profile["extras"]
    )
    return Applicant(
        applicant_id=profile["id"],
        background=gt["background"],
        first_name="",
        middle_name="",
        last_name="",
        email=profile["person"]["email"],
        phone=profile["person"]["phone"],
        city=profile["person"]["city"],
        birthdate=bday,
        civil_status=profile["person"]["civil_status"],
        education=edus,
        experience=exps,
        skills=skills,
        certifications=certs,
        extras=extras,
    )


def test_two_files_same_ids_same_order(tmp_path):
    generate_profiles(40, seed=42, out_dir=tmp_path)
    profiles = read_jsonl(tmp_path / "profiles.jsonl")
    gts = read_jsonl(tmp_path / "ground_truth.jsonl")
    assert len(profiles) == 40
    assert len(gts) == 40
    assert [p["id"] for p in profiles] == [g["id"] for g in gts]
    assert profiles[0]["id"] == "app_0001"


def test_outcomes_are_balanced(tmp_path):
    res_300 = generate_profiles(300, seed=42, out_dir=tmp_path / "r300")
    assert res_300["n"] == 300
    assert res_300["outcomes"] == {o: 75 for o in OUTCOMES}

    res_10 = generate_profiles(10, seed=42, out_dir=tmp_path / "r10")
    counts = list(res_10["outcomes"].values())
    assert sum(counts) == 10
    assert max(counts) - min(counts) <= 1


def test_ground_truth_agrees_with_decide_outcome(tmp_path):
    generate_profiles(100, seed=17, out_dir=tmp_path)
    profiles = read_jsonl(tmp_path / "profiles.jsonl")
    gts = read_jsonl(tmp_path / "ground_truth.jsonl")
    job_by_id = {j.job_id: j for j in JOBS}

    for profile, gt in zip(profiles, gts, strict=True):
        assert gt["intended_outcome"] == gt["computed_outcome"]
        app = _reconstruct_applicant(profile, gt)
        recomputed = decide_outcome(app, job_by_id[gt["applied_job_id"]], JOBS, REFERENCE_DATE)
        assert recomputed == gt["computed_outcome"]


def test_ground_truth_agrees_with_decide_outcome_across_boundary_seeds(tmp_path):
    from training.synthetic.qualification import compute_gaps

    job_by_id = {j.job_id: j for j in JOBS}
    for seed in (8, 29):
        out = tmp_path / f"seed_{seed}"
        generate_profiles(300, seed=seed, out_dir=out)
        profiles = read_jsonl(out / "profiles.jsonl")
        gts = read_jsonl(out / "ground_truth.jsonl")
        for profile, gt in zip(profiles, gts, strict=True):
            job = job_by_id[gt["applied_job_id"]]
            app = _reconstruct_applicant(profile, gt)
            assert decide_outcome(app, job, JOBS, REFERENCE_DATE) == gt["computed_outcome"]
            assert compute_gaps(app, job, REFERENCE_DATE).exp_gap_years == gt["gaps"]["exp_gap_years"]


def test_names_emails_and_ids_are_unique(tmp_path):
    generate_profiles(300, seed=42, out_dir=tmp_path)
    profiles = read_jsonl(tmp_path / "profiles.jsonl")
    ids = [p["id"] for p in profiles]
    names = [p["person"]["full_name"] for p in profiles]
    emails = [p["person"]["email"] for p in profiles]
    assert len(set(ids)) == 300
    assert len(set(names)) == 300
    assert len(set(emails)) == 300


def test_same_seed_same_bytes_across_hash_seeds(tmp_path):
    nlp_root = Path(__file__).resolve().parents[2]
    out1 = tmp_path / "h1"
    out2 = tmp_path / "h2"

    for hash_seed, out_dir in (("1", out1), ("2", out2)):
        env = os.environ.copy()
        env["PYTHONHASHSEED"] = hash_seed
        proc = subprocess.run(
            [
                sys.executable,
                "-m",
                "training.synthetic.generate_profiles",
                "--n",
                "60",
                "--seed",
                "42",
                "--out",
                str(out_dir),
            ],
            cwd=nlp_root,
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        assert proc.returncode == 0

    for fname in ("profiles.jsonl", "ground_truth.jsonl"):
        assert (out1 / fname).read_bytes() == (out2 / fname).read_bytes()


def test_edge_sizes(tmp_path):
    res0 = generate_profiles(0, seed=42, out_dir=tmp_path / "n0")
    assert res0["n"] == 0
    assert (tmp_path / "n0" / "profiles.jsonl").read_bytes() == b""
    assert (tmp_path / "n0" / "ground_truth.jsonl").read_bytes() == b""

    for n in (1, 2, 3):
        out = tmp_path / f"n{n}"
        res = generate_profiles(n, seed=42, out_dir=out)
        assert res["n"] == n
        assert len(read_jsonl(out / "profiles.jsonl")) == n
        assert len(read_jsonl(out / "ground_truth.jsonl")) == n


def test_full_run_covers_everything(tmp_path):
    generate_profiles(300, seed=42, out_dir=tmp_path)
    gts = read_jsonl(tmp_path / "ground_truth.jsonl")
    job_by_id = {j.job_id: j for j in JOBS}

    bgs_seen = {gt["background"] for gt in gts}
    families_seen = {job_by_id[gt["applied_job_id"]].role_family for gt in gts}
    quirks_seen = {q for gt in gts for q in gt["quirks"]}
    splits_seen = {gt["rendering"]["split"] for gt in gts}

    assert bgs_seen == set(BACKGROUNDS.keys())
    assert len(families_seen) == 7
    assert quirks_seen == set(QUIRKS)
    assert splits_seen == {"train", "dev", "test"}

    # Verify the first line of each parses cleanly as JSON.
    first_gt = json.loads((tmp_path / "ground_truth.jsonl").read_text(encoding="utf-8").splitlines()[0])
    assert first_gt["id"] == "app_0001"
