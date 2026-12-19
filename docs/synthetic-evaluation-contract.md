# Synthetic evaluation contract — NLP service as called by Laravel

Read from current code on 2026-12-13. Service: `nlp-service/app/main.py`.
Laravel clients: `backend-laravel/app/Services/NlpService.php`,
`backend-laravel/Modules/ApplicantManagement/app/Services/ScreeningService.php`,
`.../DocumentVerificationService.php`. Base URL: `config('services.nlp.url')`
or env `NLP_SERVICE_URL`, default `http://127.0.0.1:8001`
(`NlpService.php:15`).

## GET /health

- Exists: `main.py:124-139`. Returns `status="ok"`, `base_model`,
  `custom_ner_loaded`, `model_info`, `weights` (0.40/0.30/0.20/0.10,
  `app/config.py:18-23`), `thresholds` (`perfect`, `alternative_job`,
  `required_skills_coverage_min` — all 75.0 / 75.0 / 0.60, `config.py:26-28`).
  Calling it also warms/loads the extractor lazily.
- Laravel: `healthy()` liveness (`NlpService.php:321-328`) and
  `healthDetails()` full body (`:334-346`), both timeout 5s.

## POST /screening/score (multipart)

Service signature `main.py:244-252`: `file` (UploadFile, required) plus five
optional JSON-string form fields, all `Form(default=None)`:

| field | type | absent fallback |
|---|---|---|
| `requirements` | JSON string (object) | `{}` |
| `open_jobs` | JSON string (array) | `[]` |
| `reference_data` | JSON string (object) | `None` → bundled seed JSON |
| `screening_settings` | JSON string (object) | `None` → `app/config` defaults |
| `document_verifications` | JSON string (array) | `[]` |

Invalid JSON in any field → HTTP 422, `detail` string
"requirements/open_jobs/reference_data must be valid JSON strings."
(`main.py:234-241`). `_parse_json_field` also discards non-dict/list JSON
(scalars) to the fallback.

Zero-config: the service needs none of the five fields; with only `file` it
scores against {} requirements, bundled reference data
(`app/data/*.json` via `reference_data.effective_references`), and default
weights/thresholds above (`main.py:253-268`, `app/config.py:18-28`).

Exactly what Laravel sends in a default install (`screenResumeStructured`,
`NlpService.php:126-164`, called from `ScreeningService::screenAndPersist`
`ScreeningService.php:380-389`):

- `requirements`: always, `json_encode(buildRequirements($jobPost))`.
- `open_jobs`: always (possibly `[]`), `json_encode(array_values(...))`.
- `reference_data`: only when DB mapping non-empty (`referenceData()`
  returns null when `screening_reference_data` has no skills/job_roles/
  certifications/education/experience rows; `ScreeningService.php:203-216`).
- `screening_settings`: `screeningSettings()` never returns null in current
  code — per-position override > general stored config > Laravel config
  defaults (`ScreeningService.php:240-295`), mirroring 40/30/20/10, passing
  75, coverage 0.6. So a default install **does** send it.
- `document_verifications`: only when the applicant has verified documents
  (`documentVerifications($applicant)`; `NlpService.php:158-160`).
- Timeout: structured call default 120s, deadline-aware
  `min(120, remaining-10)` (`ScreeningService.php:52,89-91`). Legacy
  `screenResume()` (`NlpService.php:21-28`) sends only `requirements`
  (nullable string) with timeout 30s and returns null on failure.

`buildRequirements` (`ScreeningService.php:114-126`): `job_post_id` (int),
`title`, `required_skills` (normalized `skills_json`), `preferred_skills: []`,
`education_level`, `experience_level`, `required_certifications` (free-text
qualification lines matching NC/certificate/license regex, max 4;
`:154-170`), `required_information: ["name","email","phone"]`.
`buildOpenJobs` (`:131-146`): other active "Open" posts in same shape,
posts with no criteria filtered out.

Success response (`pipeline.analyze_resume_text` return, `pipeline.py:137-168`,
plus file-mode fields `:230-240`): `success`, `processing_status`
(`PROCESSED`/`PARTIALLY_PROCESSED`, `config.py:67-69`), `profile`, `entities`
(list of `{label, text, ...}`), `sections_detected`,
`estimated_years_experience`, `validation` (`missing_information`,
`invalid_format`, `skill_analysis`, `job_role_analysis`,
`credential_analysis`, `credential_issues`, `credential_verification`,
`review_flags`), `requirements_applied`, `match_score`,
`resume_match_score`, `document_verification`, `score_breakdown`,
`screening_status`, `screening_reasons`, `matched_summary`,
`alternative_job`, `mandatory_requirements_met`, `model_info`,
`stage_events` (extract/entities/match/score with durations+detail),
`text_extraction`. Laravel reads/persists: `success`, `processing_status`,
`screening_status`, `match_score`, `resume_match_score`, `score_breakdown`,
`profile`, `entities`, `validation` (+ its `missing_information`,
`invalid_format`, `skill_analysis.unrecognized`,
`job_role_analysis.unrecognized`, `credential_verification.flags/summary`),
`stage_events`, `alternative_job`, `document_verification`,
`screening_reasons`, `model_info` (`ScreeningService.php:765-813`).

