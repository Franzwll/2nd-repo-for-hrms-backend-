"""Tests for the supporting-document mutation catalog."""
from dataclasses import replace
from difflib import SequenceMatcher
import math
import random
import re

import pytest

from app.services.document_verification import _recipient_name_present
from training.synthetic.catalog import LAST_NAMES
from training.synthetic.documents.doc_catalog import DOC_KINDS
from training.synthetic.documents.facts import (
    CertificationClaim,
    DocApplicant,
    EducationClaim,
    ExperienceClaim,
    NameParts,
)
from training.synthetic.documents.mutations import (
    MUTATIONS,
    MutationNotApplicable,
    apply_mutation,
)
from training.synthetic.formatting import format_name


def _applicant() -> DocApplicant:
    return DocApplicant(
        id="app_0001",
        split="train",
        resume_only_outcome="PERFECT_FOR_THE_JOB",
        name=NameParts(first="Maria", middle="Santos", last="Dela Cruz"),
        education=(
            EducationClaim(
                degree="BS in Hospitality Management",
                school="Bayview Institute of Hospitality",
                level="bachelors",
                start_year=2018,
                end_year=2022,
                status="graduated",
            ),
        ),
        experience=(
            ExperienceClaim(
                title="Front Desk Receptionist",
                employer="Azure Palm Suites",
                city="Cebu City",
                start="2022-03",
                end="2024-05",
            ),
            ExperienceClaim(
                title="Front Office Supervisor",
                employer="Solstice Urban Hotel",
                city="Makati",
                start="2024-06",
                end="present",
            ),
        ),
        certifications=(
            CertificationClaim(
                name="TESDA Front Office NC II",
                issuer="TESDA",
                year=2021,
            ),
        ),
    )


def _base_facts(kind: str, applicant: DocApplicant) -> dict[str, str]:
    experience = applicant.experience[0]
    education = applicant.education[0]
    certification = applicant.certifications[0]
    name = f"{applicant.name.first} {applicant.name.middle} {applicant.name.last}"
    if kind == "coe":
        return {
            "NAME": name,
            "EMPLOYER": experience.employer,
            "TITLE": experience.title,
            "START": experience.start,
            "END": experience.end,
        }
    if kind == "diploma":
        return {
            "NAME": name,
            "DEGREE": education.degree,
            "SCHOOL": education.school,
            "END_YEAR": str(education.end_year),
        }
    if kind == "tor":
        return {
            "NAME": name,
            "DEGREE": education.degree,
            "SCHOOL": education.school,
            "START_YEAR": str(education.start_year),
            "END_YEAR": str(education.end_year),
        }
    if kind == "credential":
        return {
            "NAME": name,
            "CERTIFICATION": certification.name,
            "ISSUER": certification.issuer,
            "YEAR": str(certification.year),
        }
    raise ValueError(kind)


def _apply(tag: str, kind: str | None = None, seed: int = 7) -> tuple[dict, tuple[str, ...]]:
    applicant = _applicant()
    resolved = kind or MUTATIONS[tag].kinds[0]
    facts = _base_facts(resolved, applicant)
    return apply_mutation(tag, facts, applicant, random.Random(seed), applicant.split)


@pytest.mark.parametrize("tag", sorted(MUTATIONS))
def test_changes_exactly_the_declared_fields(tag):
    facts, changed = _apply(tag)
    assert set(changed) == set(MUTATIONS[tag].fields)


@pytest.mark.parametrize("tag", sorted(MUTATIONS))
def test_deterministic_for_the_same_rng(tag):
    first = _apply(tag)
    second = _apply(tag)
    assert first == second


DISCREPANCY_TAGS = sorted(tag for tag, spec in MUTATIONS.items() if spec.group == "discrepancy")


