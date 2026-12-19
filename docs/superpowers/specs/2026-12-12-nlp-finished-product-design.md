# NLP Finished Product — Accuracy, Zero-Config, Stage Visualisation Design

**Date:** 2026-12-12
**Status:** Approved direction (2026-12-12) — dataset_v2 built and baselined; builder-check resolutions incorporated (run = saved-screening lifecycle; evaluator fixture owns job requirements; vocabulary edited in both bundled JSON and Laravel seeder mirror, both modes gated; settings precedence per-position-complete > general > Laravel config > Python defaults; scoring gate = 6 base resumes + 4 base supporting docs; visualisation on all three surfaces incl. test-page rework); implementation via writing-plans next
**System:** Oxford Suites Makati HRMS (Laravel API + React frontend + FastAPI/spaCy NLP service)

## 1. Intent and why

The NLP screening must become a finished product, not a tunable subsystem:

- Extract resume/supporting-document data accurately from PDF, DOCX, PNG, JPG, HEIC, including scanned (image-only) PDFs.
- Score applicants accurately against a job's requirements.
- Recognise entities (name, email, phone, skills, employers, education, certifications) reliably across formats.
- Require zero NLP configuration from the superadmin or HR user: ready to use on first login.
- Show the real screening process per run, visualised interactively, where what the user sees is exactly what the backend computed (same run, same numbers).

The dataset-first step is done: `nlp-service/data/dataset_v2/` (72 labeled files with `.gt.txt` ground truth + `manifest.jsonl`), service testers for every `app/Services` class (`backend-laravel/tests/Unit/Services/`, full Unit suite 102 tests green), and HEIC extraction support (`pillow-heif`, `.heic/.heif` in `text_extraction`).

## 2. Baseline evidence (dataset_v2, production extractor, 72 files)

| Format | Files | Token recall | Known failures |
|---|---|---|---|
| PDF digital | 10 | 1.000 | — |
| DOCX (incl. two-column table) | 10 | 1.000 | — |
| PNG | 10 | 0.986 | — |
| JPG | 10 | 0.986 | — |
| HEIC | 10 | 0.986 | — |
| JPG blurred | 6 | 0.981 | 1 email misread |
| PDF scanned (image-only) | 6 | 0.967 | phone digits fail 6/6; 1 email misread |

Overall: recall 0.989, name 1.000, email 0.958, phone 0.854. Digital formats are solved; image/scanned OCR fidelity — especially phone digits — is the gap. (Evaluator: `nlp-service/fixtures/evaluate_dataset_v2.py`.)

## 3. Goals

1. Extraction: per-format token recall ≥ 0.98 and phone/email survival ≥ 0.95 on dataset_v2, with no regression on digital PDF/DOCX (must stay 1.000).
2. Entity/scoring accuracy measured end-to-end: live screening ranks the `intended_job` first for `expected_match: strong` resumes, bands weak/mismatch resumes below strong ones, and verification verdicts match `expected_verdict` for the 4 base supporting documents (format variants are gated by the Phase 1 extraction evaluator).
3. Zero-config: a fresh install screens correctly with no superadmin/HR action on NLP settings. Sensible server-side defaults (weights, passing score, required-skill coverage, reference vocabulary) ship in code/seed; the Screening Setup UI shows status first and keeps tuning collapsed under "Advanced".
4. Truthful visualisation: every screening run returns ordered stage events (extract, OCR/preprocess, NER/entities, match, score, verify) with real method, timings, and score breakdown; the frontend animates only those events, and the final result screen renders the stored screening payload for that run id — no fabricated progress, no second computation behind the animation.
5. HEIC works end-to-end including upload acceptance (Laravel validation + frontend accept list), not only in the extractor.

## 4. Non-goals

- No LLM extraction layer in this phase (revisit later; see Approach B).
- No custom-trained spaCy NER model in this phase (dataset_v2 is far too small; see Approach C).
- No redesign of HR modules outside the screening result/process view.
- No new external APIs, keys, or per-call cost. The finished product runs offline on the existing stack.
- No changes to pre-existing uncommitted work under `nlp-service/training/synthetic/`.

## 5. Constraints (verified in codebase)

