"""Deterministic answer key for the synthetic supporting documents."""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
import random

from training.synthetic.catalog import (
    REFERENCE_DATE,
    UNRELATED_EMPLOYERS,
    UNRELATED_TITLES,
)
from training.synthetic.documents.doc_catalog import (
    DOC_FORMAT_WEIGHTS,
    DOC_LAYOUT_POOLS,
    DOC_QUALITY_WEIGHTS,
    FICTIONAL_ISSUERS,
    LANGUAGE_MIXES,
    PHOTO_EXTENSION_WEIGHTS,
    SCORER_TYPE,
    SIGNATORIES,
    TONES,
    UNRELATED_CERTIFICATIONS,
)
from training.synthetic.documents.facts import DocApplicant
from training.synthetic.documents.mutations import (
    MUTATIONS,
    MutationNotApplicable,
    _parse_month,
    apply_mutation,
)
from training.synthetic.formatting import format_date, format_name
from training.synthetic.render.jobs import rng_for

COVERAGE_WEIGHTS: dict[str, float] = {"full": 0.40, "partial": 0.35, "none": 0.25}
MUTATION_GROUP_WEIGHTS: dict[str, float] = {
    "matched": 0.45,
    "benign": 0.20,
    "discrepancy": 0.25,
    "unable": 0.10,
}
UNCLAIMED_RATE = 0.30
MAX_DOCUMENTS = 4

EFFECT_BY_GROUP: dict[str, str] = {
    "matched": "FULL_CREDIT",
    "benign": "FULL_CREDIT",
    "discrepancy": "INVALID_CREDENTIAL",
    "unable": "HALF_CREDIT_NO_ESCALATION",
    "unclaimed": "UNDEFINED",
}

NAME_FORMATS: tuple[str, ...] = (
    "first_mi_last",
    "first_middle_last",
    "last_comma_first_mi",
    "first_last",
)
DATE_STYLES: tuple[str, ...] = ("iso", "mon_yyyy", "month_yyyy", "mm_yyyy")

_LEVEL_RANK: dict[str, int] = {
    "senior_high_school": 0,
    "vocational": 1,
    "associate": 2,
    "bachelors": 3,
}


@dataclass(frozen=True)
class _Claim:
    """One documentable claim and where it lives in the applicant record."""

    kind: str
    ref_kind: str
    index: int


def _draw(rng: random.Random, weights: dict[str, float]) -> str:
    return rng.choices(tuple(weights), weights=tuple(weights.values()))[0]


def _month(value: str) -> tuple[int, int]:
    """Parse `YYYY-MM` into a year and month."""
    year, month = value.split("-")
    return int(year), int(month)


def _printed_month(value: str, style: str) -> str:
    """Format an ISO month in one of the resume date styles."""
    if value.lower() == "present":
        return "Present"
    year, month = _month(value)
    return format_date(date(year, month, 1), style)


def _experience_months(start: str, end: str) -> int:
    start_year, start_month = _month(start)
    end_year, end_month = (
        (REFERENCE_DATE.year, REFERENCE_DATE.month)
        if end.lower() == "present"
        else _month(end)
    )
    return (end_year - start_year) * 12 + (end_month - start_month)


def _education_claim(applicant: DocApplicant, rng: random.Random) -> _Claim | None:
    graduates = [
        (index, education)
        for index, education in enumerate(applicant.education)
        if education.status == "graduated" and education.end_year is not None
    ]
    if not graduates:
        return None
    index, _ = max(
        graduates,
        key=lambda pair: (
            _LEVEL_RANK.get(pair[1].level, -1),
            pair[1].end_year or 0,
            -pair[0],
        ),
    )
    kind = "diploma" if rng.random() < 0.70 else "tor"
    return _Claim(kind, "education", index)


