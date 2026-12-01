"""Deterministic applicant sampler verified against qualification-by-construction."""
from __future__ import annotations

from dataclasses import replace
from datetime import date
import math
import random

from training.synthetic.catalog import (
    BACKGROUNDS,
    CERT_LIKE_DUTIES,
    CITIES,
    DEFECT_KINDS,
    DEGREES,
    EDU_RANK,
    EMPLOYERS,
    FIRST_NAMES,
    JOBS,
    LAST_NAMES,
    MIDDLE_NAMES,
    OVERSEAS_EMPLOYERS,
    REFERENCE_DATE,
    SCHOOLS,
    SKILL_VARIANTS,
    UNRECOGNIZED_SKILL_POOL,
    UNRELATED_DEGREES,
    UNRELATED_EMPLOYERS,
    UNRELATED_TITLES,
)
from training.synthetic.formatting import break_email, break_phone, make_email, make_phone
from training.synthetic.models import (
    Applicant,
    Certification,
    Education,
    Experience,
    Extra,
    Job,
    Outcome,
    SkillItem,
)
from training.synthetic.qualification import decide_outcome
from training.synthetic.reference_adapter import is_in_dictionary

_OVERSEAS_CITIES = ("Dubai", "Singapore", "Doha", "Abu Dhabi", "Athens", "Miami")
_CIVIL_STATUSES = ("Single", "Married")
_AWARD_TEXTS = (
    "Employee of the Quarter",
    "Best Guest Service Citation",
    "Zero-Incident Safety Commendation",
    "Dean's Lister Hospitality Recognition",
)
_PROJECT_TEXTS = (
    "Front Desk Queue Reduction Pilot",
    "Banquet Table Turnover SOP Rollout",
    "Housekeeping Linen Par Audit Project",
    "Kitchen Waste Tracking Spreadsheet",
)
_GENERIC_DUTIES = (
    "Coordinated shift handoffs with team members and supervisors",
    "Maintained accurate daily logs and service checklists",
    "Delivered prompt assistance during peak guest occupancy",
    "Followed standard property procedures and hygiene guidelines",
)


class SamplingError(RuntimeError):
    """Raised when an applicant cannot satisfy the target outcome."""


def _background_meets_job(bg_name: str, job: Job) -> bool:
    spec = BACKGROUNDS[bg_name]
    rank = 0 if bg_name == "undergraduate" else EDU_RANK[spec.education_level]
    eff_years = spec.years_max if spec.related_experience else 0.0
    return rank >= EDU_RANK[job.min_education] and eff_years >= job.min_experience_years


def compatible_backgrounds(job: Job, target: Outcome) -> tuple[str, ...]:
    """Return all background keys capable of reaching `target` for `job`."""
    if target in ("PERFECT_FOR_THE_JOB", "INVALID_CREDENTIAL"):
        return tuple(name for name in BACKGROUNDS if _background_meets_job(name, job))
    if target == "FIT_FOR_OTHER_JOB":
        return tuple(
            name
            for name in BACKGROUNDS
            if any(
                other.job_id != job.job_id and _background_meets_job(name, other)
                for other in JOBS
            )
        )
    if target == "NOT_FITTED_TO_JOB":
        return tuple(BACKGROUNDS.keys())
    raise ValueError(f"Unsupported outcome: {target!r}")


def _make_skill_item(canonical: str, rng: random.Random) -> SkillItem:
    variants = SKILL_VARIANTS.get(canonical, ())
    if variants and rng.random() >= 0.60:
        written_as = rng.choice(variants)
    else:
        written_as = canonical
    return SkillItem(
        canonical=canonical,
        written_as=written_as,
        in_dictionary=is_in_dictionary("skill", written_as),
    )


def _shift_months(d: date, delta_months: int) -> date:
    """Shift a date by `delta_months`, returning the 1st of the resulting month."""
    total = d.year * 12 + (d.month - 1) + delta_months
    year, month_idx = divmod(total, 12)
    return date(year, month_idx + 1, 1)


def _min_months_for_years(years: float) -> int:
    if years <= 0:
        return 0
    # Add 1 month so 12-month non-leap spans (365 days < 365.25) always clear the threshold.
    return math.ceil(years * 12) + 1


