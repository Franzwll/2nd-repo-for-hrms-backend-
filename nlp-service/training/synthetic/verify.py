"""Verification of an LLM resume reply against the source profile."""
from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Iterator

from training.synthetic.catalog import DEGREES, TESDA_CERTIFICATIONS
from training.synthetic.reference_adapter import dictionary_entries
from training.synthetic.reply import flatten
from training.synthetic.spans import (
    build_normalized_index,
    find_fact_spans,
    locate_spans,
    normalize_text,
)

_YEAR_RE = re.compile(r"\b(?:19|20)\d{2}\b")
_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?63|0)9\d{2}[-\s]?\d{3}[-\s]?\d{4}(?!\d)")
_ORG_WORD = r"[A-Z][A-Za-z&'-]*"
_ORG_RUN_RE = re.compile(rf"\b{_ORG_WORD}(?:[ \t]+(?:{_ORG_WORD}|of|and|&))+\b")
_ORG_TRIGGER_RE = re.compile(r"\b(?:Hotel|Resort|College|University|Suites|Restaurant|Inn)\b")
_SKILL_SPLIT_RE = re.compile(r"[,;•|]")
_SKILL_PREFIX_RE = re.compile(r"^(?:\s*(?:[-–—*·•]|\d+[.)]))+\s*")


_SNAKE_TOKEN_RE = re.compile(r"(?<![\w.@-])[a-z]{3,}_[a-z_]{3,}(?![\w@.])")
_LABEL_VALUE_RE = re.compile(
    r"(?i)(?<!civil )(?<!marital )\b(status|level)\s*[:=]"
)
_INTERNAL_KEYS = (
    "start_year",
    "end_year",
    "role_family",
    "duty_hints",
    "civil_status",
    "section_names",
    "typo_level",
    "include_personal_details",
    "in_dictionary",
)
_ENUM_WORDS = (
    "bachelors",
    "associate",
    "vocational",
    "undergraduate",
    "senior_high_school",
    "front_office",
)


def _leaked_internal_names(profile: dict, text: str) -> list[str]:
    """Return `leaked_internal_name:<token>` for internal labels left in the reply."""
    reasons: list[str] = []

    def add(token: str) -> None:
        reason = f"leaked_internal_name:{token}"
        if reason not in reasons:
            reasons.append(reason)

    person = profile["person"]
    facts = [
        *required_facts(profile),
        *[person[key] for key in (
            "full_name",
            "email",
            "phone",
            "city",
            "birthdate",
            "civil_status",
        )],
    ]
    scrubbed = text
    for fact in sorted(facts, key=len, reverse=True):
        if fact:
            scrubbed = re.sub(re.escape(fact), " ", scrubbed, flags=re.IGNORECASE)

    for match in _SNAKE_TOKEN_RE.finditer(scrubbed):
        add(match.group(0))

    for match in _LABEL_VALUE_RE.finditer(scrubbed):
        add(match.group(1).lower())

    lowered = scrubbed.lower()
    for key in _INTERNAL_KEYS:
        if re.search(rf"(?<![a-z_]){key}(?![a-z_])", lowered):
            add(key)

    for word in _ENUM_WORDS:
        if re.search(rf"(?<![a-z_]){word}(?![a-z_])", lowered):
            add(word)

    return reasons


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
        if exp["end"] and exp["end"].strip().lower() != "present":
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


