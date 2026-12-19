"""Frozen domain models for synthetic applicant profile generation."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Literal

Outcome = Literal[
    "PERFECT_FOR_THE_JOB",
    "FIT_FOR_OTHER_JOB",
    "NOT_FITTED_TO_JOB",
    "INVALID_CREDENTIAL",
]


@dataclass(frozen=True)
class Job:
    """Target hospitality position and its screening requirements."""

    job_id: str
    title: str
    role_family: str
    required_skills: tuple[str, ...]
    min_education: str
    min_experience_years: float
    required_certifications: tuple[str, ...]


@dataclass(frozen=True)
class Education:
    """Single educational attainment entry."""

    degree: str
    school: str
    level: str
    start_year: int
    end_year: int | None
    status: str  # "graduated" | "undergraduate"


@dataclass(frozen=True)
class Experience:
    """Single employment history entry."""

    title: str
    employer: str
    city: str
    role_family: str
    start: date
    end: date | None  # None = present; role_family "other" for unrelated work
    duty_hints: tuple[str, ...]


@dataclass(frozen=True)
class SkillItem:
    """Skill claim pairing canonical name with surface wording and dictionary flag."""

    canonical: str
    written_as: str
    in_dictionary: bool


@dataclass(frozen=True)
class Certification:
    """Training certificate or license entry."""

    name: str
    issuer: str
    year: int


@dataclass(frozen=True)
class Extra:
    """Non-employment dated item such as an award or project."""

    kind: str  # "award" | "project"
    text: str
    year: int


@dataclass(frozen=True)
class Applicant:
    """Complete fictional applicant profile."""

    applicant_id: str
    background: str
    first_name: str
    middle_name: str
    last_name: str
    email: str
    phone: str
    city: str
    birthdate: date
    civil_status: str
    education: tuple[Education, ...]
    experience: tuple[Experience, ...]
    skills: tuple[SkillItem, ...]
    certifications: tuple[Certification, ...]
    extras: tuple[Extra, ...]


@dataclass(frozen=True)
class Style:
    """Writing and formatting preferences passed to the writer prompt."""

    section_names: dict[str, str | None]
    tone: str
    length: str
    language_mix: str
    include_objective: bool
    include_personal_details: bool
    typo_level: str
    date_format: str
    name_format: str


@dataclass(frozen=True)
class RenderingPlan:
    """Split, visual layout, file format, and scan quality assignment."""

    split: str
    layout: str
    file_format: str
    file_extension: str
    quality_level: str


@dataclass(frozen=True)
class Gaps:
    """Computed requirement gaps between an applicant and a job."""

    skill_gap: int
    edu_gap: int
    exp_gap_years: float
    cert_gap: int
