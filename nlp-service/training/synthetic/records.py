"""Profile (LLM-facing) and ground-truth record serialization helpers."""
from __future__ import annotations

from collections.abc import Sequence

from training.synthetic.catalog import CERT_LIKE_DUTIES, REFERENCE_DATE
from training.synthetic.formatting import (
    format_date,
    format_name,
    is_valid_email,
    is_valid_phone,
)
from training.synthetic.models import Applicant, Job, Outcome, RenderingPlan, Style
from training.synthetic.qualification import (
    compute_gaps,
    decide_outcome,
    find_defects,
    qualification_level,
)

_MONTH_FULL = (
    "",
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)
_CERT_LIKE_SET = frozenset(CERT_LIKE_DUTIES)


def render_profile(applicant: Applicant, style: Style) -> dict:
    """Serialize the LLM-facing applicant profile without any ground-truth fields."""
    bday = applicant.birthdate
    birthdate_str = f"{_MONTH_FULL[bday.month]} {bday.day}, {bday.year}"

    return {
        "id": applicant.applicant_id,
        "person": {
            "full_name": format_name(
                applicant.first_name,
                applicant.middle_name,
                applicant.last_name,
                style.name_format,
            ),
            "email": applicant.email,
            "phone": applicant.phone,
            "city": applicant.city,
            "birthdate": birthdate_str,
            "civil_status": applicant.civil_status,
        },
        "education": [
            {
                "degree": edu.degree,
                "school": edu.school,
                "level": edu.level,
                "start_year": edu.start_year,
                "end_year": edu.end_year,
                "status": edu.status,
            }
            for edu in applicant.education
        ],
        "experience": [
            {
                "title": exp.title,
                "employer": exp.employer,
                "city": exp.city,
                "role_family": exp.role_family,
                "start": format_date(exp.start, style.date_format),
                "end": format_date(exp.end, style.date_format),
                "duty_hints": list(exp.duty_hints),
            }
            for exp in applicant.experience
        ],
        "skills": [
            {"name": item.canonical, "written_as": item.written_as}
            for item in applicant.skills
        ],
        "certifications": [
            {"name": cert.name, "issuer": cert.issuer, "year": cert.year}
            for cert in applicant.certifications
        ],
        "extras": [
            {"kind": extra.kind, "text": extra.text, "year": extra.year}
            for extra in applicant.extras
        ],
        "style": {
            "section_names": dict(style.section_names),
            "tone": style.tone,
            "length": style.length,
            "language_mix": style.language_mix,
            "include_objective": style.include_objective,
            "include_personal_details": style.include_personal_details,
            "typo_level": style.typo_level,
            "date_format": style.date_format,
            "name_format": style.name_format,
        },
    }


def compute_trap_tags(applicant: Applicant, applied_job: Job, style: Style) -> tuple[str, ...]:
    """Identify known NLP/screening trap tags present on an applicant/style pair."""
    tags: list[str] = []
    if applicant.extras:
        tags.append("award_with_date")
    if any(duty in _CERT_LIKE_SET for exp in applicant.experience for duty in exp.duty_hints):
        tags.append("certificate_like_duty")
    if any(item.written_as != item.canonical for item in applicant.skills):
        tags.append("alias_skill_wording")

    required_skills = set(applied_job.required_skills)
    if any(item.canonical in required_skills and not item.in_dictionary for item in applicant.skills):
        tags.append("nondictionary_skill_wording")

    have_certs = {cert.name for cert in applicant.certifications}
    if any(req not in have_certs for req in applied_job.required_certifications):
        tags.append("missing_required_cert")

    if not is_valid_phone(applicant.phone):
        tags.append("malformed_phone")
    if not is_valid_email(applicant.email):
        tags.append("malformed_email")
    if style.section_names.get("experience") is None:
        tags.append("no_experience_heading")

    return tuple(sorted(tags))


def build_ground_truth(
    applicant: Applicant,
    applied_job: Job,
    target: Outcome,
    style: Style,
    plan: RenderingPlan,
    open_jobs: Sequence[Job],
    quirks: tuple[str, ...],
) -> dict:
    """Build the evaluation ground-truth record for one synthetic applicant."""
    gaps = compute_gaps(applicant, applied_job, REFERENCE_DATE)
    level = qualification_level(gaps)
    defects = find_defects(applicant, REFERENCE_DATE)
    computed = decide_outcome(applicant, applied_job, open_jobs, REFERENCE_DATE)
    trap_tags = compute_trap_tags(applicant, applied_job, style)

    alt_job_id: str | None = None
    if computed == "FIT_FOR_OTHER_JOB":
        for job in open_jobs:
            if job.job_id != applied_job.job_id:
                if qualification_level(compute_gaps(applicant, job, REFERENCE_DATE)) == 3:
                    alt_job_id = job.job_id
                    break

    return {
        "id": applicant.applicant_id,
        "applied_job_id": applied_job.job_id,
        "intended_outcome": target,
        "computed_outcome": computed,
        "qualification_level": level,
        "gaps": {
            "skill_gap": gaps.skill_gap,
            "edu_gap": gaps.edu_gap,
            "exp_gap_years": gaps.exp_gap_years,
            "cert_gap": gaps.cert_gap,
        },
        "defects": list(defects),
        "trap_tags": list(trap_tags),
        "quirks": list(quirks),
        "background": applicant.background,
        "alt_job_id": alt_job_id,
        "experience_iso": [
            {
                "start": format_date(exp.start, "iso"),
                "end": "present" if exp.end is None else format_date(exp.end, "iso"),
                "role_family": exp.role_family,
            }
            for exp in applicant.experience
        ],
        "skills": [
            {
                "canonical": item.canonical,
                "written_as": item.written_as,
                "in_dictionary": item.in_dictionary,
            }
            for item in applicant.skills
        ],
        "document_plan": None,
        "writer_model": None,
        "rendering": {
            "split": plan.split,
            "layout": plan.layout,
            "file_format": plan.file_format,
            "file_extension": plan.file_extension,
            "quality_level": plan.quality_level,
        },
    }
