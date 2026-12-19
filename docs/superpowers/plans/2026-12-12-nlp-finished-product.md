# NLP Finished Product Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make NLP screening a zero-config finished product — accurate extraction/scoring measured on dataset_v2, server-side defaults, and truthful stage-event visualisation on all frontend surfaces.

**Architecture:** Python FastAPI/spaCy pipeline stays stateless behind Laravel `NlpService`. Accuracy work is driven by two evaluators over `nlp-service/data/dataset_v2/` (extraction + live scoring). Stage events are produced by the Python endpoints that compute each segment, assembled/merged by Laravel's `ScreeningService` onto the single `ApplicantScreening` row, and replayed by the frontend — the stored payload is the final truth.

**Tech Stack:** Python (FastAPI, spaCy, Tesseract via pytesseract, Pillow + pillow-heif), Laravel 11/12 PHP, React/TypeScript, MySQL test DB (`hrms_test`).

**Spec:** `docs/superpowers/specs/2026-12-12-nlp-finished-product-design.md`

## Global Constraints

- Laravel is system of record; frontend never calls Python directly. Python is called only via `App\Services\NlpService` (`backend-laravel/app/Services/NlpService.php`).
- No LLM layer, no custom-trained model, no new external APIs/keys, no per-call cost in this plan.
- Accuracy gates (dataset_v2, 72 files): per-format token recall ≥ 0.98; phone/email survival ≥ 0.95; digital PDF/DOCX stay at 1.000 (no regression).
- Scoring gate scope: 6 base resumes (primary format) + 4 base supporting documents; format variants are gated by the extraction evaluator.
- Reference vocabulary exists in two copies (NLP bundled JSON + Laravel seeder mirror); edits land in both in the same commit, and evaluation gates both modes (bundled-only and DB-override payload).
- Settings precedence: (1) complete per-position override > (2) general `screening.configuration` row > (3) Laravel `services.nlp` config defaults > (4) Python `app/config.py` defaults (weights 40/30/20/10, passing 75, coverage 0.6).
- Visualisation honesty: frontend animates only returned `stage_events` with their real `duration_ms` values (visual cap on replay speed allowed, displayed values unaltered). No fabricated timers, no unlabeled fake progress.
- Do not touch pre-existing uncommitted work under `nlp-service/training/synthetic/`.
- One run = the saved-screening lifecycle: primary score events (extract/preprocess/entities/match/score), verify events from supporting-document calls, replacement match/score events on reclassify. On recompute Laravel keeps extract/entities events and replaces match/score/verify.
- Canonical stage names: `extract`, `preprocess`, `entities`, `match`, `score`, `verify`.

## Review Focus

- Scanned/rotated or skewed page image → extractor returns text or a typed failure with a `failed` stage event; never empty text reported as success. (Task 1 test)
- HEIC photo with EXIF orientation → decoded upright and OCR-readable. (Task 1 test: `ImageOps.exif_transpose` in the image path)
- Recompute after supporting-document upload → displayed score events equal the stored (replaced) score, not the original run's. (Task 7 test)
- Incomplete per-position config with a general row present → general row wins; never silent null. (Task 5 test)
- Blank/corrupt image file → typed extraction failure surfaces in UI; no score is displayed. (Task 1 test, Task 6 event status)
- Direct Python pipeline call bypassing Laravel → still scores with bundled reference data + Python defaults (layer 4). (Task 3 bundled-mode run)

---

### Task 1: Scanned/image OCR hardening

**Files:**
- Modify: `nlp-service/app/services/text_extraction.py` (image + scanned-PDF OCR path, `extract_image` and PDF-OCR rendering)
- Modify: `nlp-service/app/services/preprocessing.py` (only if the failing pass lives there)
- Test: `nlp-service/tests/test_dataset_extraction_gates.py` (create)

**Interfaces:**
- Consumes: `extract_text(path: Path, filename: str, fast: bool = False) -> Dict` with keys `text`, `method`, `pages` (unchanged contract).
- Produces: same contract, higher scanned/image fidelity. Baseline to beat: scanned-PDF recall 0.967, phone fails 6/6, 1 email fail; blurred JPG recall 0.981, 1 email fail.

- [ ] **Step 1: Write the failing gate tests**

