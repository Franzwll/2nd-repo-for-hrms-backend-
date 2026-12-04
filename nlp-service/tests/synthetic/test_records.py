"""Tests for profile and ground-truth record builders."""
from dataclasses import replace
from datetime import date
import random

from tests.synthetic.conftest import make_applicant, make_job
from training.synthetic.catalog import CERT_LIKE_DUTIES, JOBS, REFERENCE_DATE
from training.synthetic.models import Experience, Extra, RenderingPlan, SkillItem, Style
from training.synthetic.records import build_ground_truth, compute_trap_tags, render_profile
from training.synthetic.sampler import compatible_backgrounds, sample_applicant

FORBIDDEN_PROFILE_KEYS = {
    "intended_outcome",
    "computed_outcome",
    "defects",
    "trap_tags",
    "in_dictionary",
    "qualification_level",
    "gaps",
    "split",
    "layout",
    "quality_level",
    "alt_job_id",
    "background",
}


def _make_style(**overrides) -> Style:
    defaults = {
        "section_names": {
            "experience": "Work Experience",
            "education": "Education",
            "skills": "Skills",
            "certifications": "Certifications",
            "personal_details": "Personal Details",
        },
        "tone": "average",
        "length": "one_page",
        "language_mix": "english",
        "include_objective": True,
        "include_personal_details": True,
        "typo_level": "none",
        "date_format": "mon_yyyy",
        "name_format": "first_mi_last",
    }
    defaults.update(overrides)
    return Style(**defaults)


def _walk_keys(obj) -> set[str]:
    keys: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            keys.add(k)
            keys.update(_walk_keys(v))
    elif isinstance(obj, list):
        for item in obj:
            keys.update(_walk_keys(item))
    return keys


def test_profile_has_no_ground_truth_keys():
    applicant = make_applicant()
    profile = render_profile(applicant, _make_style())
    assert _walk_keys(profile).isdisjoint(FORBIDDEN_PROFILE_KEYS)


def test_profile_uses_style_formats():
    applicant = make_applicant(
        first_name="Maria Cristina",
        middle_name="Dizon",
        last_name="Villanueva",
        birthdate=date(1999, 3, 14),
        experience=(
            Experience(
                "Front Desk Associate",
                "Azure Palm Suites",
                "Makati",
                "front_office",
                date(2021, 2, 1),
                None,
                ("Greeted guests",),
            ),
        ),
    )
    style = _make_style(date_format="mm_yyyy", name_format="last_comma_first_mi")
    profile = render_profile(applicant, style)
    assert profile["person"]["full_name"] == "Villanueva, Maria Cristina D."
    assert profile["person"]["birthdate"] == "March 14, 1999"
    assert profile["experience"][0]["start"] == "02/2021"
    assert profile["experience"][0]["end"] == "Present"


def test_ground_truth_dates_are_iso_and_present_is_lowercase():
    applicant = make_applicant(
        experience=(
            Experience(
                "Front Desk Associate",
                "Azure Palm Suites",
                "Makati",
                "front_office",
                date(2022, 4, 1),
                None,
                (),
            ),
        )
    )
    job = make_job()
    plan = RenderingPlan("train", "single_column", "native_pdf", "pdf", "clean")
    gt = build_ground_truth(applicant, job, "PERFECT_FOR_THE_JOB", _make_style(), plan, (job,), ())
    assert gt["experience_iso"] == [
        {"start": "2022-04", "end": "present", "role_family": "front_office"}
    ]
    assert gt["document_plan"] is None
    assert gt["writer_model"] is None


def test_trap_tags_each_kind():
    job = make_job()
    clean_style = _make_style()
    clean = make_applicant()
    assert compute_trap_tags(clean, job, clean_style) == ()

    with_award = make_applicant(extras=(Extra("award", "Best Staff", 2024),))
    assert "award_with_date" in compute_trap_tags(with_award, job, clean_style)

    with_cert_duty = make_applicant(
        experience=(
            replace(clean.experience[0], duty_hints=(CERT_LIKE_DUTIES[0],)),
        )
    )
    assert "certificate_like_duty" in compute_trap_tags(with_cert_duty, job, clean_style)

    with_alias = make_applicant(
        skills=(
            SkillItem("Front Office Operations", "front desk operations", True),
            SkillItem("Guest Relations", "Guest Relations", True),
            SkillItem("Reservations", "Reservations", True),
        )
    )
    assert "alias_skill_wording" in compute_trap_tags(with_alias, job, clean_style)

    with_nondict = make_applicant(
        skills=(
            SkillItem("Front Office Operations", "lobby desk counter coverage", False),
            SkillItem("Guest Relations", "Guest Relations", True),
            SkillItem("Reservations", "Reservations", True),
        )
    )
    tags_nondict = compute_trap_tags(with_nondict, job, clean_style)
    assert "nondictionary_skill_wording" in tags_nondict
    assert "alias_skill_wording" in tags_nondict

    missing_cert = make_applicant(certifications=())
    assert "missing_required_cert" in compute_trap_tags(missing_cert, job, clean_style)

    bad_phone = make_applicant(phone="0817-555")
    assert "malformed_phone" in compute_trap_tags(bad_phone, job, clean_style)

    bad_email = make_applicant(email="bad-email")
    assert "malformed_email" in compute_trap_tags(bad_email, job, clean_style)

    no_heading_style = _make_style(
        section_names={**clean_style.section_names, "experience": None}
    )
    assert "no_experience_heading" in compute_trap_tags(clean, job, no_heading_style)


def test_ground_truth_outcome_fields_agree():
    job = JOBS[0]
    bg = compatible_backgrounds(job, "FIT_FOR_OTHER_JOB")[0]
    quirks = ("overseas_experience", "unrecognized_skills")
    applicant = sample_applicant(
        random.Random(10), "app_0010", job, "FIT_FOR_OTHER_JOB", bg, quirks=quirks
    )
    plan = RenderingPlan("train", "single_column", "native_pdf", "pdf", "clean")
    gt = build_ground_truth(
        applicant, job, "FIT_FOR_OTHER_JOB", _make_style(), plan, JOBS, quirks
    )
    assert gt["intended_outcome"] == gt["computed_outcome"] == "FIT_FOR_OTHER_JOB"
    assert gt["alt_job_id"] is not None and gt["alt_job_id"] != job.job_id
    assert tuple(gt["quirks"]) == quirks
    assert gt["background"] == bg
