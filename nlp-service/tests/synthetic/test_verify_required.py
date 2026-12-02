"""Tests for required-fact verification."""
from conftest import clean_sections, make_profile

from training.synthetic.reply import flatten
from training.synthetic.verify import check_required_facts, required_facts


def test_required_facts_for_a_fixture_profile():
    facts = required_facts(make_profile())
    assert set(facts) == {
        "Maria Cristina D. Villanueva",
        "maria.villanueva@example.com",
        "0917-555-1234",
        "BS in Hospitality Management",
        "Bayview Institute of Hospitality",
        "2015",
        "2019",
        "Front Desk Associate",
        "Azure Palm Suites",
        "Makati",
        "January 2022",
        "June 2025",
        "front desk operations",
        "guest engagement",
        "booking management",
        "TESDA Front Office NC II",
        "TESDA",
        "2020",
        "Employee of the Month",
        "2023",
        "May 12, 1998",
        "Single",
    }


def test_present_end_is_not_required():
    profile = make_profile()
    profile["experience"][0]["end"] = "Present"
    assert "Present" not in required_facts(profile)


def test_lowercase_present_end_is_not_required():
    profile = make_profile()
    profile["experience"][0]["end"] = "present"
    assert "present" not in required_facts(profile)


def test_personal_details_off_drops_birthdate_civil_status_and_city():
    profile = make_profile()
    profile["style"]["include_personal_details"] = False
    facts = required_facts(profile)
    assert "May 12, 1998" not in facts
    assert "Single" not in facts
    assert facts.count("Makati") == 1  # still required by the experience entry


def test_each_missing_fact_is_reported():
    profile = make_profile()
    sections = clean_sections(profile)
    employer = profile["experience"][0]["employer"]
    for section in sections:
        if employer in section["lines"]:
            section["lines"] = [line for line in section["lines"] if line != employer]
    reasons = check_required_facts(flatten(sections), required_facts(profile))
    assert reasons == [f"missing_fact:{employer}"]


def test_matching_ignores_only_whitespace_and_unicode_form():
    fact = "Maria Cristina D. Villanueva"
    assert check_required_facts("Maria  Cristina\u00a0D. Villanueva", [fact]) == []
    assert check_required_facts("Nin\u0303o", ["Niño"]) == []
    assert check_required_facts("maria cristina d. villanueva", [fact]) == [
        f"missing_fact:{fact}"
    ]
