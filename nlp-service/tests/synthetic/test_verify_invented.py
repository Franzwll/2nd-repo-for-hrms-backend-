"""Tests for invented-content verification."""
from conftest import clean_sections, make_profile

from training.synthetic.verify import find_invented


def _with_extra(sections: list[dict], heading_part: str, line: str) -> list[dict]:
    for section in sections:
        if heading_part.lower() in section["heading"].lower():
            section["lines"].append(line)
            return sections
    raise AssertionError(f"no section matching {heading_part!r}")


def test_clean_reply_has_no_invented_content():
    profile = make_profile()
    assert find_invented(profile, clean_sections(profile)) == []


def test_added_year_is_flagged():
    profile = make_profile()
    profile["education"][0]["start_year"] = 2016
    profile["education"][0]["end_year"] = 2020
    sections = _with_extra(clean_sections(profile), "Summary", "Joined a team in 2015.")
    assert find_invented(profile, sections) == ["invented_year:2015"]


def test_added_email_is_flagged():
    profile = make_profile()
    sections = _with_extra(
        clean_sections(profile), "Contact", "Reach me at seaside.hr@example.com"
    )
    assert find_invented(profile, sections) == ["invented_email:seaside.hr@example.com"]


def test_different_phone_is_flagged():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Contact", "Call 0918-555-9999")
    assert find_invented(profile, sections) == ["invented_phone:0918-555-9999"]


def test_certification_not_in_profile_is_flagged():
    profile = make_profile()
    sections = _with_extra(
        clean_sections(profile), "Certifications", "TESDA Cookery NC II"
    )
    assert find_invented(profile, sections) == ["invented_certification:TESDA Cookery NC II"]


def test_degree_not_in_profile_is_flagged():
    profile = make_profile()
    sections = _with_extra(
        clean_sections(profile), "Education", "BS in Tourism Management"
    )
    assert find_invented(profile, sections) == ["invented_degree:BS in Tourism Management"]


def test_extra_skills_item_is_flagged():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Skills", "Mixology")
    assert find_invented(profile, sections) == ["invented_skill:Mixology"]


def test_missing_skills_heading_is_flagged():
    profile = make_profile()
    sections = [
        section for section in clean_sections(profile) if section["heading"] != "Skills"
    ]
    assert find_invented(profile, sections) == ["missing_section:skills"]


def test_invented_organization_is_flagged():
    profile = make_profile()
    sections = _with_extra(
        clean_sections(profile), "Summary", "Previously at Seaside Grand Hotel."
    )
    assert find_invented(profile, sections) == ["invented_org:Seaside Grand Hotel"]


def test_profile_employer_inside_a_longer_run_is_allowed():
    profile = make_profile()
    profile["experience"][0]["employer"] = "Harborview Suites"
    sections = _with_extra(
        clean_sections(profile), "Summary", "Assigned to Harborview Suites Makati."
    )
    assert "invented_org:Harborview Suites Makati" not in find_invented(profile, sections)


def test_lowercase_hotel_in_prose_is_not_flagged():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Summary", "I worked in a hotel.")
    assert find_invented(profile, sections) == []


def test_no_skills_heading_in_style_skips_the_skill_check():
    profile = make_profile()
    profile["style"]["section_names"]["skills"] = None
    sections = _with_extra(clean_sections(profile), "Summary", "Mixology")
    assert find_invented(profile, sections) == []


def test_catalog_degrees_titles_and_skills_with_hotel_or_restaurant_are_allowed():
    for degree, title, skill in [
        ("BS in Hotel and Restaurant Administration", "Hotel Security Officer", "Guest Relations"),
        ("Associate in Hotel and Restaurant Management", "Restaurant Server", "Restaurant Operations Management"),
    ]:
        profile = make_profile()
        profile["education"][0]["degree"] = degree
        profile["experience"][0]["title"] = title
        profile["skills"][0] = {"name": skill, "written_as": skill}
        assert find_invented(profile, clean_sections(profile)) == []