def _build_chunks_months(
    total_months_needed: int,
    rng: random.Random,
    quirks: tuple[str, ...],
    need_at_least_two: bool,
) -> list[int]:
    """Return job durations in whole months ordered newest-first (`chunks[0]` is latest)."""
    has_gap = "employment_gap" in quirks
    is_hopping = "job_hopping" in quirks
    has_overseas = "overseas_experience" in quirks

    if is_hopping:
        if total_months_needed <= 0:
            c0 = rng.randint(5, 8)
            c1 = rng.randint(4, 7)
            c2 = rng.randint(4, 8)
            return [c0, c1, c2]
        c0 = rng.randint(5, 10)
        c1 = rng.randint(4, 7)  # <= 7 so +1mo gap + 3mo overlap stays <= 11mo (< 365d)
        remaining = max(0, total_months_needed - c0 - c1)
        n_rest = max(1, math.ceil(remaining / 10)) if remaining else 1
        rest = []
        for idx in range(n_rest):
            left = max(0, remaining - sum(rest))
            slots_left = n_rest - idx
            chunk = min(11, max(4, math.ceil(left / slots_left))) if left else rng.randint(4, 9)
            rest.append(chunk)
        while c0 + c1 + sum(rest) < total_months_needed:
            rest.append(rng.randint(5, 10))
        return [c0, c1, *rest]

    min_chunks = 3 if (has_gap and need_at_least_two) else (2 if (has_gap or need_at_least_two) else 1)
    if total_months_needed <= 0:
        if min_chunks >= 2:
            return [rng.randint(5, 9) for _ in range(min_chunks)]
        if has_overseas:
            return [rng.randint(6, 12)]
        return []

    n_chunks = max(min_chunks, 2 if total_months_needed >= 30 else 1)
    base = max(5, math.ceil(total_months_needed / n_chunks))
    return [base + rng.randint(0, 2) for _ in range(n_chunks)]


def _build_experiences(
    total_months_needed: int,
    role_family: str,
    title: str,
    rng: random.Random,
    quirks: tuple[str, ...],
    need_at_least_two: bool = False,
) -> tuple[Experience, ...]:
    chunks = _build_chunks_months(total_months_needed, rng, quirks, need_at_least_two)
    if not chunks:
        return ()

    effective_family = "other" if total_months_needed <= 0 else role_family
    use_present = rng.random() < 0.25
    cursor_end: date | None = None if use_present else _shift_months(REFERENCE_DATE, -rng.randint(1, 6))

    gap_idx = len(chunks) - 2  # Oldest adjacent pair; never modified by overlapping_jobs.
    raw_periods: list[tuple[date, date | None]] = []
    for idx, dur_months in enumerate(chunks):
        end_ref = REFERENCE_DATE if cursor_end is None else cursor_end
        start = _shift_months(end_ref, -dur_months)
        raw_periods.append((start, cursor_end))
        if idx < len(chunks) - 1:
            if "employment_gap" in quirks and idx == gap_idx:
                gap_months = rng.randint(13, 16)
            elif "job_hopping" in quirks and idx == 0:
                gap_months = 1
            else:
                gap_months = rng.randint(1, 3)
            cursor_end = _shift_months(start, -gap_months)

    raw_periods.reverse()
    overseas_idx = rng.randrange(len(raw_periods)) if "overseas_experience" in quirks else -1

    entries: list[Experience] = []
    for idx, (start, end) in enumerate(raw_periods):
        if idx == overseas_idx:
            employer = rng.choice(OVERSEAS_EMPLOYERS)
            city = rng.choice(_OVERSEAS_CITIES)
        elif effective_family == "other":
            employer = rng.choice(UNRELATED_EMPLOYERS)
            city = rng.choice(CITIES)
        else:
            employer = rng.choice(EMPLOYERS)
            city = rng.choice(CITIES)

        entry_title = rng.choice(UNRELATED_TITLES) if effective_family == "other" else title
        duty_list = [rng.choice(_GENERIC_DUTIES)]
        if rng.random() < 0.35:
            duty_list.append(rng.choice(CERT_LIKE_DUTIES))

        entries.append(
            Experience(
                title=entry_title,
                employer=employer,
                city=city,
                role_family=effective_family,
                start=start,
                end=end,
                duty_hints=tuple(duty_list),
            )
        )
    return tuple(entries)


