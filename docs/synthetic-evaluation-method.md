# Synthetic evaluation method (SOPs 1–3)

Status: construction rules (my call), reviewed by the owner. This document
defines how synthetic answer-key tags map to evaluation labels before any
evaluator code is written (Task 6 Step 1). It does not change any data.

## SOP 1 definitions (pinned; the thesis picks which one is primary and the report shows all)

- `parse_success_rate`: the score call succeeded (HTTP 2xx, `success` true,
  not FAILED) **and** the profile contains a name and at least one of
  education, experience, or skill.
- `no_intervention_rate`: among applicants whose answer key has no defects,
  no traps that should raise a flag, and no unrecognized skills (per
  `skill_labels.jsonl`), the share the service returned `PROCESSED` for.
- `correct_flag_rate`: among all applicants, the share where the service's
  `PROCESSED` or `PARTIALLY_PROCESSED` matches what the answer key implies
  (no expected flags gives `PROCESSED`, at least one expected flag gives
  `PARTIALLY_PROCESSED`).
- `core_fields_correct_rate` ("parsed and standardized correctly"): the share
  where the service profile's name, email, and phone all match the profile
  values exactly after normalization; `core_fields_correct_fuzzy_rate` reports
  the same with fuzzy matching at 0.85, separately. A field absent from the
  recorded resume text counts correct only when the service also leaves it
  absent. Reported overall and by resume format, quality, and layout, with
  95% intervals. MISSING variants are excluded from SOP 1.
- `why_partially_processed`: for applicants whose answer key has no expected
  flags, the breakdown of why the service returned PARTIALLY_PROCESSED,
  classified from its response fields: extraction/OCR warnings
  (`text_extraction.warnings`) alone, missing information
  (`validation.missing_information`), invalid format
  (`validation.invalid_format`), unrecognized skill/role
  (`skill_analysis`/`job_role_analysis` unrecognized lists), credential
  warnings (`credential_verification` warning flags), multiple reasons, or
  other/none.

Each is reported with a 95% bootstrap interval and broken down by format,
quality level, and layout. A resume with a deliberately malformed email
counts as correctly handled when INVALID_FORMAT is flagged (no double
counting between SOP 1 and SOP 2).

## SOP 2 mapping table

Construction rules (my call), reviewed by the owner (amended after Task 6
Step 1 review). Tag vocabulary read from `training/synthetic/records.py`
(`compute_trap_tags`, lines 98–123),
`training/synthetic/qualification.py` (`find_defects`, lines 85–118), and
`data/synthetic/ground_truth.jsonl` (counts = applicants carrying the tag;
tags co-occur). Labels: MISSING, INVALID_FORMAT, UNRECOGNIZED,
INVALID_CREDENTIAL, MANUAL_VERIFICATION, NONE, plus REQUIREMENT_GAP which is
outside SOP 2 (see below).

| Tag | Applicants | What the resume contains | Expected SOP 2 label(s) | Service should flag? | Reason |
|---|---:|---|---|---|---|
| malformed_email | 18 | Email fails format validation | INVALID_FORMAT | Yes | Format check belongs in validation.invalid_format. |
| malformed_phone | 12 | Phone fails format validation | INVALID_FORMAT | Yes | Format check belongs in validation.invalid_format. |
| overlapping_jobs | 18 | Two experience entries overlap by >60 days | MANUAL_VERIFICATION | Yes | Detection counts when the service raises any credential issue, review flag, or the INVALID_CREDENTIAL decision, whichever label it uses; the kind of escalation is reported separately. |
| future_dated_entry | 27 | Experience/education/cert/extra dated after 2026-12-01 | MANUAL_VERIFICATION | Yes | Same detection rule as overlapping_jobs; escalation kind reported separately. |
| award_with_date | 105 | An award/project extra with a year | NONE (SOP 4 extraction trap) | No | Counts spurious JOB_TITLE entities; if the profile has a total experience value, it is compared with the facts. |
| certificate_like_duty | 186 | Duty hints mention certificate-like tasks inside experience bullets | NONE (SOP 4 extraction trap) | No | Counts spurious CERTIFICATION entities (extracted but not in the case facts). |
| alias_skill_wording | 226 | Required skill written in alias surface form | Stratification only | No (applicant level) | Item-level truth per wording comes from `skill_labels.jsonl` (`in_dictionary_now`). |
| nondictionary_skill_wording | 113 | Required skill whose surface form was not in the dictionary at generation | Stratification only | Item level only | Item-level truth per wording comes from `skill_labels.jsonl`; applicant-level UNRECOGNIZED is derived from those labels, not from this tag alone. |
| missing_required_cert | 150 | Applied job requires a certification the applicant does not claim | REQUIREMENT_GAP (outside SOP 2) | No (not a missing-information flag) | The service's required information is name/email/phone only. Evaluated under SOP 3: the decision should not be PERFECT_FOR_THE_JOB; report how many got PERFECT (an earlier code review found this exact logic bug, so expect PERFECT to appear wrongly) and, without pass/fail, whether the gap appears in validation or the score breakdown. |
| no_experience_heading | 31 | Style omits the experience section heading | NONE (SOP 4 extraction trap) | No | Measures JOB_TITLE recall for these applicants against the others; a missing heading is not missing required information. |
| include_personal_details=false | 91 | Style flag set false in `profiles.jsonl`; recorded text still contains a Contact block | MISSING only for fields actually absent from the recorded text (none in this dataset) | Only if absent | Determination: exact profile name/email/phone values searched in the latest verified resume text — all 91 contain all three fields (0 absent), so this row contributes 0 expected-MISSING applicants. The flag removes only extra personal fields (city/birthdate/civil status) from the writer output. |

