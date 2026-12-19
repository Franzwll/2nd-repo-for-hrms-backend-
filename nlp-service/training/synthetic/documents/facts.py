"""Facts source for supporting documents, rebuilt from plan 1's applicants."""
from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

from training.synthetic.generate_profiles import DEFAULT_SEED, build_dataset
from training.synthetic.jsonl import read_jsonl
from training.synthetic.models import Applicant, Style
from training.synthetic.records import render_profile


class ProfileDriftError(ValueError):
    """A stored profile row no longer matches the applicant rebuilt from its seed."""

    def __init__(self, applicant_id: str) -> None:
        self.applicant_id = applicant_id
        super().__init__(
            f"Stored profile for {applicant_id} does not match the rebuilt applicant."
        )


class NameParts(NamedTuple):
    """Full name split into its three written parts."""

    first: str
    middle: str
    last: str


@dataclass(frozen=True)
class EducationClaim:
    degree: str
    school: str
    level: str
    start_year: int
    end_year: int | None
    status: str


@dataclass(frozen=True)
class ExperienceClaim:
    title: str
    employer: str
    city: str
    start: str  # "YYYY-MM"
    end: str  # "YYYY-MM" or "present"


@dataclass(frozen=True)
class CertificationClaim:
    name: str
    issuer: str
    year: int


@dataclass(frozen=True)
class DocApplicant:
    id: str
    split: str
    resume_only_outcome: str
    name: NameParts
    education: tuple[EducationClaim, ...]
    experience: tuple[ExperienceClaim, ...]
    certifications: tuple[CertificationClaim, ...]
    name_format: str = "first_middle_last"
    date_format: str = "iso"


def _style_from_row(row: dict) -> Style:
    style = row["style"]
    return Style(
        section_names=dict(style["section_names"]),
        tone=style["tone"],
        length=style["length"],
        language_mix=style["language_mix"],
        include_objective=style["include_objective"],
        include_personal_details=style["include_personal_details"],
        typo_level=style["typo_level"],
        date_format=style["date_format"],
        name_format=style["name_format"],
    )


def _to_doc_applicant(
    applicant: Applicant, ground_truth: dict, style: Style
) -> DocApplicant:
    iso = ground_truth["experience_iso"]
    return DocApplicant(
        id=applicant.applicant_id,
        split=ground_truth["rendering"]["split"],
        resume_only_outcome=ground_truth["computed_outcome"],
        name=NameParts(
            first=applicant.first_name,
            middle=applicant.middle_name,
            last=applicant.last_name,
        ),
        education=tuple(
            EducationClaim(
                degree=edu.degree,
                school=edu.school,
                level=edu.level,
                start_year=edu.start_year,
                end_year=edu.end_year,
                status=edu.status,
            )
            for edu in applicant.education
        ),
        experience=tuple(
            ExperienceClaim(
                title=exp.title,
                employer=exp.employer,
                city=exp.city,
                start=dates["start"],
                end=dates["end"],
            )
            for exp, dates in zip(applicant.experience, iso, strict=True)
        ),
        certifications=tuple(
            CertificationClaim(name=cert.name, issuer=cert.issuer, year=cert.year)
            for cert in applicant.certifications
        ),
        name_format=style.name_format,
        date_format=style.date_format,
    )


def load_doc_applicants(
    profiles_path: Path,
    ground_truth_path: Path,
    ids: Collection[str] | None = None,
) -> list[DocApplicant]:
    """Load document facts for `ids` (all when None), sorted by id.

    The stored profile is checked field by field against the applicant rebuilt
    from plan 1's deterministic pipeline; a mismatch raises `ProfileDriftError`.
    """
    stored_profiles = read_jsonl(Path(profiles_path))
    ground_truths = {row["id"]: row for row in read_jsonl(Path(ground_truth_path))}

    applicants, rebuilt_profiles, _, _ = build_dataset(len(stored_profiles), DEFAULT_SEED)
    applicants_by_id = {app.applicant_id: app for app in applicants}
    rebuilt_by_id = {row["id"]: row for row in rebuilt_profiles}

    wanted = None if ids is None else set(ids)
    result: list[DocApplicant] = []
    for row in stored_profiles:
        applicant_id = row["id"]
        rebuilt_row = rebuilt_by_id.get(applicant_id)
        applicant = applicants_by_id.get(applicant_id)
        if rebuilt_row is None or applicant is None:
            raise ProfileDriftError(applicant_id)
        if render_profile(applicant, _style_from_row(rebuilt_row)) != row:
            raise ProfileDriftError(applicant_id)
        if wanted is not None and applicant_id not in wanted:
            continue
        ground_truth = ground_truths.get(applicant_id)
        if ground_truth is None:
            raise ProfileDriftError(applicant_id)
        result.append(_to_doc_applicant(applicant, ground_truth, _style_from_row(row)))

    result.sort(key=lambda doc: doc.id)
    return result