def _documentable_claims(applicant: DocApplicant, rng: random.Random) -> list[_Claim]:
    """Education, then the two longest jobs, then up to two certifications."""
    claims: list[_Claim] = []
    education = _education_claim(applicant, rng)
    if education is not None:
        claims.append(education)

    longest = sorted(
        range(len(applicant.experience)),
        key=lambda index: (
            -_experience_months(
                applicant.experience[index].start, applicant.experience[index].end
            ),
            index,
        ),
    )[:2]
    claims.extend(_Claim("coe", "experience", index) for index in longest)

    claims.extend(
        _Claim("credential", "certification", index)
        for index in range(min(2, len(applicant.certifications)))
    )
    # Four-document limit: keep education and experience, then certifications.
    return claims[:MAX_DOCUMENTS]


def _claim_ref(claim: _Claim) -> dict:
    return {"kind": claim.ref_kind, "index": claim.index}


def _claim_facts(
    claim: _Claim,
    applicant: DocApplicant,
    name_format: str,
    date_style: str,
) -> tuple[dict[str, str], dict[str, str]]:
    """Return the printed facts and their ISO date fields for one claim."""
    name = format_name(applicant.name.first, applicant.name.middle, applicant.name.last, name_format)
    if claim.kind == "coe":
        experience = applicant.experience[claim.index]
        facts = {
            "NAME": name,
            "EMPLOYER": experience.employer,
            "TITLE": experience.title,
            "START": _printed_month(experience.start, date_style),
            "END": _printed_month(experience.end, date_style),
        }
        return facts, {"START": experience.start, "END": experience.end}

    if claim.kind in ("diploma", "tor"):
        education = applicant.education[claim.index]
        end_year = str(education.end_year)
        start_year = str(education.start_year)
        if claim.kind == "diploma":
            return (
                {
                    "NAME": name,
                    "DEGREE": education.degree,
                    "SCHOOL": education.school,
                    "END_YEAR": end_year,
                },
                {"END_YEAR": end_year},
            )
        return (
            {
                "NAME": name,
                "DEGREE": education.degree,
                "SCHOOL": education.school,
                "START_YEAR": start_year,
                "END_YEAR": end_year,
            },
            {"START_YEAR": start_year, "END_YEAR": end_year},
        )

    certification = applicant.certifications[claim.index]
    year = str(certification.year)
    return (
        {
            "NAME": name,
            "CERTIFICATION": certification.name,
            "ISSUER": certification.issuer,
            "YEAR": year,
        },
        {"YEAR": year},
    )


def _pick_unrelated_employer(applicant: DocApplicant, rng: random.Random) -> tuple[str, str]:
    employers = {item.employer for item in applicant.experience}
    titles = {item.title for item in applicant.experience}
    pairs = [
        (employer, title)
        for employer in UNRELATED_EMPLOYERS
        for title in UNRELATED_TITLES
        if employer not in employers and title not in titles
    ]
    return rng.choice(pairs)


def _unclaimed_facts(
    kind: str,
    applicant: DocApplicant,
    name_format: str,
    date_style: str,
    rng: random.Random,
) -> tuple[dict[str, str], dict[str, str]]:
    """Facts for a document about something the resume never claims."""
    name = format_name(applicant.name.first, applicant.name.middle, applicant.name.last, name_format)
    if kind == "coe":
        employer, title = _pick_unrelated_employer(applicant, rng)
        start_year = rng.randint(2015, 2019)
        start_month = rng.randint(1, 12)
        length = rng.randint(6, 18)
        total = start_year * 12 + (start_month - 1) + length
        end_year, end_month = divmod(total, 12)
        start = f"{start_year:04d}-{start_month:02d}"
        end = f"{end_year:04d}-{end_month + 1:02d}"
        facts = {
            "NAME": name,
            "EMPLOYER": employer,
            "TITLE": title,
            "START": _printed_month(start, date_style),
            "END": _printed_month(end, date_style),
        }
        return facts, {"START": start, "END": end}

    claimed = {item.name for item in applicant.certifications}
    choices = [entry for entry in UNRELATED_CERTIFICATIONS if entry not in claimed]
    certification = rng.choice(choices)
    issuer = rng.choice(FICTIONAL_ISSUERS)
    year = str(rng.randint(2016, 2022))
    facts = {
        "NAME": name,
        "CERTIFICATION": certification,
        "ISSUER": issuer,
        "YEAR": year,
    }
    return facts, {"YEAR": year}


