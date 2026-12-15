"""Tests for the synthetic hospitality catalog."""
from collections import Counter

from training.synthetic.catalog import (
    BACKGROUNDS,
    CERT_LIKE_DUTIES,
    CITIES,
    DEFECT_KINDS,
    DEGREES,
    DEV_LAYOUTS,
    DOCX_ONLY_LAYOUTS,
    EDU_RANK,
    EMPLOYERS,
    FIRST_NAMES,
    FORMAT_WEIGHTS,
    HELD_OUT_STYLE,
    JOBS,
    LAST_NAMES,
    MIDDLE_NAMES,
    OUTCOMES,
    OVERSEAS_EMPLOYERS,
    QUIRKS,
    REFERENCE_DATE,
    ROLE_FAMILIES,
    SCHOOLS,
    SECTION_NAME_OPTIONS,
    SKILL_VARIANTS,
    TESDA_CERTIFICATIONS,
    TEST_LAYOUTS,
    TRAIN_LAYOUTS,
    UNRECOGNIZED_SKILL_POOL,
    BackgroundSpec,
)
from training.synthetic.reference_adapter import is_in_dictionary


def test_two_jobs_per_role_family():
    counts = Counter(j.role_family for j in JOBS)
    assert set(counts.keys()) == set(ROLE_FAMILIES)
    assert len(ROLE_FAMILIES) == 7
    assert all(count >= 2 for count in counts.values())


def test_job_fields_are_valid():
    job_ids = [j.job_id for j in JOBS]
    assert len(job_ids) == len(set(job_ids))
    assert all(j.min_education in EDU_RANK for j in JOBS)
    assert all(3 <= len(j.required_skills) <= 5 for j in JOBS)
    assert all(j.min_experience_years >= 0 for j in JOBS)
    assert any(j.min_experience_years >= 1.0 for j in JOBS)


def test_required_skills_are_in_dictionary():
    for job in JOBS:
        for skill in job.required_skills:
            assert is_in_dictionary("skill", skill) is True, f"{skill} not in dictionary"


# Skills whose variant wordings became dictionary-recognized when commit
# 187f5c74 (2026-12-12) expanded skills.json with bare "cooking"/"inspection"
# aliases. Their stored ground-truth flags predate that commit; see
# skill_labels.jsonl for the re-derived labels.
KNOWN_DRIFTED_SKILLS = {"Culinary Operations", "Hot Kitchen", "Plating"}


def test_every_required_skill_has_a_nondictionary_variant():
    required = {s for j in JOBS for s in j.required_skills}
    for skill in sorted(required):
        variants = SKILL_VARIANTS[skill]
        has_nondictionary = any(is_in_dictionary("skill", v) is False for v in variants)
        if skill in KNOWN_DRIFTED_SKILLS:
            assert not has_nondictionary, (
                f"{skill!r} now has a non-dictionary variant; "
                "remove it from KNOWN_DRIFTED_SKILLS"
            )
        else:
            assert has_nondictionary, (
                f"No non-dictionary variant found for {skill!r}"
            )


def test_unrecognized_pool_is_not_in_dictionary():
    assert len(UNRECOGNIZED_SKILL_POOL) >= 12
    for item in UNRECOGNIZED_SKILL_POOL:
        assert is_in_dictionary("skill", item) is False, f"{item!r} unexpectedly recognized"


def test_cert_like_duties_are_not_in_certification_dictionary():
    for duty in CERT_LIKE_DUTIES:
        assert is_in_dictionary("certification", duty) is False, (
            f"CERT_LIKE_DUTIES entry matched certification dictionary: {duty!r}"
        )


def test_name_pools_support_300_unique():
    assert len(FIRST_NAMES) >= 40
    assert len(MIDDLE_NAMES) >= 20
    assert len(LAST_NAMES) >= 40
    with_enye = [n for n in (*FIRST_NAMES, *LAST_NAMES) if "ñ" in n.lower()]
    assert len(with_enye) >= 3


def test_layout_pools_are_disjoint_5_1_2():
    train = set(TRAIN_LAYOUTS)
    dev = set(DEV_LAYOUTS)
    test = set(TEST_LAYOUTS)
    assert len(TRAIN_LAYOUTS) == 5 and len(train) == 5
    assert len(DEV_LAYOUTS) == 1 and len(dev) == 1
    assert len(TEST_LAYOUTS) == 2 and len(test) == 2
    assert train.isdisjoint(dev)
    assert train.isdisjoint(test)
    assert dev.isdisjoint(test)
    assert DOCX_ONLY_LAYOUTS == frozenset({"docx_textboxes"})
    assert DOCX_ONLY_LAYOUTS.issubset(train)


def test_backgrounds_match_the_table_above():
    expected = {
        "senior_high_school_grad": BackgroundSpec("senior_high_school", 0, 3, True),
        "tesda_only": BackgroundSpec("vocational", 0, 4, True),
        "hrm_or_tourism_degree": BackgroundSpec("bachelors", 0, 6, True),
        "unrelated_degree": BackgroundSpec("bachelors", 0, 5, False),
        "undergraduate": BackgroundSpec("bachelors", 0, 3, True),
        "fresh_grad": BackgroundSpec("bachelors", 0, 0, True),
        "supervisor": BackgroundSpec("associate", 4, 10, True),
        "career_shifter": BackgroundSpec("bachelors", 3, 8, False),
    }
    assert BACKGROUNDS == expected


def test_format_weights_sum_to_one():
    assert set(FORMAT_WEIGHTS.keys()) == {"native_pdf", "docx", "scanned_pdf", "phone_photo"}
    assert abs(sum(FORMAT_WEIGHTS.values()) - 1.0) < 1e-9


def test_constants_and_pools_populated():
    assert REFERENCE_DATE.isoformat() == "2026-12-01"
    assert OUTCOMES == (
        "PERFECT_FOR_THE_JOB",
        "FIT_FOR_OTHER_JOB",
        "NOT_FITTED_TO_JOB",
        "INVALID_CREDENTIAL",
    )
    assert QUIRKS == ("employment_gap", "job_hopping", "overseas_experience", "unrecognized_skills")
    assert DEFECT_KINDS == ("malformed_phone", "malformed_email", "overlapping_jobs", "future_dated_entry")
    assert HELD_OUT_STYLE == ("padded", "medium")
    assert set(EDU_RANK.keys()).issubset(set(DEGREES.keys()) | {"none"})
    assert len(CITIES) >= 10
    assert len(SCHOOLS) >= 10
    assert len(EMPLOYERS) >= 10
    assert len(OVERSEAS_EMPLOYERS) >= 5
    assert len(CERT_LIKE_DUTIES) >= 5
    assert len(TESDA_CERTIFICATIONS) >= 5
    assert set(SECTION_NAME_OPTIONS.keys()) == {
        "experience",
        "education",
        "skills",
        "certifications",
        "personal_details",
    }