Evaluation sketch (Task 6 Step 2): (a) applicant-level precision/recall/F1
per label (flag present or not), with MANUAL_VERIFICATION detected by any
credential issue, review flag, or INVALID_CREDENTIAL decision and the
escalation kind reported separately; (b) item-level skills using
`skill_labels.jsonl` (`in_dictionary_now`) as truth for RECOGNIZED versus
UNRECOGNIZED against the service's recognized/unrecognized lists;
(c) UNRECOGNIZED must not by itself make a rejection — report how many
applicants whose only flag is an unrecognized skill were still rejected;
(d) REQUIREMENT_GAP applicants: report how many got PERFECT_FOR_THE_JOB
and whether the gap is visible in validation or the score breakdown.

MISSING cannot be tested by the base dataset; see missing-information variants.

INVALID_CREDENTIAL expectations do not come from resume tags. At the
post-documents stage an applicant is expected INVALID_CREDENTIAL when
`document_coverage.jsonl` says `with_documents_outcome` is
INVALID_CREDENTIAL because of a document in the discrepancy group (124
applicants in the current plan: train 84, dev 10, test 30). At the
resume-only stage, 75 applicants have `gt_outcome_resume_only` =
INVALID_CREDENTIAL; the generator produces those from defects alone
(`qualification.decide_outcome` returns INVALID_CREDENTIAL whenever
`find_defects` is non-empty): malformed_email 18, malformed_phone 12,
overlapping_jobs 18, future_dated_entry 27 — each such applicant carries
exactly one defect, and no other outcome carries any defect.

## SOP 3 mapping and stages

Service decision → ground-truth outcome (`DECISION_TO_GT`, pinned in
`evaluation/contract.py`):

| Service decision | Ground-truth outcome |
|---|---|
| PERFECT_FOR_THE_JOB | PERFECT |
| FIT_FOR_OTHER_JOB | FIT_FOR_OTHER_JOB |
| NOT_FITTED_TO_JOB | NOT_FITTED |
| INVALID_CREDENTIAL | INVALID_CREDENTIAL |

Named secondary binaries (always shown next to the four-status result,
never silently collapsed): (1) *qualified for the applied job* — positive is
PERFECT_FOR_THE_JOB, negatives are the other three; (2) *acceptable for the
pipeline* — positive is PERFECT_FOR_THE_JOB or FIT_FOR_OTHER_JOB,
negatives are NOT_FITTED_TO_JOB and INVALID_CREDENTIAL.

Stages: `pre_documents` compares the score call's decision against
`gt_outcome_resume_only` (ground truth `computed_outcome`);
`post_documents` compares the reclassify decision against
`gt_outcome_with_documents`. The latter comes from
`document_coverage.jsonl` (`with_documents_outcome`), built by the planner
rule: `INVALID_CREDENTIAL` if any generated document is a discrepancy,
otherwise equal to the resume-only outcome. Missing claims never change it.

## Qualification level (SOP 5 ground truth)

Field: `qualification_level` in `ground_truth.jsonl`, integer 0–3, ordered
0 (lowest) < 1 < 2 < 3 (highest); present in data: 3×150, 1×56, 0×94, 2×0.
Level 2 has **zero applicants**: the rule below can produce level 2 in
principle (exactly one minor failing category), but no generated applicant
lands there — the generated backgrounds either meet everything (3) or fail
in patterns that map to 1 or 0. For SOP 5 the ordinal levels in use are
therefore 0, 1, and 3, with half the data (150/300) at level 3; the report
must say so.
Determined by rule in `training/synthetic/qualification.py`:
`compute_gaps` (lines 35–60) compares the applicant with the applied job
(skill gap, education gap by `EDU_RANK`, same-family experience-year gap,
certification gap), then `qualification_level` (lines 63–82): no failing
category → 3; exactly one failing category and it is minor (skill gap 1,
education gap 1, experience gap ≤ 1.0 year, or cert gap 1) → 2; one or two
failing categories (non-minor single counts here by the `count <= 2` rule)
→ 1; three or more failing categories → 0. Built by construction from the
generator's gaps; it does not call the scorer.

## Known limits

- Synthetic data only: resumes/documents are generated text (plan 2 wording,
  plan 4 templates), not real applicant files.
- Small test split: 60 applicants (train 210, dev 30), so test-split
  intervals are wide and must be shown with every number.
- One wording writer: 136 of 141 AI templates are from groq (Gemini 5, tor
  only); test-split wording differs by sentences, not by writer.
- Answer key by construction: expected labels/verdicts are construction
  rules in this document and the planner, not independent human judgments;
  dictionary drift since generation is handled via `skill_labels.jsonl`
  (9 flipped wordings at pin time).
- Scans and phone photos are degraded from the same clean PDF; document
  verdicts mix extraction errors with verifier behavior when the service
  profile is used (`--oracle-profile` separates the two).

## Transport

The harness has two transports. `inprocess` (the default for evaluation runs)
sends the same multipart request through the real FastAPI application via an
in-process ASGI transport (`fastapi.testclient.TestClient(app)`), with no
network socket. It is used because a uvicorn WinError 64 socket error killed
the HTTP server mid-run during the dev dry run. It does not test sockets or
HTTP parsing. `http` uses the real `http://127.0.0.1:8001` server; an HTTP
equivalence check of 5 applicants is optional. Runs record their transport
in the header, and reports refuse to merge runs with different transports
unless `--allow-mixed-transport` is passed.