```python
def test_scanned_pdf_phone_survives():
    text = extract_text(SCANNED_ANA, SCANNED_ANA.name)["text"]
    digits = re.sub(r"\D", "", text)
    assert "639175550142" in digits or "9175550142" in digits  # manifest phone +63 917 555 0142
```
Same shape for: scanned-PDF email (Joy Bernardo file), blurred-JPG email (Joy Bernardo `__jpg_blurred`), and EXIF-rotated HEIC (generate rotated variant in-test via Pillow `ImageOps.exif_transpose` inverse: save with `Rotated` EXIF tag, assert name still OCRs). Blank-image case: white 10x10 PNG → `ExtractionError` raised, not empty success.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_dataset_extraction_gates.py -q` (from `nlp-service/`)
Expected: FAIL on scanned phone/email assertions.

- [ ] **Step 3: Harden the OCR path minimally**

In `extract_image` and the scanned-PDF branch of `extract_pdf`: apply `ImageOps.exif_transpose` to every decoded image; raise scanned-page render resolution/upscaling and add contrast normalisation before `_ocr_with_regions` until gates pass. Keep the existing blur-enhancement trigger (`"blurred" in filename`) behavior. Digit-protection rule: normalise OCR confusables only inside detected email/phone spans (e.g. `O`→`0` in digit runs) — never invent digits that are absent.

- [ ] **Step 4: Run gates + full extraction evaluator**

Run: `python -m pytest tests/test_dataset_extraction_gates.py tests/test_heic_support.py -q`
Then: `python fixtures/evaluate_dataset_v2.py` (from `nlp-service/`)
Expected: tests PASS; evaluator per-format recall ≥ 0.98 every format, phone/email ≥ 0.95 overall, PDF/DOCX still 1.000. If scanned-PDF phone target is unreachable offline after preprocessing attempts, stop and escalate with the measured numbers (spec §8) — do not weaken the test.

- [ ] **Step 5: Commit**

```bash
git add nlp-service/app/services/text_extraction.py nlp-service/app/services/preprocessing.py nlp-service/tests/test_dataset_extraction_gates.py
git commit -m "feat(nlp): harden scanned/image OCR against dataset_v2 gates"
```

### Task 2: Reference vocabulary expansion (both copies)

**Files:**
- Modify: `nlp-service/app/data/skills.json`, `nlp-service/app/data/job_roles.json`, `nlp-service/app/data/certifications.json`
- Modify: `backend-laravel/Modules/ApplicantManagement/database/seeders/ScreeningReferenceDataSeeder.php`
- Test: `nlp-service/tests/test_reference_vocabulary.py` (create)

**Interfaces:**
- Consumes: `reference_data.skills_reference()`, `job_roles_reference()`, `certifications_reference()`; manifest fields `skills[]` in `nlp-service/data/dataset_v2/manifest.jsonl`.
- Produces: every manifest skill resolvable by exact/alias lookup in bundled JSON; identical content seeded by the Laravel seeder.

- [ ] **Step 1: Write the failing vocabulary test**

```python
def test_all_manifest_skills_resolve_in_bundled_reference():
    refs = reference_data.effective_references(None)
    skills = {norm(s) for s in refs[0]} | {norm(a) for alts in refs[0].values() for a in alts}  # adjust to actual structure after reading reference_data.py
    for skill in MANIFEST_SKILLS:  # all 22 distinct manifest skills
        assert norm(skill) in skills or any(skill.lower() in a.lower() for a in skills)
```
(11 of 22 manifest skills fail today — confirm by running before editing data.)

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_reference_vocabulary.py -q` (from `nlp-service/`)
Expected: FAIL listing the missing skills.

- [ ] **Step 3: Expand both copies**

Add missing hotel skills/roles/certifications + aliases to the three JSON files in the existing shape, then mirror the identical additions into `ScreeningReferenceDataSeeder.php` (same keys/aliases). No other seeder changes.

- [ ] **Step 4: Run tests**

Run: `python -m pytest tests/test_reference_vocabulary.py -q` and existing `tests/test_regression_fixes.py tests/test_scoring_guards.py`
Expected: PASS, no scoring-guard regressions.

- [ ] **Step 5: Commit**

```bash
git add nlp-service/app/data/skills.json nlp-service/app/data/job_roles.json nlp-service/app/data/certifications.json backend-laravel/Modules/ApplicantManagement/database/seeders/ScreeningReferenceDataSeeder.php nlp-service/tests/test_reference_vocabulary.py
git commit -m "feat(nlp): expand hotel reference vocabulary in bundled seed and Laravel mirror"
```