def _pick_mutation(
    kind: str,
    base_facts: dict[str, str],
    applicant: DocApplicant,
    rng: random.Random,
) -> tuple[str, str, dict[str, str], tuple[str, ...]]:
    """Draw a group and an applicable tag, redrawing when the tag cannot apply."""
    for _ in range(40):
        group = _draw(rng, MUTATION_GROUP_WEIGHTS)
        tags = sorted(
            tag
            for tag, spec in MUTATIONS.items()
            if spec.group == group and kind in spec.kinds
        )
        if not tags:
            continue
        tag = rng.choice(tags)
        try:
            facts, changed = apply_mutation(
                tag, base_facts, applicant, rng, applicant.split
            )
        except MutationNotApplicable:
            continue
        return tag, group, facts, changed
    facts, changed = apply_mutation("matched", base_facts, applicant, rng, applicant.split)
    return "matched", "matched", facts, changed


def _format_extension(rng: random.Random) -> tuple[str, str]:
    file_format = _draw(rng, DOC_FORMAT_WEIGHTS)
    if file_format == "phone_photo":
        extension = _draw(rng, PHOTO_EXTENSION_WEIGHTS)
    else:
        extension = "pdf"
    return file_format, extension


def _corrected_quality(
    file_format: str, planned_quality: str, quality_rng: random.Random
) -> str:
    """Native is always clean; phone draws mild/medium/heavy renormalized."""
    if file_format == "native_pdf":
        return "clean"
    if file_format == "phone_photo":
        levels = ("mild", "medium", "heavy")
        weights = [DOC_QUALITY_WEIGHTS[level] for level in levels]
        return quality_rng.choices(levels, weights=weights)[0]
    return planned_quality


def _issue_date(kind: str, facts_iso: dict[str, str], rng: random.Random) -> str:
    """Pick a plausible issue date from the document's own date facts."""
    if kind == "coe":
        value = facts_iso["END"]
        if value.lower() == "present":
            value = f"{REFERENCE_DATE.year:04d}-{REFERENCE_DATE.month:02d}"
        year, month = _month(value)
    elif kind == "credential":
        year, month = int(facts_iso["YEAR"]), rng.randint(1, 12)
    elif kind == "diploma":
        year, month = int(facts_iso["END_YEAR"]), rng.randint(1, 12)
    else:  # tor, unclaimed credential
        raw = facts_iso.get("END_YEAR") or facts_iso.get("YEAR")
        if raw is None:
            year, month = rng.randint(2016, 2022), rng.randint(1, 12)
        else:
            year, month = int(raw), rng.randint(1, 12)
    return date(year, month, rng.randint(1, 28)).isoformat()


def _derive_issue_date(kind: str, printed_facts: dict, rng: random.Random) -> str:
    """Issue date derived from the document's own printed facts."""
    if kind in ("diploma", "tor"):
        year = int(printed_facts["END_YEAR"])
        return date(year, rng.choice((5, 6, 7, 8)), rng.randint(1, 28)).isoformat()
    if kind == "credential":
        year = int(printed_facts["YEAR"])
        return date(year, rng.randint(1, 12), rng.randint(1, 28)).isoformat()
    end = str(printed_facts["END"])
    if end.casefold() == "present":
        return (REFERENCE_DATE - timedelta(days=rng.randint(1, 60))).isoformat()
    parsed = _parse_month(end)
    if parsed is None:
        raise ValueError(f"Cannot parse printed END date: {end!r}")
    year, month = parsed
    return (date(year, month, 1) + timedelta(days=rng.randint(1, 60))).isoformat()


