"""Qualification-by-construction and credential defect detection."""
from __future__ import annotations

from collections.abc import Sequence
from datetime import date

from training.synthetic.catalog import EDU_RANK
from training.synthetic.formatting import is_valid_email, is_valid_phone
from training.synthetic.models import Applicant, Experience, Gaps, Job, Outcome


def total_experience_years(experience: Sequence[Experience], reference_date: date) -> float:
    """Compute merged duration in years across experience entries (365.25 days/year)."""
    intervals: list[tuple[date, date]] = []
    for exp in experience:
        end = exp.end if exp.end is not None else reference_date
        if end > exp.start:
            intervals.append((exp.start, end))
    if not intervals:
        return 0.0

    intervals.sort(key=lambda pair: (pair[0], pair[1]))
    merged: list[list[date]] = [[intervals[0][0], intervals[0][1]]]
    for start, end in intervals[1:]:
        if start <= merged[-1][1]:
            if end > merged[-1][1]:
                merged[-1][1] = end
        else:
            merged.append([start, end])

    total_days = sum((end - start).days for start, end in merged)
    return total_days / 365.25


def compute_gaps(applicant: Applicant, job: Job, reference_date: date) -> Gaps:
    """Compute skill, education, same-family experience, and certification gaps."""
    have_skills = {item.canonical for item in applicant.skills}
    skill_gap = sum(1 for req in job.required_skills if req not in have_skills)

    graduated_ranks = [
        EDU_RANK.get(edu.level, 0)
        for edu in applicant.education
        if edu.status == "graduated"
    ]
    applicant_rank = max(graduated_ranks, default=0)
    edu_gap = max(0, EDU_RANK[job.min_education] - applicant_rank)

    same_family_exp = [exp for exp in applicant.experience if exp.role_family == job.role_family]
    years = total_experience_years(same_family_exp, reference_date)
    exp_gap_years = max(0.0, job.min_experience_years - years)

    have_certs = {cert.name for cert in applicant.certifications}
    cert_gap = sum(1 for req in job.required_certifications if req not in have_certs)

    return Gaps(
        skill_gap=skill_gap,
        edu_gap=edu_gap,
        exp_gap_years=exp_gap_years,
        cert_gap=cert_gap,
    )


def qualification_level(gaps: Gaps) -> int:
    """Convert Gaps into a 0-3 qualification level."""
    failing_is_minor: list[bool] = []
    if gaps.skill_gap > 0:
        failing_is_minor.append(gaps.skill_gap == 1)
    if gaps.edu_gap > 0:
        failing_is_minor.append(gaps.edu_gap == 1)
    if gaps.exp_gap_years > 0:
        failing_is_minor.append(gaps.exp_gap_years <= 1.0)
    if gaps.cert_gap > 0:
        failing_is_minor.append(gaps.cert_gap == 1)

    count = len(failing_is_minor)
    if count == 0:
        return 3
    if count == 1 and failing_is_minor[0]:
        return 2
    if count <= 2:
        return 1
    return 0


def find_defects(applicant: Applicant, reference_date: date) -> tuple[str, ...]:
    """Return a sorted tuple of credential/data defects present on an applicant."""
    defects: set[str] = set()
    if not is_valid_phone(applicant.phone):
        defects.add("malformed_phone")
    if not is_valid_email(applicant.email):
        defects.add("malformed_email")

    exps = applicant.experience
    for i in range(len(exps)):
        end_i = exps[i].end if exps[i].end is not None else reference_date
        for j in range(i + 1, len(exps)):
            end_j = exps[j].end if exps[j].end is not None else reference_date
            overlap_start = max(exps[i].start, exps[j].start)
            overlap_end = min(end_i, end_j)
            if (overlap_end - overlap_start).days > 60:
                defects.add("overlapping_jobs")
                break

    has_future_exp = any(
        exp.start > reference_date or (exp.end is not None and exp.end > reference_date)
        for exp in applicant.experience
    )
    has_future_edu = any(
        edu.start_year > reference_date.year
        or (edu.end_year is not None and edu.end_year > reference_date.year)
        for edu in applicant.education
    )
    has_future_cert = any(cert.year > reference_date.year for cert in applicant.certifications)
    has_future_extra = any(extra.year > reference_date.year for extra in applicant.extras)
    if has_future_exp or has_future_edu or has_future_cert or has_future_extra:
        defects.add("future_dated_entry")

    return tuple(sorted(defects))


def decide_outcome(
    applicant: Applicant,
    applied_job: Job,
    open_jobs: Sequence[Job],
    reference_date: date,
) -> Outcome:
    """Derive screening outcome by construction from defects and requirement gaps."""
    if find_defects(applicant, reference_date):
        return "INVALID_CREDENTIAL"
    if qualification_level(compute_gaps(applicant, applied_job, reference_date)) == 3:
        return "PERFECT_FOR_THE_JOB"
    for job in open_jobs:
        if job.job_id != applied_job.job_id:
            if qualification_level(compute_gaps(applicant, job, reference_date)) == 3:
                return "FIT_FOR_OTHER_JOB"
    return "NOT_FITTED_TO_JOB"
