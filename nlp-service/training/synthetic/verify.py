"""Verification of an LLM resume reply against the source profile."""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Sequence

_WS_RE = re.compile(r"\s+")


def normalize_text(s: str) -> str:
    """NFC-normalize, collapse every whitespace run to one space, and strip."""
    return _WS_RE.sub(" ", unicodedata.normalize("NFC", s)).strip()


def required_facts(profile: dict) -> list[str]:
    """Every fact the reply must reproduce exactly, in profile order."""
    person = profile["person"]
    facts: list[str] = [person["full_name"], person["email"], person["phone"]]

    for edu in profile["education"]:
        facts.extend([edu["degree"], edu["school"], str(edu["start_year"])])
        if edu["end_year"] is not None:
            facts.append(str(edu["end_year"]))

    for exp in profile["experience"]:
        facts.extend([exp["title"], exp["employer"], exp["city"], exp["start"]])
        if exp["end"] != "Present":
            facts.append(exp["end"])

    for skill in profile["skills"]:
        facts.append(skill["written_as"])

    for cert in profile["certifications"]:
        facts.extend([cert["name"], cert["issuer"], str(cert["year"])])

    for extra in profile["extras"]:
        facts.extend([extra["text"], str(extra["year"])])

    if profile["style"]["include_personal_details"]:
        facts.extend([person["birthdate"], person["civil_status"], person["city"]])

    return facts


def check_required_facts(text: str, facts: Sequence[str]) -> list[str]:
    """Return one `missing_fact:<fact>` reason per absent fact."""
    normalized = normalize_text(text)
    return [
        f"missing_fact:{fact}"
        for fact in facts
        if normalize_text(fact) not in normalized
    ]