def _discard_reference_draw(rng: random.Random, reference_no: str) -> str:
    """Consume the old reference-number draw so other draws do not shift."""
    rng.randint(1000, 9999)
    return reference_no


def _document_row(
    applicant: DocApplicant,
    claim: _Claim,
    number: int,
    seed: int,
    rng: random.Random,
) -> dict:
    kind = claim.kind
    name_format = rng.choice(NAME_FORMATS)
    date_style = rng.choice(DATE_STYLES)
    base_facts, facts_iso = _claim_facts(claim, applicant, name_format, date_style)
    resume_facts, _ = _claim_facts(
        claim, applicant, applicant.name_format, applicant.date_format
    )

    tag, group, facts, changed = _pick_mutation(kind, base_facts, applicant, rng)
    spec = MUTATIONS[tag]

    file_format, extension = _format_extension(rng)
    planned_quality = _draw(rng, DOC_QUALITY_WEIGHTS)
    quality_level = planned_quality
    if tag == "heavy_blur":
        quality_level = "heavy"
        if file_format == "native_pdf":
            file_format = rng.choice(("scanned_pdf", "phone_photo"))
            extension = (
                "pdf"
                if file_format == "scanned_pdf"
                else _draw(rng, PHOTO_EXTENSION_WEIGHTS)
            )
    else:
        quality_level = _corrected_quality(
            file_format,
            planned_quality,
            rng_for(seed, f"{applicant.id}-{kind}-{number}", "quality"),
        )

    signatory = rng.choice(SIGNATORIES[applicant.split])
    _issue_date(kind, facts_iso, rng)  # discarded: keeps later draws unchanged
    rng.randint(1000, 9999)  # discarded old reference draw, see _issue_date
    issue_rng = rng_for(seed, f"{applicant.id}-{kind}-{number}", "issue_date")
    issue_date = _derive_issue_date(kind, facts, issue_rng)
    reference_no = (
        f"{kind[:3].upper()}-{issue_date[:4]}-{issue_rng.randint(1000, 9999)}"
    )

    return {
        "doc_id": f"{applicant.id}-{kind}-{number}",
        "applicant_id": applicant.id,
        "kind": kind,
        "scorer_type": SCORER_TYPE[kind],
        "split": applicant.split,
        "layout": rng.choice(DOC_LAYOUT_POOLS[kind][applicant.split]),
        "file_format": file_format,
        "file_extension": extension,
        "quality_level": quality_level,
        "claim_ref": _claim_ref(claim),
        "mutation": {"tag": tag, "group": group, "fields": list(changed)},
        "facts": facts,
        "facts_iso": facts_iso,
        "resume_facts": resume_facts,
        "expected_verdict": spec.expected_verdict,
        "expectation_strength": spec.strength,
        "scorer_checks_field": spec.scorer_checks_field,
        "effect_under_current_rule": EFFECT_BY_GROUP[group],
        "style": {
            "tone": rng.choice(TONES),
            "language_mix": rng.choice(LANGUAGE_MIXES),
            "name_format": name_format,
            "date_style": date_style,
            "signatory": signatory.name,
            "reference_no": reference_no,
            "issue_date": issue_date,
        },
    }