@pytest.mark.parametrize("tag", DISCREPANCY_TAGS)
def test_discrepancy_value_never_equals_the_resume_value(tag):
    applicant = _applicant()
    kind = MUTATIONS[tag].kinds[0]
    base = _base_facts(kind, applicant)
    facts, changed = apply_mutation(tag, base, applicant, random.Random(11), applicant.split)
    assert changed
    for field in changed:
        assert facts[field] != base[field]


BENIGN_TAGS = sorted(tag for tag, spec in MUTATIONS.items() if spec.group == "benign")


@pytest.mark.parametrize("tag", BENIGN_TAGS)
def test_benign_mutations_keep_first_and_last_name(tag):
    applicant = _applicant()
    facts, _ = _apply(tag)
    assert applicant.name.first in facts["NAME"]
    assert applicant.name.last in facts["NAME"]


@pytest.mark.parametrize("tag", ["name_garbled", "name_surname_variant"])
def test_unable_name_mutations_remove_the_resume_last_name(tag):
    applicant = _applicant()
    facts, _ = _apply(tag)
    assert applicant.name.last.lower() not in facts["NAME"].lower()


def test_surname_variant_keeps_first_and_middle_names():
    applicant = _applicant()
    facts, _ = _apply("name_surname_variant")
    prefix = f"{applicant.name.first} {applicant.name.middle} "
    assert facts["NAME"].startswith(prefix)
    assert facts["NAME"][len(prefix):] != applicant.name.last


@pytest.mark.parametrize("surname", LAST_NAMES)
def test_name_garbled_replaces_at_least_40_percent_of_surname_letters(surname):
    applicant = replace(
        _applicant(),
        name=NameParts(first="Maria", middle="Santos", last=surname),
    )
    facts, changed = apply_mutation(
        "name_garbled",
        _base_facts("coe", applicant),
        applicant,
        random.Random(7),
        applicant.split,
    )
    assert changed == ("NAME",)
    garbled = facts["NAME"][len("Maria Santos "):]
    letters = [char for char in surname if char.isalpha()]
    required = max(3, math.ceil(0.40 * len(letters)))
    differing = sum(
        1
        for original, mutated in zip(surname, garbled, strict=True)
        if original.isalpha() and original.lower() != mutated.lower()
    )
    assert differing >= required
    assert SequenceMatcher(None, surname.lower(), garbled.lower()).ratio() < 0.70


REMOVED_DEGREES = (
    "Certificate in Hospitality Operations",
    "Diploma in Commercial Cookery & Stewarding",
    "Certificate in Building Trades & Maintenance",
    "Associate in Hotel and Restaurant Management",
    "Associate in Tourism and Front Office Operations",
    "Associate in Industrial Facility Technology",
    "BS in Nursing",
)


@pytest.mark.parametrize("degree", REMOVED_DEGREES)
def test_degree_abbreviation_raises_without_an_entry(degree):
    applicant = _applicant()
    base = _base_facts("diploma", applicant) | {"DEGREE": degree}
    with pytest.raises(MutationNotApplicable):
        apply_mutation(
            "degree_abbreviation", base, applicant, random.Random(3), applicant.split
        )


def test_nickname_only_keeps_only_nickname_and_last_name():
    applicant = _applicant()
    facts, _ = _apply("name_nickname_only")
    words = re.findall(r"[A-Za-zÑñ]+", facts["NAME"].lower())
    forbidden = {
        applicant.name.first.lower(),
        applicant.name.middle.lower(),
        applicant.name.first[0].lower(),
        applicant.name.middle[0].lower(),
    }
    assert forbidden.isdisjoint(words)
    # Final surname token only: a multiword surname prefix (e.g. "Dela") would
    # satisfy the scorer gate's given-name check on the printed document.
    assert words[-1] == "cruz"


UNABLE_NAME_TAGS = ("name_garbled", "name_surname_variant", "name_nickname_only")
NAME_FORMATS = (
    "first_mi_last",
    "first_middle_last",
    "last_comma_first_mi",
    "first_last",
)