- Laravel is system of record; Python NLP stays stateless and is called only via `App\Services\NlpService`. Frontend never calls Python directly.
- `NlpService::screenResumeStructured()` already accepts optional `reference_data` and `screening_settings`; when absent, the NLP service falls back to its bundled seed JSON. Zero-config must make this implicit path the default path, not a new mechanism.
- Screening is currently a synchronous request/response. Stage visualisation must therefore replay real returned stage events (with real durations) unless/until a streaming endpoint is separately approved — never fake live progress.
- Extractor entry point is `app/services/text_extraction.py` (`extract_text`); OCR via Tesseract (`pytesseract`, `_ocr_with_regions`, blur-enhancement path already exists for blurred images).
- HEIC read support was just added (`pillow-heif` opener in `extract_image`, `.heic/.heif` in `IMAGE_EXTENSIONS`/`is_supported`, `requirements.txt`). Upload-side whitelists (Laravel rules, frontend `accept`) are unverified and in scope to fix.
- Accuracy claims must come from dataset_v2 measurement, not anecdotes. Every hardening change re-runs `evaluate_dataset_v2.py`.

## 6. Approaches considered

| Approach | Tradeoff | Verdict |
|---|---|---|
| **A. Harden current spaCy pipeline, measured on dataset_v2** | OCR preprocessing upgrades, reference-vocabulary expansion, scoring fixes; offline, deterministic, fits existing architecture. Ceiling set by spaCy NER on very messy layouts. | **Chosen** |
| **B. Add LLM extraction layer (Gemini/Groq structured JSON, spaCy fallback)** | Usually stronger on messy scanned resumes, but needs API keys, per-call cost/latency, nondeterministic results (conflicts with "seen process = actual result" unless temperature/seed pinned and cached per run). | Rejected for now; possible later enhancement behind the same `NlpService` contract |
| **C. Train custom spaCy NER on labeled resumes** | Best long-term domain fit (hotel skills/certs/employers), but needs hundreds of labeled docs + retraining maintenance. dataset_v2 (72 files / 10 texts) is a seed, not a training set. | Deferred; dataset_v2 is the first corpus step toward it |

**Decision (user-confirmed 2026-12-12):** dataset first (done), then Approach A in the phases below.

## 7. Phase design

### Phase 1 — Extraction hardening (scanned/image formats)

- Profile which OCR pass handles each dataset failure (scanned PDF render resolution, preprocessing chain in `preprocessing.py`/`_ocr_with_regions`): upscale/contrast/binarisation for page images, digit-protecting post-checks for phone/email patterns (normalisation only — never invent digits).
- Success gate: `evaluate_dataset_v2.py` per-format targets in §3, digital PDF/DOCX unchanged at 1.000.
- Regression guard: `nlp-service/tests/test_heic_support.py` pattern extended with one scanned-PDF phone test; PHP `NlpServiceTest` contract tests unchanged in shape.

### Phase 2 — Vocabulary + scoring accuracy (live evaluation)

- Reference vocabulary has two copies that must stay in lockstep: the NLP bundled seed JSON (zero-config/direct-pipeline path) and the Laravel `ScreeningReferenceDataSeeder` mirror (seeded production path; Python `merge_reference()` replaces bundled per type when Laravel sends DB data). Expansion edits **both** in the same change, and the evaluator gates **both** modes (bundled-only payload and DB-override payload). 11 of 22 manifest skills are currently absent from bundled exact/alias lookup — that gap is the expansion list's starting point.
- Add `fixtures/evaluate_screening_v2.py`: runs dataset resumes through the live screening pipeline (`/screening/score` contract via the same service functions the API uses) and supporting documents through verification against their `matches_resume` profile.
- Evaluator requirements are authored once in the evaluator fixture (per intended job: required skills/education/experience/certifications, plus the 6-job open pool), from HR domain knowledge — never derived from the applicant's own manifest skills (circular). Seeded requirement templates exist only for Front Desk/Housekeeping/Line Cook; Bellman and Food & Beverage Supervisor requirements come from this fixture, so the gate is comparable across all 6 resumes.
- Gate scope (builder call): the 6 base resume texts in their primary format + the 4 base supporting documents. Format variants are covered by the Phase 1 extraction evaluator; re-running scoring over all 48 resume files is an optional full-sweep mode, not the gate.
- Success gate: strong resumes rank intended job first; weak/mismatch score below strong band; verification verdicts agree with `expected_verdict` on all 4 base supporting docs (3 match, 1 mismatch: Ricardo Santos COE says Bell Captain 2018–2019 vs resume Bellman 2023–Present). Tolerances finalized in the plan from Phase 1 output — no hand-waved thresholds.
- Fix scoring/matching root causes in `matching.py`/`screening.py`/`verification_scoring.py` only where the evaluation shows errors; no speculative rewrites.