Decision names (`app/config.py:74-77`, only these four):
`PERFECT_FOR_THE_JOB`, `FIT_FOR_OTHER_JOB`, `NOT_FITTED_TO_JOB`,
`INVALID_CREDENTIAL` → ground-truth mapping pinned in `contract.py`
(`DECISION_TO_GT`): PERFECT_FOR_THE_JOB→PERFECT, FIT_FOR_OTHER_JOB→
FIT_FOR_OTHER_JOB, NOT_FITTED_TO_JOB→NOT_FITTED, INVALID_CREDENTIAL→
INVALID_CREDENTIAL.

Error shape: extraction/core failure → HTTP 422 with
`detail` = result dict `{success:false, processing_status:"FAILED", error,
file:{...}, stage_events:[extract failed]}` (`main.py:287-289`, `_safe`
`:192-210`, `pipeline.py:183-194`). Laravel surfaces
`NLP service returned HTTP {status}: {detail}` (`NlpService.php:170-178`).

## POST /verification/supporting-document (multipart)

Service signature `main.py:533-539`: `file` (required), `doc_type`
(required form string: COE / Certificate / Credential), `resume_profile`
(JSON string, default `"{}"`), `reference_data` (optional JSON string →
bundled seed when absent). Note: there is **no** `claim` or `applicant_name`
field — the whole resume profile JSON is sent.

Laravel (`NlpService.php:235-284`, timeout default 60s, deadline-aware
`min(60, remaining-10)` in ScreeningService): always `doc_type` +
`resume_profile` (stored `profile_json` via
`DocumentVerificationService::resumeProfile`, `:268-280`); `reference_data`
only when DB mapping non-empty. `doc_type` values come from stored
`applicant_documents.doc_type`.

Response (always HTTP 200 for readable or unreadable files):
`success`, `document_type`, `verification_status`
(`VERIFIED` / `DISCREPANCY_FOUND` / `UNABLE_TO_VERIFY`), `checks`, `summary`,
`extracted_document_profile`, `text_extraction` {method,pages,extension,
character_count}, `stage_events` [extract, verify]. Extraction failure:
`success:true`, status UNABLE_TO_VERIFY, `checks:{}`, `error` string,
`extracted_document_profile:{}`, stage_events[extract failed] (`:562-575`).
Internal verify exception: `success:false`, UNABLE_TO_VERIFY, plus the same
meta fields (`:586-619`). Laravel reads `verification_status` +
`extracted_document_profile` and persists the full body
(`DocumentVerificationService.php:184-192`).

## POST /screening/reclassify (JSON body, not multipart)

Service `main.py:319-390`: Pydantic `ReclassifyRequest` — `profile` (dict,
required), `validation` (dict, required), `requirements`, `open_jobs`,
`document_verifications`, `screening_settings`, `reference_data` all
optional. Replays classification only (`screening.full_classification`),
no re-extraction. Missing `screening_status` in result → HTTP 422
`detail`=result dict (`:356-357`).

Laravel (`NlpService.php:198-226`, timeout 30s / deadline-aware): sends
`profile` + `validation` from stored screening, `requirements` and
`open_jobs` rebuilt from job posts, `document_verifications` from verified
documents, `screening_settings` (defaults layer as above), `reference_data`
when non-empty (`ScreeningService.php:614-621`, `:931-938`).

Response subset only (`main.py:376-390`): `success:true`, `stage_events`
(synthesized match+score events), `match_score`, `resume_match_score`,
`document_verification`, `score_breakdown`, `screening_status`,
`screening_reasons`, `matched_summary`, `alternative_job`,
`mandatory_requirements_met`, `mandatory_detail`, `missing_requirements`.
Laravel merges stage events into stored validation and updates scores/status
(`ScreeningService.php:953-997`).

## Differences from the older description

1. Health route **exists** (`GET /health`, above) — older notes assumed none.
2. Score JSON fields are all optional server-side (zero-config); Laravel
   structured calls always send `requirements`+`open_jobs`+`screening_settings`
   (defaults layer), and send `reference_data`/`document_verifications` only
   when non-empty. Timeout is 120s deadline-aware, not 30s (30s is only the
   legacy `screenResume` path).
3. Verification form fields are `file` + `doc_type` + `resume_profile`
   (JSON string) + optional `reference_data` — no claim/applicant_name fields.
4. Reclassify is a JSON body with required `profile`+`validation` (not just
   "stored profile and validation" loosely); requirements/settings/reference
   are optional overrides, and the response is a classification subset with
   synthesized stage events, not a full score response.
5. Both score and reclassify now return `stage_events` (and score returns
   rich `validation` sub-objects); verification failures are HTTP 200
   UNABLE_TO_VERIFY bodies, while score failures are HTTP 422 detail dicts.
6. Decision names are exactly the four pinned values; no others are emitted.
