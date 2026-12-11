"""Mutation catalog: how each supporting document differs from the resume."""
from __future__ import annotations

from collections.abc import Mapping
from difflib import SequenceMatcher
import math
import random
import re
from dataclasses import dataclass

from training.synthetic.catalog import (
    DEGREES,
    EMPLOYERS,
    FIRST_NAMES,
    JOBS,
    LAST_NAMES,
    MIDDLE_NAMES,
    OVERSEAS_EMPLOYERS,
    SCHOOLS,
    UNRELATED_DEGREES,
    UNRELATED_EMPLOYERS,
    UNRELATED_TITLES,
)
from training.synthetic.documents.doc_catalog import (
    DEGREE_ABBREVIATIONS,
    DOC_KINDS,
    FICTIONAL_ISSUERS,
)
from training.synthetic.documents.facts import DocApplicant

BASE_FACT_KEYS: dict[str, tuple[str, ...]] = {
    "coe": ("NAME", "EMPLOYER", "TITLE", "START", "END"),
    "diploma": ("NAME", "DEGREE", "SCHOOL", "END_YEAR"),
    "tor": ("NAME", "DEGREE", "SCHOOL", "START_YEAR", "END_YEAR"),
    "credential": ("NAME", "CERTIFICATION", "ISSUER", "YEAR"),
}


class MutationNotApplicable(ValueError):
    """The mutation cannot be applied to this document's facts."""


@dataclass(frozen=True)
class MutationSpec:
    tag: str
    group: str
    kinds: tuple[str, ...]
    fields: tuple[str, ...]
    expected_verdict: str | None
    strength: str
    scorer_checks_field: bool