### Phase 3 — Zero-config superadmin experience

- Settings precedence (builder call, current layers made explicit): (1) complete per-position override (`screening.position_configurations`), (2) general `screening.configuration` row, (3) Laravel `services.nlp` config defaults (new), (4) Python `app/config.py` defaults (weights 40/30/20/10, passing 75, coverage 0.6 — last resort for direct pipeline calls that bypass Laravel).
- Bug fix in scope: an incomplete per-position config currently makes `screeningSettings()` return null, silently skipping the general row. Incomplete per-position configs fall through to the next layer instead.
- Seeder writes the general defaults row only when absent (idempotent; existing installs that never re-seed still get layer-3 config defaults). Fresh-install `/screening/status` reports the seeded defaults clearly as system defaults, not as a user-saved edit.
- Screening Setup UI: status/health and "ready to screen" state first; weights/thresholds under collapsed "Advanced" (existing settings still honoured when changed).
- Verify fresh-install path: `screenResumeStructured` with no DB reference data and no stored settings still returns scored results using bundled seed + config defaults.

### Phase 4 — Truthful stage visualisation

- **Run definition (builder call):** one "run" is the saved screening lifecycle in `ScreeningService`, not a single Python call. The primary `/screening/score` call emits extract/preprocess/entities/match/score events; each supporting-document verification emits verify events; `/screening/reclassify` emits replacement match/score events. Laravel assembles/merges them onto the one `ApplicantScreening` row: on recompute, original extract/entities events are kept and match/score/verify events are replaced (with the recompute count recorded), so displayed stages always describe the numbers currently stored. All three endpoints therefore need instrumentation, and Laravel owns assembly/persistence.
- Each event: ordered stage, `status`, `duration_ms`, honest detail (`method`, `pages`, entity counts, per-factor scores). Every number comes from the computation that produced the result.
- Laravel persists events with the screening result keyed by the same screening id the UI displays (builder call: embed in existing screening JSON vs dedicated JSON column — prefer no schema change if existing JSON payload fits).
- **Surfaces (user-confirmed 2026-12-12 — all three):** (1) Add Applicant wizard preview animates from the live response events (unpersisted, no screening id needed); (2) saved applicant detail replays stored events once on open, then shows stages statically; (3) `test-nlp-flow` page is reworked to call Laravel (never Python directly) and render real events — its current fabricated timers and direct Python calls are removed. No timers invented to simulate work that did not happen; animation replays actual event durations (visual cap allowed, values shown unaltered).
- HEIC end-to-end: add `.heic/.heif` to Laravel upload validation and frontend file accept lists; add a PHP contract test asserting acceptance.

### Phase 5 — Verification

- Re-run all gates: `evaluate_dataset_v2.py` (72 files), `evaluate_screening_v2.py`, `pytest nlp-service/tests` (at least HEIC + touched areas), Laravel Unit suite (incl. `tests/Unit/Services`), and a manual fresh-config screening smoke test.
- Publish final per-format/per-check numbers in the dataset README baseline table (replace §2 numbers with post-hardening results).

## 8. Risks and mitigations

- **OCR ceiling on scanned PDFs:** preprocessing may not reach phone-recall target for low-resolution scans. Mitigation: measure at Phase 1 exit; if target unreachable offline, escalate with numbers (Approach B cost/accuracy estimate) instead of guessing.
- **Evaluator overfitting:** dataset_v2 texts are clean synthetic layouts. Mitigation: keep claims scoped to dataset_v2; messy-template expansion is a follow-up dataset phase, already identified.
- **Sync-request visualisation honesty:** replay animation must be labelled as the completed run's actual stages. Mitigation: durations/details rendered from `stage_events`; UI copy shows real method/timings.
- **Dirty working tree:** unrelated uncommitted synthetic-training changes exist. Mitigation: touch only files named in the plan; verify with `git status` before/after each phase.

## 9. Out of scope follow-ups (recorded, not planned now)

- LLM extraction layer (Approach B) and/or custom spaCy training corpus growth (Approach C).
- SSE/streaming progress endpoint (only if replay visualisation proves insufficient).
- Larger messy-template dataset (icons/photos/handwriting-style resumes).