def _unclaimed_document(
    applicant: DocApplicant,
    number: int,
    rng: random.Random,
    seed: int,
) -> dict:
    kind = rng.choice(("coe", "credential"))
    name_format = rng.choice(NAME_FORMATS)
    date_style = rng.choice(DATE_STYLES)
    facts, facts_iso = _unclaimed_facts(kind, applicant, name_format, date_style, rng)
    file_format, extension = _format_extension(rng)
    planned_quality = _draw(rng, DOC_QUALITY_WEIGHTS)
    quality_level = _corrected_quality(
        file_format,
        planned_quality,
        rng_for(seed, f"{applicant.id}-{kind}-{number}", "quality"),
    )
    signatory = rng.choice(SIGNATORIES[applicant.split])
    _issue_date(kind, facts_iso, rng)  # discarded: keeps later draws unchanged
    issue_rng = rng_for(seed, f"{applicant.id}-{kind}-{number}", "issue_date")
    issue_date = _derive_issue_date(kind, facts, issue_rng)
    reference_no = (
        f"{kind[:3].upper()}-{issue_date[:4]}-{issue_rng.randint(1000, 9999)}"
    )

    return {
        "doc_id": f"{applicant.id}-{kind}-{number}",
        "applicant_id": applicant.id,
        "kind": kind,
        "scorer_type": SCORER_TYPE[kind],
        "split": applicant.split,
        "layout": rng.choice(DOC_LAYOUT_POOLS[kind][applicant.split]),
        "file_format": file_format,
        "file_extension": extension,
        "quality_level": quality_level,
        "claim_ref": None,
        "mutation": {"tag": "unclaimed_extra", "group": "unclaimed", "fields": []},
        "facts": facts,
        "facts_iso": facts_iso,
        "resume_facts": {},
        "expected_verdict": None,
        "expectation_strength": MUTATIONS["unclaimed_extra"].strength,
        "scorer_checks_field": MUTATIONS["unclaimed_extra"].scorer_checks_field,
        "effect_under_current_rule": EFFECT_BY_GROUP["unclaimed"],
        "style": {
            "tone": rng.choice(TONES),
            "language_mix": rng.choice(LANGUAGE_MIXES),
            "name_format": name_format,
            "date_style": date_style,
            "signatory": signatory.name,
            "reference_no": _discard_reference_draw(rng, reference_no),
            "issue_date": issue_date,
        },
    }


def plan_applicant(applicant: DocApplicant, seed: int) -> tuple[dict, list[dict]]:
    """Return the coverage row and the document rows for one applicant."""
    rng = random.Random(f"{seed}:{applicant.id}:documents")
    claims = _documentable_claims(applicant, rng)
    coverage = _draw(rng, COVERAGE_WEIGHTS) if claims else "none"

    if coverage == "partial" and len(claims) < 2:
        coverage = "none"

    if coverage == "none" or not claims:
        selected: list[_Claim] = []
        missing = claims
        coverage = "none"
    elif coverage == "full":
        selected = claims
        missing = []
    else:
        dropped = rng.randrange(len(claims))
        selected = [claim for index, claim in enumerate(claims) if index != dropped]
        missing = [claims[dropped]]

    documents = [
        _document_row(applicant, claim, number, seed, rng)
        for number, claim in enumerate(selected, start=1)
    ]
    if (
        documents
        and len(documents) < MAX_DOCUMENTS
        and rng.random() < UNCLAIMED_RATE
    ):
        documents.append(_unclaimed_document(applicant, len(documents) + 1, rng, seed))

    outcome = applicant.resume_only_outcome
    if any(row["mutation"]["group"] == "discrepancy" for row in documents):
        outcome = "INVALID_CREDENTIAL"

    coverage_row = {
        "applicant_id": applicant.id,
        "split": applicant.split,
        "coverage": coverage,
        "claims": len(claims),
        "docs": len(documents),
        "missing_claims": [_claim_ref(claim) for claim in missing],
        "resume_only_outcome": applicant.resume_only_outcome,
        "with_documents_outcome": outcome,
    }
    return coverage_row, documents


def build_plan(
    applicants: Sequence[DocApplicant], seed: int
) -> tuple[list[dict], list[dict]]:
    """Return `(coverage_rows, document_rows)` for every applicant, sorted by id."""
    coverage_rows: list[dict] = []
    document_rows: list[dict] = []
    for applicant in sorted(applicants, key=lambda item: item.id):
        coverage_row, documents = plan_applicant(applicant, seed)
        coverage_rows.append(coverage_row)
        document_rows.extend(documents)
    return coverage_rows, document_rows
