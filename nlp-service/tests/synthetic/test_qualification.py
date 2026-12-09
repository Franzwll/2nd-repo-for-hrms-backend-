"""Tests for qualification-by-construction and defect detection."""
from datetime import date
from pathlib import Path

from tests.synthetic.conftest import make_applicant, make_job
from training.synthetic.models import Certification, Education, Experience, Extra, Gaps, SkillItem
from training.synthetic.qualification import (
    compute_gaps,
    decide_outcome,
    find_defects,
    qualification_level,
    total_experience_years,
)

REF_DATE = date(2026, 12, 1)


def test_total_experience_merges_overlap():
    exps = (
        Experience("Role A", "Hotel A", "Makati", "front_office", date(2020, 1, 1), date(2021, 1, 1), ()),
        Experience("Role B", "Hotel B", "Pasig", "front_office", date(2020, 7, 1), date(2021, 7, 1), ()),
    )
    years = total_experience_years(exps, REF_DATE)
    assert abs(years - 1.5) <= 0.05


def test_present_end_uses_reference_date():
    exps = (
        Experience("Role A", "Hotel A", "Makati", "front_office", date(2024, 12, 1), None, ()),
    )
    years = total_experience_years(exps, REF_DATE)
    assert abs(years - 2.0) <= 0.02


def test_gaps_count_only_same_family_experience():
    job = make_job(role_family="front_office", min_experience_years=2.0)
    applicant = make_applicant(
        experience=(
            Experience("Cashier", "Mart", "Makati", "other", date(2019, 1, 1), date(2024, 1, 1), ()),
        ),
        education=(
            Education("BS Hospitality Management", "Bayview", "bachelors", 2015, None, "undergraduate"),
        ),
    )
    gaps = compute_gaps(applicant, job, REF_DATE)
    assert gaps.exp_gap_years == job.min_experience_years
    assert gaps.edu_gap == 4


def test_level_boundaries():
    assert qualification_level(Gaps(0, 0, 0, 0)) == 3
    assert qualification_level(Gaps(1, 0, 0, 0)) == 2
    assert qualification_level(Gaps(0, 0, 1.0, 0)) == 2
    assert qualification_level(Gaps(0, 0, 1.5, 0)) == 1
    assert qualification_level(Gaps(2, 0, 0, 0)) == 1
    assert qualification_level(Gaps(1, 1, 0, 0)) == 1
    assert qualification_level(Gaps(1, 1, 1, 0)) == 0


def test_find_defects_each_kind():
    clean = make_applicant()
    assert find_defects(clean, REF_DATE) == ()

    bad_phone = make_applicant(phone="0817-555")
    assert find_defects(bad_phone, REF_DATE) == ("malformed_phone",)

    bad_email = make_applicant(email="elena.example.com")
    assert find_defects(bad_email, REF_DATE) == ("malformed_email",)

    overlap_ok = make_applicant(
        experience=(
            Experience("A", "H1", "Makati", "front_office", date(2022, 1, 1), date(2023, 3, 1), ()),
            Experience("B", "H2", "Makati", "front_office", date(2023, 1, 15), date(2025, 1, 1), ()),
        )
    )
    assert find_defects(overlap_ok, REF_DATE) == ()

    overlap_bad = make_applicant(
        experience=(
            Experience("A", "H1", "Makati", "front_office", date(2022, 1, 1), date(2023, 6, 1), ()),
            Experience("B", "H2", "Makati", "front_office", date(2023, 1, 1), date(2025, 1, 1), ()),
        )
    )
    assert find_defects(overlap_bad, REF_DATE) == ("overlapping_jobs",)

    future_exp = make_applicant(
        experience=(
            Experience("A", "H1", "Makati", "front_office", date(2026, 12, 2), date(2027, 2, 1), ()),
        )
    )
    assert find_defects(future_exp, REF_DATE) == ("future_dated_entry",)

    future_edu = make_applicant(
        education=(Education("BS", "School", "bachelors", 2023, 2027, "graduated"),)
    )
    assert find_defects(future_edu, REF_DATE) == ("future_dated_entry",)

    future_cert = make_applicant(
        certifications=(Certification("TESDA Front Office NC II", "TESDA", 2027),)
    )
    assert find_defects(future_cert, REF_DATE) == ("future_dated_entry",)

    future_extra = make_applicant(extras=(Extra("award", "Employee of the Year", 2027),))
    assert find_defects(future_extra, REF_DATE) == ("future_dated_entry",)


def test_decide_outcome_order():
    applied = make_job(job_id="J1")
    other = make_job(
        job_id="J2",
        role_family="fb_service",
        required_skills=("Table Service", "Order Taking", "POS Systems"),
        min_education="senior_high_school",
        min_experience_years=0.0,
        required_certifications=(),
    )
    open_jobs = (applied, other)

    bad_phone_qualified = make_applicant(phone="bad-phone")
    assert decide_outcome(bad_phone_qualified, applied, open_jobs, REF_DATE) == "INVALID_CREDENTIAL"

    clean_qualified = make_applicant()
    assert decide_outcome(clean_qualified, applied, open_jobs, REF_DATE) == "PERFECT_FOR_THE_JOB"

    fit_other = make_applicant(
        skills=(
            SkillItem("Table Service", "Table Service", True),
            SkillItem("Order Taking", "Order Taking", True),
            SkillItem("POS Systems", "POS Systems", True),
        ),
        certifications=(),
    )
    assert decide_outcome(fit_other, applied, open_jobs, REF_DATE) == "FIT_FOR_OTHER_JOB"

    not_fitted = make_applicant(skills=(), certifications=(), experience=())
    assert decide_outcome(not_fitted, applied, open_jobs, REF_DATE) == "NOT_FITTED_TO_JOB"


def test_ground_truth_doc_lists_all_outcomes():
    doc_path = Path(__file__).parents[3] / "docs" / "synthetic-ground-truth.md"
    text = doc_path.read_text(encoding="utf-8")
    for outcome in (
        "PERFECT_FOR_THE_JOB",
        "FIT_FOR_OTHER_JOB",
        "NOT_FITTED_TO_JOB",
        "INVALID_CREDENTIAL",
    ):
        assert outcome in text