### Task 3: Live scoring/verification evaluator harness

**Files:**
- Create: `nlp-service/fixtures/evaluate_screening_v2.py`
- Test: harness self-check via `--limit 1` smoke run (no separate test file; gate assertions live in the harness exit behavior below)

**Interfaces:**
- Consumes: dataset manifest (`intended_job`, `expected_match`, `matches_resume`, `expected_verdict`); FastAPI app via `fastapi.testclient.TestClient` on `app.main:app` (same `/screening/score` and `/verification/supporting-document` contracts Laravel uses); optional `reference_data` form field for DB-override mode.
- Produces: per-resume report (intended job rank, score, status band) + per-document verdict comparison; exit code 0 only when all gates pass. `JOB_REQUIREMENTS` fixture dict in the harness: requirements for the 6 intended jobs (Front Desk Receptionist, Cook, Housekeeping Attendant, Bellman, Food and Beverage Supervisor, + Front Desk for Joy) authored from HR domain knowledge, never copied from applicant skills; open-jobs pool = those jobs.

- [ ] **Step 1: Write the harness with gate assertions**

Harness CLI: `python fixtures/evaluate_screening_v2.py [--mode bundled|db|both] [--limit N] [--full-sweep]`. Default gate scope: 6 base resumes (primary files) + 4 base supporting documents. Gates: intended job rank == 1 for `expected_match == "strong"`; weak resumes score below every strong resume's intended-job score; verification verdict == `expected_verdict` for all 4 base docs (Ricardo COE = mismatch). `--full-sweep` runs all 48 resume files (report-only, never the gate).

- [ ] **Step 2: Run baseline in bundled mode**

