"""Tests for the synthetic applicant sampler."""
from datetime import date, timedelta
import random

import pytest

from training.synthetic.catalog import (
    JOBS,
    OUTCOMES,
    OVERSEAS_EMPLOYERS,
    QUIRKS,
    REFERENCE_DATE,
    UNRECOGNIZED_SKILL_POOL,
)
from training.synthetic.qualification import decide_outcome
from training.synthetic.sampler import SamplingError, compatible_backgrounds, sample_applicant


def test_each_target_is_reached():
    for target in OUTCOMES:
        for job in JOBS:
            bgs = compatible_backgrounds(job, target)
            assert bgs, f"No compatible background for {job.job_id} / {target}"
            for seed in range(5):
                rng = random.Random(seed)
                bg = bgs[seed % len(bgs)]
                applicant = sample_applicant(rng, f"app_{job.job_id}_{seed}", job, target, bg)
                assert decide_outcome(applicant, job, JOBS, REFERENCE_DATE) == target


def test_sampled_timelines_are_possible():
    rng = random.Random(123)
    for idx in range(200):
        target = ("PERFECT_FOR_THE_JOB", "FIT_FOR_OTHER_JOB", "NOT_FITTED_TO_JOB")[idx % 3]
        job = JOBS[idx % len(JOBS)]
        bgs = compatible_backgrounds(job, target)
        bg = bgs[idx % len(bgs)]
        quirks = tuple(q for q in QUIRKS if rng.random() < 0.25)
        applicant = sample_applicant(rng, f"app_{idx:04d}", job, target, bg, quirks=quirks)

        min_work_date = date(
            applicant.birthdate.year + 16,
            applicant.birthdate.month,
            applicant.birthdate.day,
        )
        assert applicant.birthdate <= REFERENCE_DATE
        for exp in applicant.experience:
            assert exp.start >= min_work_date
            assert exp.start <= REFERENCE_DATE
            if exp.end is not None:
                assert exp.end >= exp.start
                assert exp.end <= REFERENCE_DATE
        for edu in applicant.education:
            assert edu.start_year <= REFERENCE_DATE.year
            if edu.end_year is not None:
                assert edu.end_year >= edu.start_year
                assert edu.end_year <= REFERENCE_DATE.year
        for cert in applicant.certifications:
            assert cert.year <= REFERENCE_DATE.year
        for extra in applicant.extras:
            assert extra.year <= REFERENCE_DATE.year


def test_each_quirk_is_present():
    job = next(j for j in JOBS if j.min_experience_years >= 1.0)
    bg = "hrm_or_tourism_degree"

    # employment_gap: gap >= 12 months between two jobs
    app_gap = sample_applicant(
        random.Random(1), "q1", job, "PERFECT_FOR_THE_JOB", bg, quirks=("employment_gap",)
    )
    assert decide_outcome(app_gap, job, JOBS, REFERENCE_DATE) == "PERFECT_FOR_THE_JOB"
    ordered = sorted(app_gap.experience, key=lambda e: e.start)
    assert len(ordered) >= 2
    assert any(
        (ordered[i + 1].start - (ordered[i].end or REFERENCE_DATE)).days >= 365
        for i in range(len(ordered) - 1)
    )

    # job_hopping: 3 or more jobs, each under 12 months
    app_hop = sample_applicant(
        random.Random(2), "q2", job, "PERFECT_FOR_THE_JOB", bg, quirks=("job_hopping",)
    )
    assert decide_outcome(app_hop, job, JOBS, REFERENCE_DATE) == "PERFECT_FOR_THE_JOB"
    assert len(app_hop.experience) >= 3
    assert all(((e.end or REFERENCE_DATE) - e.start).days < 365 for e in app_hop.experience)

    # overseas_experience: employer from OVERSEAS_EMPLOYERS
    app_overseas = sample_applicant(
        random.Random(3), "q3", job, "PERFECT_FOR_THE_JOB", bg, quirks=("overseas_experience",)
    )
    assert decide_outcome(app_overseas, job, JOBS, REFERENCE_DATE) == "PERFECT_FOR_THE_JOB"
    assert any(e.employer in OVERSEAS_EMPLOYERS for e in app_overseas.experience)

    # unrecognized_skills: 1 to 3 items from UNRECOGNIZED_SKILL_POOL, in_dictionary=False
    app_unrec = sample_applicant(
        random.Random(4), "q4", job, "PERFECT_FOR_THE_JOB", bg, quirks=("unrecognized_skills",)
    )
    assert decide_outcome(app_unrec, job, JOBS, REFERENCE_DATE) == "PERFECT_FOR_THE_JOB"
    unrec_items = [s for s in app_unrec.skills if s.canonical in UNRECOGNIZED_SKILL_POOL]
    assert 1 <= len(unrec_items) <= 3
    assert all(not s.in_dictionary for s in unrec_items)


def test_impossible_combination_raises():
    senior_job = next(j for j in JOBS if j.min_experience_years >= 1.0)
    assert "fresh_grad" not in compatible_backgrounds(senior_job, "PERFECT_FOR_THE_JOB")
    with pytest.raises(SamplingError):
        sample_applicant(
            random.Random(0),
            "bad_0001",
            senior_job,
            "PERFECT_FOR_THE_JOB",
            "fresh_grad",
        )


def test_same_rng_same_applicant():
    job = JOBS[0]
    bg = compatible_backgrounds(job, "PERFECT_FOR_THE_JOB")[0]
    a1 = sample_applicant(random.Random(99), "app_99", job, "PERFECT_FOR_THE_JOB", bg)
    a2 = sample_applicant(random.Random(99), "app_99", job, "PERFECT_FOR_THE_JOB", bg)
    assert a1 == a2


def test_quirks_preserved_under_invalid_credential():
    job = next(j for j in JOBS if j.min_experience_years >= 1.0)
    bg = "hrm_or_tourism_degree"
    for quirk in QUIRKS:
        for seed in range(25):
            app = sample_applicant(
                random.Random(seed),
                f"inv_{quirk}_{seed}",
                job,
                "INVALID_CREDENTIAL",
                bg,
                quirks=(quirk,),
            )
            assert decide_outcome(app, job, JOBS, REFERENCE_DATE) == "INVALID_CREDENTIAL"
            if quirk == "employment_gap":
                ordered = sorted(app.experience, key=lambda e: e.start)
                assert len(ordered) >= 2
                assert any(
                    (ordered[i + 1].start - (ordered[i].end or REFERENCE_DATE)).days >= 365
                    for i in range(len(ordered) - 1)
                ), f"Lost employment_gap on seed {seed}"
            elif quirk == "job_hopping":
                assert len(app.experience) >= 3
                assert all(
                    ((e.end or REFERENCE_DATE) - e.start).days < 365 for e in app.experience
                ), f"Job >= 365d on seed {seed}"
            elif quirk == "overseas_experience":
                assert any(e.employer in OVERSEAS_EMPLOYERS for e in app.experience)
            elif quirk == "unrecognized_skills":
                unrec = [s for s in app.skills if s.canonical in UNRECOGNIZED_SKILL_POOL]
                assert 1 <= len(unrec) <= 3 and all(not s.in_dictionary for s in unrec)