@pytest.mark.parametrize("tag", UNABLE_NAME_TAGS)
@pytest.mark.parametrize("name_format", NAME_FORMATS)
def test_unable_name_mutations_fail_the_recipient_name_gate(tag, name_format):
    applicant = replace(_applicant(), name_format=name_format)
    resume_name = format_name(
        applicant.name.first,
        applicant.name.middle,
        applicant.name.last,
        name_format,
    )
    base = _base_facts("coe", applicant) | {"NAME": resume_name}
    facts, _ = apply_mutation(
        tag, base, applicant, random.Random(11), applicant.split
    )
    profile = {"personal_information": {"name": resume_name}}
    assert _recipient_name_present(profile, facts["NAME"]) is False


PINNED = {
    "matched": ("matched", "VERIFIED", "firm"),
    "middle_initial_variation": ("benign", "VERIFIED", "firm"),
    "nickname_added": ("benign", "VERIFIED", "firm"),
    "date_format_variation": ("benign", "VERIFIED", "firm"),
    "employer_suffix": ("benign", "VERIFIED", "firm"),
    "degree_abbreviation": ("benign", "VERIFIED", "firm"),
    "coe_employer_different": ("discrepancy", "DISCREPANCY", "firm"),
    "coe_title_different": ("discrepancy", "DISCREPANCY", "firm"),
    "coe_dates_shifted": ("discrepancy", "DISCREPANCY", "firm"),
    "coe_dates_shortened": ("discrepancy", "DISCREPANCY", "firm"),
    "diploma_degree_different": ("discrepancy", "DISCREPANCY", "firm"),
    "diploma_school_different": ("discrepancy", "DISCREPANCY", "firm"),
    "credential_level_different": ("discrepancy", "DISCREPANCY", "firm"),
    "credential_issuer_different": ("discrepancy", "DISCREPANCY", "firm"),
    "diploma_year_different": ("discrepancy", "DISCREPANCY", "scorer_unchecked_field"),
    "credential_year_later": ("discrepancy", "DISCREPANCY", "scorer_unchecked_field"),
    "name_different_person": ("discrepancy", "DISCREPANCY", "name_gate_conflict"),
    "name_garbled": ("unable", "UNABLE_TO_VERIFY", "firm"),
    "name_surname_variant": ("unable", "UNABLE_TO_VERIFY", "firm"),
    "name_nickname_only": ("unable", "UNABLE_TO_VERIFY", "firm"),
    "heavy_blur": ("unable", "UNABLE_TO_VERIFY", "ocr_dependent"),
    "unclaimed_extra": ("unclaimed", None, "undefined"),
}


def test_expected_verdict_group_and_strength_table_matches_the_pinned_table():
    assert set(MUTATIONS) == set(PINNED)
    for tag, (group, verdict, strength) in PINNED.items():
        spec = MUTATIONS[tag]
        assert (spec.group, spec.expected_verdict, spec.strength) == (
            group,
            verdict,
            strength,
        ), tag


def test_scorer_checks_field_flags_match_the_scorer():
    unchecked = {
        "diploma_year_different",
        "credential_year_later",
        "heavy_blur",
        "unclaimed_extra",
    }
    for tag, spec in MUTATIONS.items():
        assert spec.scorer_checks_field is (tag not in unchecked), tag


def test_level_mutation_not_applicable_without_nc_token():
    applicant = _applicant()
    facts = _base_facts("credential", applicant) | {
        "CERTIFICATION": "Certificate in Hospitality Operations"
    }
    with pytest.raises(MutationNotApplicable):
        apply_mutation(
            "credential_level_different", facts, applicant, random.Random(3), "train"
        )


def test_every_tag_applies_to_at_least_one_kind_and_kinds_are_known():
    for tag, spec in MUTATIONS.items():
        assert spec.kinds
        assert set(spec.kinds) <= set(DOC_KINDS), tag
    for kind in DOC_KINDS:
        assert any(kind in spec.kinds for spec in MUTATIONS.values())
