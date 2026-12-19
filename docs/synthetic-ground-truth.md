# Synthetic Ground-Truth Method

Ground truth for the synthetic hospitality resume dataset is derived **by construction** directly from structured applicant attributes and target job requirements (`nlp-service/training/synthetic/qualification.py`). It **does not call or reuse the NLP service's screening scorer code**, keeping synthetic evaluation independent of the scorer's implementation.

All date comparisons use the fixed reference date `2026-12-01`.

## 1. Requirement Gaps

Given an `Applicant` and a `Job`:

- **`skill_gap`**: Number of `job.required_skills` whose canonical name is missing from the applicant's `SkillItem.canonical` set. (Surface wording and `in_dictionary` flags do not affect `skill_gap`.)
- **`edu_gap`**: `max(0, EDU_RANK[job.min_education] - applicant_rank)`, where `EDU_RANK` maps `none -> 0`, `senior_high_school -> 1`, `vocational -> 2`, `associate -> 3`, `bachelors -> 4`, and `applicant_rank` is the highest rank among education entries with `status == "graduated"` (`0` if none, including `"undergraduate"` entries).
- **`exp_gap_years`**: `max(0.0, job.min_experience_years - years)`, where `years` is the overlap-merged duration (`days / 365.25`, `end=None` treated as `2026-12-01`) across experience entries whose `role_family` equals `job.role_family`.
- **`cert_gap`**: Number of `job.required_certifications` absent from the applicant's certification names.

## 2. Qualification Level (`0`–`3`)

Each non-zero gap is a failing category. A single failing category is **minor** when `skill_gap == 1`, `edu_gap == 1`, `exp_gap_years <= 1.0`, or `cert_gap == 1`.

- **Level 3**: `0` failing categories.
- **Level 2**: Exactly `1` failing category, and it is minor.
- **Level 1**: `1` major failing category, or exactly `2` failing categories.
- **Level 0**: `3` or more failing categories.

## 3. Credential Defects

`find_defects` detects four defect kinds (sorted):

- `malformed_phone`: Phone fails `^09\d{2}-\d{3}-\d{4}$`.
- `malformed_email`: Email fails `^[\w.+-]+@[\w-]+\.[\w.]+$`.
- `overlapping_jobs`: Two employment periods overlap by more than `60` days.
- `future_dated_entry`: Any experience start/end date, education `start_year`/`end_year`, certification year, or extra year is after the reference date (`2026-12-01`).

## 4. Outcome Precedence

Outcomes are assigned in strict order:

1. **`INVALID_CREDENTIAL`**: Any defect is present (`len(find_defects) > 0`).
2. **`PERFECT_FOR_THE_JOB`**: No defects, and `qualification_level` for the applied job is `3`.
3. **`FIT_FOR_OTHER_JOB`**: No defects, applied job level is `< 3`, and at least one other open job in `JOBS` reaches qualification level `3`.
4. **`NOT_FITTED_TO_JOB`**: No defects, and no open job reaches qualification level `3`.