Run: `python fixtures/evaluate_screening_v2.py --mode bundled` (from `nlp-service/`; models load via the app's normal startup/TestClient lifespan; if the spaCy model is missing, report that blocker instead of guessing)
Expected: report printed; exit non-zero on any gate miss. Save the baseline output in the commit message body — Task 4 fixes exactly these misses.

- [ ] **Step 3: Run baseline in DB-override mode**

Run: `python fixtures/evaluate_screening_v2.py --mode db`
Expected: same report shape using a DB-shaped `reference_data` payload built from the Laravel seeder content (Task 2 mirror). Differences vs bundled mode are findings, not noise to ignore.

- [ ] **Step 4: Commit**

```bash
git add nlp-service/fixtures/evaluate_screening_v2.py
git commit -m "feat(nlp): add evaluate_screening_v2 live scoring/verification harness"
```

### Task 4: Scoring/verification fixes from evaluator findings

**Files:**
- Modify: `nlp-service/app/services/matching.py`, `screening.py`, `verification_scoring.py`, `document_verification.py` (only the files the Task 3 baseline indicts)
- Test: `nlp-service/tests/test_screening_dataset_gates.py` (create, mirrors harness gates at function level where feasible)

**Interfaces:**
- Consumes: Task 3 baseline report (specific failing resumes/verdicts).
- Produces: harness exit 0 in both modes.

- [ ] **Step 1: Convert each baseline miss into a failing test**

One test per missed gate (rank, band, verdict), named after the dataset file, e.g. `test_ricardo_coe_verdict_is_mismatch`, `test_strong_resumes_rank_intended_job_first`. Use the smallest surface that reproduces (direct `screening.full_classification` / verification function call with evaluator-fixture requirements, not HTTP).

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_screening_dataset_gates.py -q`
Expected: FAIL on the converted misses only.

- [ ] **Step 3: Fix root causes**

Minimal changes in the indicted service file(s): requirement parsing, skill alias matching, experience/education extraction, or verification field comparison — whichever the failing test proves. No threshold tuning without a failing test naming the exact value.

- [ ] **Step 4: Run all gates**

Run: `python -m pytest tests/test_screening_dataset_gates.py -q` then `python fixtures/evaluate_screening_v2.py --mode both`
Expected: PASS / exit 0 in both modes. Also re-run `python fixtures/evaluate_dataset_v2.py --limit 10` to confirm no extraction regression.

- [ ] **Step 5: Commit**

```bash
git add nlp-service/app/services/ nlp-service/tests/test_screening_dataset_gates.py
git commit -m "fix(nlp): scoring/verification fixes driven by evaluate_screening_v2 gates"
```

### Task 5: Zero-config defaults + settings precedence

**Files:**
- Modify: `backend-laravel/config/services.php` (add `nlp` defaults: weights skills 40 / experience 30 / education 20 / certifications 10, `passing_score` 75, `required_skills_coverage_min` 0.6)
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Services/ScreeningService.php` (`screeningSettings():236-312`: fall through on incomplete per-position config; return config defaults as layer 3 instead of null)
- Modify: the seeder that writes `screening.configuration` (locate via grep; add idempotent defaults-if-absent write)
- Modify: Screening Setup frontend component (locate via grep for "Screening Setup" in `frontend/src`): status/health first, weights/thresholds under collapsed "Advanced"
- Test: `backend-laravel/tests/Feature/ScreeningZeroConfigTest.php` (create, seeded DB pattern from `tests/Concerns/RefreshesSeededDatabase.php`)

**Interfaces:**
- Consumes: existing `screeningSettings(?int $positionId): ?array` callers (unchanged signature); Python layer-4 defaults remain as documented fallback inside the NLP service.
- Produces: `screeningSettings()` never returns null for missing configuration — returns config defaults; incomplete per-position → general row → config defaults, in that order.

- [ ] **Step 1: Write failing precedence tests**

```php
public function test_incomplete_per_position_falls_through_to_general(): void
{
    // general row with complete criteria; per-position override missing 'Certifications'
    $this->assertSame(75.0, ScreeningService::screeningSettings($positionId)['passing_score']);
}
public function test_no_stored_settings_returns_config_defaults(): void
{
    $this->assertSame(['skills' => 40.0, 'experience' => 30.0, 'education' => 20.0, 'certifications' => 10.0], ScreeningService::screeningSettings()['weights']);
}
```
Plus: seeder idempotency (run twice → one general row), complete per-position still wins over general.

- [ ] **Step 2: Run tests to verify they fail**

Run: `php vendor/bin/phpunit --filter ScreeningZeroConfigTest` (from `backend-laravel/`)
Expected: FAIL (incomplete per-position currently nulls; missing config returns null).

- [ ] **Step 3: Implement fall-through + config layer**

Fix `screeningSettings()`: try per-position (complete only) → general row (complete only) → `config('services.nlp.screening_defaults')`. Add the config block mirroring Python defaults exactly. Seeder: write general defaults only when the key is absent.

- [ ] **Step 4: Frontend collapse + run tests**

Move weights/thresholds into collapsed "Advanced" section in Screening Setup; status shows via existing `/screening/status` (seeded defaults display as system defaults). Run PHP tests (PASS) and frontend build (Task 10 command).

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/config/services.php backend-laravel/Modules/ApplicantManagement/app/Services/ScreeningService.php frontend/src
git commit -m "feat(screening): zero-config defaults with explicit settings precedence"
```

### Task 6: Python stage-event instrumentation

**Files:**
- Modify: `nlp-service/app/services/pipeline.py` (`analyze_resume_text`, `screen_resume_file` or equivalent entry)
- Modify: `nlp-service/app/main.py` (`/screening/score` at :239, `/screening/reclassify` at :324, `/verification/supporting-document` at :510)
- Test: `nlp-service/tests/test_stage_events.py` (create)

**Interfaces:**
- Produces: every screening response carries `stage_events: [{stage, status, duration_ms, detail}]`, stages in canonical order subset: score endpoint → `extract, preprocess, entities, match, score`; reclassify → `match, score`; verification → `extract, verify`. `duration_ms` int ≥ 0 measured with `time.perf_counter` around the real computation. Score event detail includes the same factor scores present in the result payload (single source — copy references, never recompute).

- [ ] **Step 1: Write failing tests**

```python
def test_analyze_resume_text_emits_ordered_stage_events():
    result = pipeline.analyze_resume_text(SAMPLE_TEXT, REQUIREMENTS, OPEN_JOBS)
    stages = [e["stage"] for e in result["stage_events"]]
    assert stages == ["extract", "preprocess", "entities", "match", "score"][:len(stages)]  # ordered prefix, all present for text input
    assert all(isinstance(e["duration_ms"], int) and e["duration_ms"] >= 0 for e in result["stage_events"])
    score_event = next(e for e in result["stage_events"] if e["stage"] == "score")
    assert score_event["detail"]["score"] == result["classification"]["score"]  # adapt to actual result key after reading pipeline output
```
Plus: reclassify response contains only `match`/`score` events; verification response contains `extract`/`verify`; extraction failure yields a `failed` extract event and the existing typed error shape.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_stage_events.py -q`
Expected: FAIL with KeyError `stage_events`.

- [ ] **Step 3: Instrument the three endpoints**

Time each segment where it already runs (pipeline already captures `started = time.perf_counter()`), append events, attach `stage_events` to the response dict. On `ExtractionError`, emit the failed extract event before re-raising/returning the existing error shape. No behavior change to scores/profiles.

- [ ] **Step 4: Run tests + existing suites**

Run: `python -m pytest tests/test_stage_events.py tests/test_heic_support.py tests/test_dataset_extraction_gates.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add nlp-service/app/services/pipeline.py nlp-service/app/main.py nlp-service/tests/test_stage_events.py
git commit -m "feat(nlp): emit stage_events from score, reclassify, and verification endpoints"
```

### Task 7: Laravel stage-event assembly, persistence, resource

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Services/ScreeningService.php` (`screenAndPersist`, `verifyPendingDocuments`, `recomputeWithDocuments` — merge policy: keep `extract`/`preprocess`/`entities`, replace `match`/`score`, append/replace `verify`, stamp `recompute_count`)
- Modify: applicant resource exposing `latest_screening` (locate `ApplicantResource.php` `latest_screening` block) to include `stage_events`
- Test: `backend-laravel/tests/Feature/NlpStageEventsTest.php` (create, seeded; Http::fake the three NLP endpoints with canned `stage_events` payloads)

**Interfaces:**
- Consumes: Task 6 response shape. Wizard preview (`/applicants/screen-resume`) passes `stage_events` through unchanged (data is returned as-is by `NlpService`).
- Produces: stored screening payload contains merged `stage_events`; `latest_screening.stage_events` available to frontend type `ApiLatestScreening` (Task 8 adds the TS field).

- [ ] **Step 1: Write failing tests**

```php
public function test_recompute_replaces_score_events_and_keeps_extract(): void
{
    // fake score (events A) -> persist; fake verify + reclassify (events B) -> recomputeWithDocuments
    $events = $screening->fresh()->profile_json['stage_events'] ?? /* actual storage key */;
    $this->assertSame('B-score', /* score event detail marker */);
    $this->assertContains('extract', array_column($events, 'stage')); // original kept
}
```
Plus: initial persist stores score-endpoint events verbatim; resource exposes `stage_events`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `php vendor/bin/phpunit --filter NlpStageEventsTest`
Expected: FAIL — no `stage_events` stored/exposed.

- [ ] **Step 3: Implement merge + persistence**

In `ScreeningService`: after each NLP call, merge per merge policy into the screening payload (`recompute_count` incremented on reclassify); expose in resource. Storage: embed in existing screening JSON payload (no migration) unless a storage test proves it does not fit — then stop and amend this plan before adding a column.

- [ ] **Step 4: Run tests**

Run: `php vendor/bin/phpunit --filter NlpStageEventsTest tests/Unit/Services/NlpServiceTest.php`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/ backend-laravel/tests/Feature/NlpStageEventsTest.php
git commit -m "feat(screening): assemble and persist stage_events across score/verify/reclassify"
```

### Task 8: Frontend visualisation on all surfaces

**Files:**
- Create: `frontend/src/components/ScreeningStageStepper.tsx` (props: `events: StageEvent[]`, `autoplay: boolean`; replays with real `duration_ms`, visual cap 1200ms per stage, values rendered unaltered; after replay shows static stages)
- Modify: `frontend/src/lib/nlp-flow.ts` + `frontend/src/routes/test-nlp-flow.tsx` (remove direct-Python calls and fabricated timers; call Laravel screen-preview endpoint via `frontend/src/lib/api.ts`, render `stage_events`)
- Modify: wizard preview in `frontend/src/components/modules/RecruitmentManagement.tsx` (screen-resume flow: render stepper from preview response)
- Modify: saved applicant detail view (locate via `latest_screening` usage): replay once on open, then static
- Modify: `frontend/src/lib/api.ts` types (`StageEvent` interface; add to preview + latest-screening types)

**Interfaces:**
- Consumes: Task 7 payloads (`stage_events` on preview response and `latest_screening`).
- Produces: three surfaces rendering the same `ScreeningStageStepper` from real events; no `setTimeout`-fabricated stages remain in `nlp-flow.ts`.

- [ ] **Step 1: Add types + stepper component**

`StageEvent { stage: string; status: string; duration_ms: number; detail: Record<string, unknown> }`. Stepper renders stage name, real duration, and detail summary (method/pages/counts/score factors when present); `failed` status renders as error state.

- [ ] **Step 2: Wire wizard preview + saved applicant**

Preview: autoplay from response. Saved detail: autoplay once on mount, static afterwards (no replay button required; keep component prop if trivial).

- [ ] **Step 3: Rework test-nlp-flow**

Replace direct Python fetches + invented timers with the Laravel preview call; keep the page as a dev harness for the stepper. Grep-confirm zero Python URLs/timer fabrications remain in `nlp-flow.ts`.

- [ ] **Step 4: Verify build**

Run: `npm run build` (from `frontend/`; if the script differs, use the one in `frontend/package.json` and note it in the commit)
Expected: PASS, no TS errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src
git commit -m "feat(screening): truthful stage-event visualisation on wizard, applicant detail, and test page"
```

### Task 9: HEIC upload acceptance end-to-end

**Files:**
- Modify: Laravel resume/supporting-document upload validation (locate rules via grep `mimes`/`mimetypes` under `backend-laravel/Modules/ApplicantManagement` and `backend-laravel/app`)
- Modify: frontend file-input `accept` attributes for resume/document uploads (grep `accept=` in `frontend/src/components/modules/RecruitmentManagement.tsx` and wizard upload components)
- Test: `backend-laravel/tests/Feature/HeicUploadAcceptanceTest.php` (create)

**Interfaces:**
- Consumes: extractor HEIC support (already shipped). Produces: `.heic/.heif` accepted at every upload entry that accepts jpg/png resumes today.

- [ ] **Step 1: Write failing acceptance test**

```php
public function test_heic_resume_upload_is_accepted_by_validation(): void
{
    $file = UploadedFile::fake()->createWithContent('resume.heic', 'fake-heic-bytes');
    // POST to the same screen-preview/applicant endpoint the wizard uses, Http::fake NLP success
    ->assertOk(); // currently 422 on extension/mime rules
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `php vendor/bin/phpunit --filter HeicUploadAcceptanceTest`
Expected: FAIL (422) if a whitelist blocks HEIC; if it already passes, record that and skip to Step 4 for the frontend half only.

- [ ] **Step 3: Widen whitelists**

Add `heic,heif` to Laravel rules (`mimes` lists / extension checks) and frontend `accept` attributes wherever `jpg/png` resume uploads are accepted. Do not widen unrelated upload types.

- [ ] **Step 4: Run tests + build**

Run: `php vendor/bin/phpunit --filter HeicUploadAcceptanceTest` and frontend build from Task 8.
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel frontend/src
git commit -m "feat(uploads): accept HEIC/HEIF resumes end-to-end"
```

### Task 10: Final verification gates + baseline publication

**Files:**
- Modify: `nlp-service/data/dataset_v2/README.md` (replace baseline table with post-hardening numbers)

**Interfaces:**
- Consumes: Tasks 1–9 outputs. Produces: recorded final numbers; no code changes unless a gate fails (then return to the owning task).

- [ ] **Step 1: Run every gate**

```bash
python nlp-service/fixtures/evaluate_dataset_v2.py
python nlp-service/fixtures/evaluate_screening_v2.py --mode both
python -m pytest nlp-service/tests/test_heic_support.py nlp-service/tests/test_dataset_extraction_gates.py nlp-service/tests/test_stage_events.py nlp-service/tests/test_screening_dataset_gates.py nlp-service/tests/test_reference_vocabulary.py -q
php backend-laravel/vendor/bin/phpunit --testsuite=Unit
php backend-laravel/vendor/bin/phpunit --filter "ScreeningZeroConfigTest|NlpStageEventsTest|HeicUploadAcceptanceTest"
npm run build   # frontend/
```
Expected: all PASS; evaluator exits 0 both modes; per-format recall ≥ 0.98, phone/email ≥ 0.95.

- [ ] **Step 2: Publish final baseline**

Update the README baseline table with measured per-format recall + name/email/phone survival + screening gate results. State HEIC end-to-end status from Task 9 tests.

- [ ] **Step 3: Commit**

```bash
git add nlp-service/data/dataset_v2/README.md
git commit -m "docs(nlp): publish post-hardening dataset_v2 baseline"
```