_SPECS: tuple[MutationSpec, ...] = (
    MutationSpec("matched", "matched", DOC_KINDS, (), "VERIFIED", "firm", True),
    MutationSpec(
        "middle_initial_variation", "benign", DOC_KINDS, ("NAME",), "VERIFIED", "firm", True
    ),
    MutationSpec(
        "nickname_added", "benign", DOC_KINDS, ("NAME",), "VERIFIED", "firm", True
    ),
    MutationSpec(
        "date_format_variation", "benign", ("coe",), ("START", "END"), "VERIFIED", "firm", True
    ),
    MutationSpec(
        "employer_suffix", "benign", ("coe",), ("EMPLOYER",), "VERIFIED", "firm", True
    ),
    MutationSpec(
        "degree_abbreviation",
        "benign",
        ("diploma", "tor"),
        ("DEGREE",),
        "VERIFIED",
        "firm",
        True,
    ),
    MutationSpec(
        "coe_employer_different",
        "discrepancy",
        ("coe",),
        ("EMPLOYER",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "coe_title_different",
        "discrepancy",
        ("coe",),
        ("TITLE",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "coe_dates_shifted",
        "discrepancy",
        ("coe",),
        ("START", "END"),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "coe_dates_shortened",
        "discrepancy",
        ("coe",),
        ("END",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "diploma_degree_different",
        "discrepancy",
        ("diploma",),
        ("DEGREE",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "diploma_school_different",
        "discrepancy",
        ("diploma",),
        ("SCHOOL",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "credential_level_different",
        "discrepancy",
        ("credential",),
        ("CERTIFICATION",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "credential_issuer_different",
        "discrepancy",
        ("credential",),
        ("ISSUER",),
        "DISCREPANCY",
        "firm",
        True,
    ),
    MutationSpec(
        "diploma_year_different",
        "discrepancy",
        ("diploma",),
        ("END_YEAR",),
        "DISCREPANCY",
        "scorer_unchecked_field",
        False,
    ),
    MutationSpec(
        "credential_year_later",
        "discrepancy",
        ("credential",),
        ("YEAR",),
        "DISCREPANCY",
        "scorer_unchecked_field",
        False,
    ),
    MutationSpec(
        "name_different_person",
        "discrepancy",
        DOC_KINDS,
        ("NAME",),
        "DISCREPANCY",
        "name_gate_conflict",
        True,
    ),
    MutationSpec(
        "name_garbled", "unable", DOC_KINDS, ("NAME",), "UNABLE_TO_VERIFY", "firm", True
    ),
    MutationSpec(
        "name_surname_variant", "unable", DOC_KINDS, ("NAME",), "UNABLE_TO_VERIFY", "firm", True
    ),
    MutationSpec(
        "name_nickname_only", "unable", DOC_KINDS, ("NAME",), "UNABLE_TO_VERIFY", "firm", True
    ),
    MutationSpec(
        "heavy_blur",
        "unable",
        DOC_KINDS,
        (),
        "UNABLE_TO_VERIFY",
        "ocr_dependent",
        False,
    ),
    MutationSpec(
        "unclaimed_extra", "unclaimed", ("coe", "credential"), (), None, "undefined", False
    ),
)

MUTATIONS: dict[str, MutationSpec] = {spec.tag: spec for spec in _SPECS}

_NICKNAMES: tuple[str, ...] = (
    "Bhing",
    "Boy",
    "Chat",
    "Dodong",
    "Ging",
    "Inday",
    "Jing",
    "Kiko",
    "Lalay",
    "Meng",
    "Nene",
    "Tess",
)
_EMPLOYER_SUFFIXES: tuple[str, ...] = ("Inc.", "Corp.")
_NC_RE = re.compile(r"\bNC\s*(II|III)\b")
_MONTH_ABBR = (
    "",
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
)
_MONTH_FULL = (
    "",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)
_DATE_STYLES = ("iso", "mon_yyyy", "month_yyyy", "mm_yyyy")


def _is_present(value: str) -> bool:
    return value.strip().lower() == "present"


def _parse_month(value: str) -> tuple[int, int] | None:
    text = value.strip()
    match = re.fullmatch(r"(\d{4})-(\d{2})", text)
    if match:
        return int(match.group(1)), int(match.group(2))
    match = re.fullmatch(r"([A-Za-z]{3}) (\d{4})", text)
    if match:
        month = _MONTH_ABBR.index(match.group(1).title())
        return int(match.group(2)), month
    match = re.fullmatch(r"([A-Za-z]+) (\d{4})", text)
    if match:
        try:
            month = _MONTH_FULL.index(match.group(1).title())
        except ValueError:
            return None
        return int(match.group(2)), month
    match = re.fullmatch(r"(\d{2})/(\d{4})", text)
    if match:
        return int(match.group(2)), int(match.group(1))
    return None


def _detect_style(value: str) -> str:
    text = value.strip()
    if re.fullmatch(r"\d{4}-\d{2}", text):
        return "iso"
    if re.fullmatch(r"[A-Za-z]{3} \d{4}", text):
        return "mon_yyyy"
    if re.fullmatch(r"[A-Za-z]+ \d{4}", text):
        return "month_yyyy"
    if re.fullmatch(r"\d{2}/\d{4}", text):
        return "mm_yyyy"
    return "iso"


def _format_month(year: int, month: int, style: str) -> str:
    if style == "iso":
        return f"{year:04d}-{month:02d}"
    if style == "mon_yyyy":
        return f"{_MONTH_ABBR[month]} {year}"
    if style == "month_yyyy":
        return f"{_MONTH_FULL[month]} {year}"
    if style == "mm_yyyy":
        return f"{month:02d}/{year}"
    raise ValueError(style)


def _shift_month(value: tuple[int, int], delta: int) -> tuple[int, int]:
    year, month = value
    total = year * 12 + (month - 1) + delta
    new_year, new_month = divmod(total, 12)
    return new_year, new_month + 1


def _require_month(value: str, field: str) -> tuple[int, int]:
    parsed = _parse_month(value)
    if parsed is None:
        raise MutationNotApplicable(f"{field} is not a month: {value!r}")
    return parsed


def _pick(rng: random.Random, pool: tuple[str, ...], forbidden: str) -> str:
    choices = [item for item in pool if item != forbidden]
    if not choices:
        raise MutationNotApplicable(f"No replacement differs from {forbidden!r}")
    return rng.choice(choices)


def _join_name(*parts: str) -> str:
    return " ".join(part for part in parts if part)


_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_TOKEN_RE = re.compile(r"[^\W\d_]+", re.UNICODE)


def _name_tokens(value: str) -> list[str]:
    return [token.lower() for token in _TOKEN_RE.findall(value)]


def _token_gate_matches(one: str, other: str) -> bool:
    """Mirror the scorer name gate: close length and fuzzy ratio at least 0.85."""
    return (
        abs(len(one) - len(other)) <= 2
        and SequenceMatcher(None, one, other).ratio() >= 0.85
    )


def _surname_variant_pick(last: str, rng: random.Random) -> str:
    original = _name_tokens(last)
    choices = [
        candidate
        for candidate in LAST_NAMES
        if candidate != last
        and not any(
            _token_gate_matches(token, candidate_token)
            for token in original
            for candidate_token in _name_tokens(candidate)
        )
    ]
    if not choices:
        raise MutationNotApplicable("No surname variant differs from the resume surname")
    return rng.choice(choices)


def _nickname_only_pick(first: str, middle: str, rng: random.Random) -> str:
    given = _name_tokens(first) + _name_tokens(middle)
    choices = [
        nickname
        for nickname in _NICKNAMES
        if nickname.lower() != first.lower()
        and not any(
            _token_gate_matches(nickname.lower(), token) for token in given
        )
    ]
    if not choices:
        raise MutationNotApplicable("No nickname differs from the resume name")
    return rng.choice(choices)


def _garble(last: str, rng: random.Random) -> str:
    letter_positions = [index for index, char in enumerate(last) if char.isalpha()]
    if not letter_positions:
        raise MutationNotApplicable("Surname has no letters to garble")
    required = min(
        len(letter_positions),
        max(3, math.ceil(0.40 * len(letter_positions))),
    )
    original_tokens = _name_tokens(last)
    for _ in range(200):
        chars = list(last)
        for position in rng.sample(letter_positions, required):
            original = chars[position]
            alphabet = _LETTERS if original.isupper() else _LETTERS.lower()
            chars[position] = rng.choice(
                [char for char in alphabet if char.lower() != original.lower()]
            )
        garbled = "".join(chars)
        if SequenceMatcher(None, last.lower(), garbled.lower()).ratio() >= 0.70:
            continue
        garbled_tokens = _name_tokens(garbled)
        if len(garbled_tokens) != len(original_tokens):
            continue
        if any(
            _token_gate_matches(token, garbled_token)
            for token in original_tokens
            for garbled_token in garbled_tokens
        ):
            continue
        return garbled
    raise MutationNotApplicable("Could not garble the last name")


def _all_degrees() -> tuple[str, ...]:
    return (
        *[degree for degrees in DEGREES.values() for degree in degrees],
        *UNRELATED_DEGREES,
    )


def apply_mutation(
    tag: str,
    base_facts: Mapping[str, str],
    applicant: DocApplicant,
    rng: random.Random,
    split: str,
) -> tuple[dict[str, str], tuple[str, ...]]:
    """Return the mutated fact map and the fields that actually changed."""
    if tag not in MUTATIONS:
        raise KeyError(tag)
    facts = dict(base_facts)
    if tag in ("matched", "heavy_blur", "unclaimed_extra"):
        return facts, ()

    first = applicant.name.first
    middle = applicant.name.middle
    last = applicant.name.last

    if tag == "middle_initial_variation":
        if not middle:
            raise MutationNotApplicable("Applicant has no middle name")
        full = _join_name(first, middle, last)
        initial = _join_name(first, f"{middle[0]}.", last)
        facts["NAME"] = full if facts["NAME"] == initial else initial
    elif tag == "nickname_added":
        nickname = _pick(rng, _NICKNAMES, first)
        facts["NAME"] = f"{facts['NAME']} ({nickname})"
    elif tag == "date_format_variation":
        current = _detect_style(facts["START"])
        target = rng.choice([style for style in _DATE_STYLES if style != current])
        start = _require_month(facts["START"], "START")
        facts["START"] = _format_month(*start, target)
        if _is_present(facts["END"]):
            facts["END"] = "Present" if facts["END"] == "present" else "present"
        else:
            facts["END"] = _format_month(*_require_month(facts["END"], "END"), target)
    elif tag == "employer_suffix":
        suffix = rng.choice(_EMPLOYER_SUFFIXES)
        facts["EMPLOYER"] = f"{facts['EMPLOYER']} {suffix}"
    elif tag == "degree_abbreviation":
        try:
            facts["DEGREE"] = DEGREE_ABBREVIATIONS[facts["DEGREE"]]
        except KeyError:
            raise MutationNotApplicable(
                f"No abbreviation for degree {facts['DEGREE']!r}"
            ) from None
    elif tag == "coe_employer_different":
        facts["EMPLOYER"] = _pick(
            rng,
            (*EMPLOYERS, *OVERSEAS_EMPLOYERS, *UNRELATED_EMPLOYERS),
            facts["EMPLOYER"],
        )
    elif tag == "coe_title_different":
        facts["TITLE"] = _pick(
            rng,
            (*[job.title for job in JOBS], *UNRELATED_TITLES),
            facts["TITLE"],
        )
    elif tag == "coe_dates_shifted":
        delta = rng.randint(6, 18)
        style = _detect_style(facts["START"])
        start = _require_month(facts["START"], "START")
        new_start = _shift_month(start, delta)
        facts["START"] = _format_month(*new_start, style)
        if _is_present(facts["END"]):
            end = _shift_month(new_start, rng.randint(1, 6))
        else:
            end = _shift_month(_require_month(facts["END"], "END"), delta)
        facts["END"] = _format_month(*end, style)
    elif tag == "coe_dates_shortened":
        style = _detect_style(facts["END"]) if not _is_present(facts["END"]) else _detect_style(facts["START"])
        start = _require_month(facts["START"], "START")
        if _is_present(facts["END"]):
            new_end = _shift_month(start, rng.randint(1, 3))
        else:
            old_end = _require_month(facts["END"], "END")
            new_end = _shift_month(old_end, -rng.randint(12, 24))
            if new_end >= old_end:
                new_end = _shift_month(old_end, -12)
            if new_end < start:
                new_end = start
            if new_end == old_end:
                raise MutationNotApplicable("Could not shorten the employment dates")
        facts["END"] = _format_month(*new_end, style)
    elif tag == "diploma_degree_different":
        facts["DEGREE"] = _pick(rng, _all_degrees(), facts["DEGREE"])
    elif tag == "diploma_school_different":
        facts["SCHOOL"] = _pick(rng, SCHOOLS, facts["SCHOOL"])
    elif tag == "credential_level_different":
        match = _NC_RE.search(facts["CERTIFICATION"])
        if not match:
            raise MutationNotApplicable("Certification has no NC level")
        level = "III" if match.group(1) == "II" else "II"
        mutated = _NC_RE.sub(f"NC {level}", facts["CERTIFICATION"])
        if mutated == facts["CERTIFICATION"]:
            raise MutationNotApplicable("NC level did not change")
        facts["CERTIFICATION"] = mutated
    elif tag == "credential_issuer_different":
        facts["ISSUER"] = _pick(rng, FICTIONAL_ISSUERS, facts["ISSUER"])
    elif tag == "diploma_year_different":
        year = int(facts["END_YEAR"])
        facts["END_YEAR"] = str(year + rng.choice((-3, -2, -1, 1, 2, 3)))
    elif tag == "credential_year_later":
        year = int(facts["YEAR"])
        facts["YEAR"] = str(year + rng.randint(1, 3))
    elif tag == "name_different_person":
        facts["NAME"] = _join_name(
            _pick(rng, FIRST_NAMES, first),
            rng.choice(MIDDLE_NAMES),
            _pick(rng, LAST_NAMES, last),
        )
    elif tag == "name_garbled":
        facts["NAME"] = _join_name(first, middle, _garble(last, rng))
    elif tag == "name_surname_variant":
        facts["NAME"] = _join_name(first, middle, _surname_variant_pick(last, rng))
    elif tag == "name_nickname_only":
        # Keep only the surname's final token: keeping a multiword surname
        # verbatim would let its prefix token pass the scorer name gate.
        surname_token = _TOKEN_RE.findall(last)[-1]
        facts["NAME"] = _join_name(_nickname_only_pick(first, middle, rng), surname_token)
    else:  # pragma: no cover - guarded by the MUTATIONS lookup
        raise KeyError(tag)

    changed = tuple(field for field in facts if facts[field] != base_facts[field])
    return facts, changed