def _build_education(
    background: str,
    earliest_work_year: int,
    birth_year: int,
    rng: random.Random,
) -> tuple[Education, ...]:
    spec = BACKGROUNDS[background]
    level = spec.education_level
    if background in ("unrelated_degree", "career_shifter"):
        degree = rng.choice(UNRELATED_DEGREES)
    else:
        degree = rng.choice(DEGREES[level])
    school = rng.choice(SCHOOLS)
    duration = 4 if level == "bachelors" else 2

    if background == "undergraduate":
        start_year = rng.randint(2023, 2025)
        return (Education(degree, school, level, start_year, None, "undergraduate"),)

    max_end = min(REFERENCE_DATE.year, max(birth_year + 22, earliest_work_year))
    min_end = min(max_end, birth_year + 18 + duration)
    end_year = rng.randint(min_end, max_end)
    start_year = end_year - duration
    return (Education(degree, school, level, start_year, end_year, "graduated"),)


def _inject_defect(
    applicant: Applicant, defect: str, rng: random.Random, quirks: tuple[str, ...]
) -> Applicant:
    if defect == "malformed_phone":
        return replace(applicant, phone=break_phone(applicant.phone, rng))
    if defect == "malformed_email":
        return replace(applicant, email=break_email(applicant.email, rng))
    if defect == "overlapping_jobs":
        exps = list(applicant.experience)
        if len(exps) < 2:
            raise SamplingError("Cannot inject overlapping_jobs with fewer than 2 jobs")
        older = exps[-2]
        newer = exps[-1]
        new_end = min(REFERENCE_DATE, _shift_months(newer.start, 3))
        if (new_end - newer.start).days <= 60:
            new_end = REFERENCE_DATE
        exps[-2] = replace(older, end=new_end)
        return replace(applicant, experience=tuple(exps))
    if defect == "future_dated_entry":
        future_year = REFERENCE_DATE.year + 1
        if applicant.experience and "job_hopping" not in quirks:
            exps = list(applicant.experience)
            exps[-1] = replace(exps[-1], end=date(future_year, rng.randint(1, 10), 1))
            return replace(applicant, experience=tuple(exps))
        if applicant.certifications:
            certs = list(applicant.certifications)
            certs[0] = replace(certs[0], year=future_year)
            return replace(applicant, certifications=tuple(certs))
        edus = list(applicant.education)
        edus[0] = replace(edus[0], end_year=future_year, status="graduated")
        return replace(applicant, education=tuple(edus))
    raise ValueError(f"Unsupported defect: {defect!r}")