def _profile_scalars(value: object) -> Iterator[str]:
    """Yield every scalar in the profile as text, so numeric years are found."""
    if isinstance(value, dict):
        for item in value.values():
            yield from _profile_scalars(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _profile_scalars(item)
    elif isinstance(value, str):
        yield value
    elif isinstance(value, int) and not isinstance(value, bool):
        yield str(value)


def _phrase_found(entry: str, text: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(entry)}(?!\w)", text, re.IGNORECASE) is not None


def _clean_skill_item(item: str) -> str:
    return _SKILL_PREFIX_RE.sub("", item).strip().rstrip(".").strip()


def _check_skills(profile: dict, sections: Sequence[dict]) -> list[str]:
    heading = profile["style"]["section_names"].get("skills")
    if heading is None:
        return []

    section = next(
        (
            item
            for item in sections
            if item["heading"].strip().lower() == heading.strip().lower()
        ),
        None,
    )
    if section is None:
        return ["missing_section:skills"]

    allowed = {normalize_text(skill["written_as"]).lower() for skill in profile["skills"]}
    reasons: list[str] = []
    for line in section["lines"]:
        for raw in _SKILL_SPLIT_RE.split(line):
            item = _clean_skill_item(raw)
            if item and normalize_text(item).lower() not in allowed:
                reasons.append(f"invented_skill:{item}")
    return reasons


def find_invented(profile: dict, sections: Sequence[dict]) -> list[str]:
    """Return reasons for content that the profile does not support."""
    text = flatten(sections)
    reasons: list[str] = []

    def add(reason: str) -> None:
        if reason not in reasons:
            reasons.append(reason)

    for reason in _leaked_internal_names(profile, text):
        add(reason)

    profile_years = {
        year for value in _profile_scalars(profile) for year in _YEAR_RE.findall(value)
    }
    for year in _YEAR_RE.findall(text):
        if year not in profile_years:
            add(f"invented_year:{year}")

    email = profile["person"]["email"]
    for match in _EMAIL_RE.findall(text):
        if match != email:
            add(f"invented_email:{match}")

    phone_digits = re.sub(r"\D", "", profile["person"]["phone"])
    for match in _PHONE_RE.findall(text):
        if re.sub(r"\D", "", match) != phone_digits:
            add(f"invented_phone:{match}")

    cert_names = [cert["name"].lower() for cert in profile["certifications"]]
    cert_entries = set(dictionary_entries("certification")) | set(TESDA_CERTIFICATIONS)
    matches = [
        entry
        for entry in sorted(cert_entries)
        if len(entry) >= 6
        and not any(entry.lower() in name for name in cert_names)
        and _phrase_found(entry, text)
    ]
    # One reason per certificate: drop aliases contained in a longer match.
    unique: dict[str, str] = {}
    for entry in matches:
        unique.setdefault(entry.lower(), entry)
    for entry in unique.values():
        if any(
            entry.lower() != other.lower() and entry.lower() in other.lower()
            for other in unique.values()
        ):
            continue
        add(f"invented_certification:{entry}")

    degree_names = [edu["degree"].lower() for edu in profile["education"]]
    degree_entries = {entry for entries in DEGREES.values() for entry in entries}
    for entry in sorted(degree_entries):
        if any(entry.lower() in name for name in degree_names):
            continue
        if _phrase_found(entry, text):
            add(f"invented_degree:{entry}")

    for reason in _check_skills(profile, sections):
        add(reason)

    known_orgs = [
        edu["school"] for edu in profile["education"]
    ] + [exp["employer"] for exp in profile["experience"]]
    non_org_facts = [
        *[edu["degree"] for edu in profile["education"]],
        *[exp["title"] for exp in profile["experience"]],
        *[skill["written_as"] for skill in profile["skills"]],
        *[cert["name"] for cert in profile["certifications"]],
        *[cert["issuer"] for cert in profile["certifications"]],
        *[extra["text"] for extra in profile["extras"]],
        profile["person"]["full_name"],
        profile["person"]["city"],
        *[exp["city"] for exp in profile["experience"]],
    ]
    indexed = build_normalized_index(text)
    non_org_spans = [
        span
        for value in non_org_facts
        if value
        for span in find_fact_spans(text, value, indexed=indexed)
    ]
    for match in _ORG_RUN_RE.finditer(text):
        run = match.group(0)
        if not _ORG_TRIGGER_RE.search(run):
            continue
        m_start, m_end = match.start(), match.end()
        if any(f_start <= m_start and m_end <= f_end for f_start, f_end in non_org_spans):
            continue
        lowered = run.lower()
        if any(
            name and (name.lower() in lowered or lowered in name.lower())
            for name in known_orgs
        ):
            continue
        add(f"invented_org:{run}")

    return reasons


@dataclass(frozen=True)
class VerifyResult:
    """Outcome of verifying one reply, with spans only when it is accepted."""

    ok: bool
    text: str
    reasons: list[str]
    spans: list[dict]


def verify_resume(profile: dict, sections: Sequence[dict]) -> VerifyResult:
    """Check required facts and invented content, then locate fact spans."""
    text = flatten(sections)
    reasons = check_required_facts(text, required_facts(profile))
    reasons.extend(find_invented(profile, sections))
    ok = not reasons
    return VerifyResult(
        ok=ok,
        text=text,
        reasons=reasons,
        spans=locate_spans(text, profile) if ok else [],
    )