def test_malformed_12_digit_phone_is_not_flagged_as_invented():
    profile = make_profile()
    profile["person"]["phone"] = "0982-555-13769"
    assert find_invented(profile, clean_sections(profile)) == []


def test_skills_section_normalizes_whitespace_and_unicode_form():
    profile = make_profile()
    profile["skills"] = [
        {"name": "Front Office Operations", "written_as": "front desk operations"},
        {"name": "Guest Relations", "written_as": "guest engagement"},
        {"name": "Custom", "written_as": "Niño Service"},
    ]
    sections = clean_sections(profile)
    for section in sections:
        if section["heading"] == "Skills":
            section["lines"] = [
                "front\u00a0desk  operations",
                "guest  engagement",
                "Nin\u0303o Service",
            ]
    assert find_invented(profile, sections) == []


def test_room_status_and_entry_level_words_are_allowed():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Summary", "Room Status Coordination")
    sections = _with_extra(sections, "Summary", "Entry-level cashier")
    assert find_invented(profile, sections) == []


def test_degree_and_school_names_that_contain_enum_words_are_allowed():
    profile = make_profile()
    profile["education"][0]["degree"] = "Associate in Hotel and Restaurant Management"
    profile["education"][0]["school"] = "San Lorenzo Vocational Center"
    sections = _with_extra(
        clean_sections(profile),
        "Education",
        "Associate in Hotel and Restaurant Management, San Lorenzo Vocational Center",
    )
    assert find_invented(profile, sections) == []


def test_parenthesized_enum_after_a_degree_is_rejected():
    profile = make_profile()
    profile["education"][0]["degree"] = "Associate in Hotel and Restaurant Management"
    profile["education"][0]["school"] = "San Lorenzo Vocational Center"
    sections = _with_extra(clean_sections(profile), "Education", "(associate)")
    assert find_invented(profile, sections) == ["leaked_internal_name:associate"]


def test_level_label_is_rejected():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Education", "Level: bachelors")
    assert find_invented(profile, sections) == [
        "leaked_internal_name:level",
        "leaked_internal_name:bachelors",
    ]


def test_status_label_is_rejected():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Education", "status: graduated")
    assert find_invented(profile, sections) == ["leaked_internal_name:status"]


def test_civil_status_label_passes():
    profile = make_profile()
    sections = _with_extra(
        clean_sections(profile), "Personal Information", "Civil Status: Single"
    )
    assert find_invented(profile, sections) == []


def test_role_family_label_is_rejected():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Experience", "role_family: security")
    assert find_invented(profile, sections) == ["leaked_internal_name:role_family"]


def test_marital_status_snake_case_label_is_rejected():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Personal Information", "marital_status: Single")
    assert find_invented(profile, sections) == ["leaked_internal_name:marital_status"]


def test_marital_status_plain_label_verifies():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Personal Information", "Marital Status: Single")
    assert find_invented(profile, sections) == []


def test_job_title_containing_an_enum_word_is_allowed():
    profile = make_profile()
    profile["experience"][0]["title"] = "Retail Sales Associate"
    sections = _with_extra(
        clean_sections(profile),
        "Experience",
        "Retail Sales Associate, Azure Palm Suites",
    )
    assert find_invented(profile, sections) == []


def test_malformed_contact_values_are_not_flagged_as_leaks():
    emails = (
        "patricia_castaneda @example.com",
        "patricia_castaneda(at)example.com",
        "patricia_castaneda",
    )
    for email in emails:
        profile = make_profile()
        profile["person"]["email"] = email
        assert find_invented(profile, clean_sections(profile)) == []


def test_role_family_inside_a_real_fact_is_still_rejected():
    profile = make_profile()
    sections = _with_extra(clean_sections(profile), "Experience", "role_family: security")
    assert find_invented(profile, sections) == ["leaked_internal_name:role_family"]