def _build_candidate(
    rng: random.Random,
    applicant_id: str,
    applied_job: Job,
    target: Outcome,
    background: str,
    quirks: tuple[str, ...],
) -> Applicant:
    spec = BACKGROUNDS[background]
    first = rng.choice(FIRST_NAMES)
    middle = rng.choice(MIDDLE_NAMES)
    last = rng.choice(LAST_NAMES)
    email = make_email(first, last, rng)
    phone = make_phone(rng)
    city = rng.choice(CITIES)
    civil_status = rng.choice(_CIVIL_STATUSES)

    defect: str | None = None
    goal_job = applied_job
    if target == "INVALID_CREDENTIAL":
        defect = rng.choice(DEFECT_KINDS)
    elif target == "FIT_FOR_OTHER_JOB":
        alt_candidates = [
            j
            for j in JOBS
            if j.job_id != applied_job.job_id and _background_meets_job(background, j)
        ]
        if not alt_candidates:
            raise SamplingError(f"No alternate job for {background} / {applied_job.job_id}")
        diff_family = [j for j in alt_candidates if j.role_family != applied_job.role_family]
        goal_job = rng.choice(diff_family or alt_candidates)

    if target == "NOT_FITTED_TO_JOB":
        exp_role_family = applied_job.role_family if spec.related_experience else "other"
        if applied_job.min_experience_years > 0 and spec.related_experience:
            max_months = max(0, int(applied_job.min_experience_years * 12) - 4)
            total_months = min(max_months, int(spec.years_max * 12))
            if total_months < 6:
                total_months = 0
        else:
            low = min(spec.years_min, min(2.0, spec.years_max))
            high = max(low, min(2.0, spec.years_max))
            total_months = int(rng.uniform(low, high) * 12)
        experiences = _build_experiences(
            total_months,
            exp_role_family,
            applied_job.title if exp_role_family != "other" else rng.choice(UNRELATED_TITLES),
            rng,
            quirks,
        )
        # At most 1 required skill of applied_job and no certifications so every job fails >= 2 categories.
        skill_items = [_make_skill_item(applied_job.required_skills[0], rng)]
        certs: tuple[Certification, ...] = ()
    else:
        min_years = max(spec.years_min, goal_job.min_experience_years)
        target_years = rng.uniform(min_years, max(min_years, spec.years_max))
        total_months = max(
            _min_months_for_years(goal_job.min_experience_years),
            _min_months_for_years(target_years) if target_years > 0 else 0,
        )
        experiences = _build_experiences(
            total_months,
            goal_job.role_family,
            goal_job.title,
            rng,
            quirks,
            need_at_least_two=(defect == "overlapping_jobs"),
        )
        skill_items = [_make_skill_item(s, rng) for s in goal_job.required_skills]
        certs = tuple(
            Certification(
                name=cert_name,
                issuer="TESDA" if "TESDA" in cert_name or "NC II" in cert_name else "Hospitality Training Institute",
                year=rng.randint(2019, REFERENCE_DATE.year),
            )
            for cert_name in goal_job.required_certifications
        )

    if "unrecognized_skills" in quirks:
        k = rng.randint(1, 3)
        for item in rng.sample(UNRECOGNIZED_SKILL_POOL, k=k):
            skill_items.append(SkillItem(canonical=item, written_as=item, in_dictionary=False))

    earliest_start = min((exp.start for exp in experiences), default=REFERENCE_DATE)
    max_birth_year = min(2005, earliest_start.year - 18)
    min_birth_year = min(max_birth_year, max(1975, max_birth_year - 15))
    birth_year = rng.randint(min_birth_year, max_birth_year)
    birthdate = date(birth_year, rng.randint(1, 12), rng.randint(1, 28))

    education = _build_education(background, earliest_start.year, birth_year, rng)
    # Keep certification years <= REFERENCE_DATE and after age 18.
    min_cert_year = min(REFERENCE_DATE.year, birth_year + 18)
    certs = tuple(
        replace(c, year=rng.randint(min_cert_year, REFERENCE_DATE.year)) for c in certs
    )

    extras: tuple[Extra, ...] = ()
    if rng.random() < 0.35:
        kind = rng.choice(("award", "project"))
        text = rng.choice(_AWARD_TEXTS if kind == "award" else _PROJECT_TEXTS)
        extra_year = rng.randint(min_cert_year, REFERENCE_DATE.year)
        extras = (Extra(kind=kind, text=text, year=extra_year),)

    candidate = Applicant(
        applicant_id=applicant_id,
        background=background,
        first_name=first,
        middle_name=middle,
        last_name=last,
        email=email,
        phone=phone,
        city=city,
        birthdate=birthdate,
        civil_status=civil_status,
        education=education,
        experience=experiences,
        skills=tuple(skill_items),
        certifications=certs,
        extras=extras,
    )
    if defect is not None:
        candidate = _inject_defect(candidate, defect, rng, quirks)
    return candidate


def sample_applicant(
    rng: random.Random,
    applicant_id: str,
    applied_job: Job,
    target: Outcome,
    background: str,
    quirks: tuple[str, ...] = (),
) -> Applicant:
    """Sample a fictional Applicant verified to match `target` via `decide_outcome`."""
    if background not in BACKGROUNDS:
        raise SamplingError(f"Unknown background: {background!r}")
    if background not in compatible_backgrounds(applied_job, target):
        raise SamplingError(
            f"Background {background!r} cannot achieve {target!r} for {applied_job.job_id}"
        )

    for _ in range(50):
        candidate = _build_candidate(rng, applicant_id, applied_job, target, background, quirks)
        if decide_outcome(candidate, applied_job, JOBS, REFERENCE_DATE) == target:
            return candidate

    raise SamplingError(
        f"Failed to sample {target!r} for {applied_job.job_id} ({background}) in 50 attempts"
    )
