"""Tests for the resume prompt."""
import json

from training.synthetic.prompts import (
    SYSTEM_PROMPT,
    USER_PROMPT_TEMPLATE,
    build_user_prompt,
)


def _profile() -> dict:
    return {
        "id": "app_0042",
        "person": {
            "full_name": "Maria Cristina D. Villanueva",
            "email": "maria.villanueva@example.com",
            "phone": "0917-555-1234",
            "city": "Makati",
            "birthdate": "May 12, 1998",
            "civil_status": "Single",
        },
        "education": [
            {
                "degree": "BS in Hospitality Management",
                "school": "Bayview Institute of Hospitality",
                "level": "bachelors",
                "start_year": 2015,
                "end_year": 2019,
                "status": "graduated",
            }
        ],
        "experience": [
            {
                "title": "Front Desk Associate",
                "employer": "Azure Palm Suites",
                "city": "Makati",
                "role_family": "front_office",
                "start": "January 2022",
                "end": "June 2025",
                "duty_hints": ["Handled guest check-in and check-out"],
            }
        ],
        "skills": [{"name": "Guest Relations", "written_as": "guest engagement"}],
        "certifications": [
            {"name": "TESDA Front Office NC II", "issuer": "TESDA", "year": 2020}
        ],
        "extras": [],
        "style": {
            "section_names": {"skills": "Core Competencies"},
            "tone": "formal",
            "length": "medium",
            "language_mix": "english",
            "include_objective": True,
            "include_personal_details": True,
            "typo_level": "none",
            "date_format": "month_year",
            "name_format": "full",
        },
    }


def test_prompt_contains_all_rules_and_hides_script_owned_contact_fields():
    profile = _profile()
    prompt = build_user_prompt(profile)
    for number in range(1, 11):
        assert f"\n{number}. " in prompt
    assert (
        "Some facts look wrong or oddly formatted on purpose. Copy them exactly, "
        "character for character, even if they look like typos. Never fix, reorder, "
        "or reformat them."
    ) in prompt
    assert (
        "Skills section: list only the skills in PROFILE, with no descriptions after them."
    ) in prompt
    assert profile["person"]["full_name"] not in prompt
    assert profile["person"]["email"] not in prompt
    assert profile["person"]["phone"] not in prompt
    assert "May 12, 1998" in prompt
    assert "guest engagement" in prompt
    assert "Guest Relations" not in prompt


def test_prompt_omits_person_block_when_personal_details_disabled():
    profile = _profile()
    profile["style"]["include_personal_details"] = False
    prompt = build_user_prompt(profile)
    assert "May 12, 1998" not in prompt
    assert "Single" not in prompt
    assert "Makati" in prompt  # still present in experience


def test_prompt_excludes_id_and_ground_truth_keys():
    prompt = build_user_prompt(_profile())
    for key in (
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
    ):
        assert key not in prompt
    assert '"level":' not in prompt
    assert '"status":' not in prompt
    assert '"start_year":' not in prompt
    assert '"end_year":' not in prompt
    assert '"role_family":' not in prompt
    assert '"duty_hints":' not in prompt
    assert '"civil_status":' not in prompt
    assert "app_0042" not in prompt


def test_prompt_uses_plain_resume_keys_for_years_experience_and_marital_status():
    prompt = build_user_prompt(_profile())
    assert '"years": "2015 to 2019"' in prompt
    assert '"responsibilities":' in prompt
    assert '"marital_status": "Single"' in prompt
    assert "front_office" not in prompt
    assert (
        "PROFILE key names and level values (bachelors, vocational, associate, "
        "undergraduate, senior_high_school) are internal labels."
    ) in prompt


def test_style_appears_once_under_style_heading():
    prompt = build_user_prompt(_profile())
    style_json = json.dumps(_profile()["style"], ensure_ascii=False, indent=2)
    assert prompt.count(style_json) == 1
    assert prompt.index(style_json) > prompt.index("STYLE:")


def test_system_prompt_pins_json_only_shape():
    assert SYSTEM_PROMPT.endswith(
        '{"sections": [{"heading": "...", "lines": ["...", "..."]}]}'
    )
    assert SYSTEM_PROMPT.count("{profile_json}") == 0
    assert "{profile_json}" in USER_PROMPT_TEMPLATE
    assert "{style_json}" in USER_PROMPT_TEMPLATE
