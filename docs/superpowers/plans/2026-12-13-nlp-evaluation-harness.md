# NLP Evaluation Harness (SOPs 1 to 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run every synthetic applicant (resume file and supporting documents) through the NLP service the way the Laravel backend does, as real multipart file uploads, compare the service's answers with the answer keys from plans 1 to 4, and produce the numbers each SOP asks for, with confidence intervals and an honest report.

**Architecture:** A contract module copies exactly what Laravel sends to the FastAPI service and how it reads the answers. A loader pairs each applicant's files with their answer key. A client uploads the files over HTTP. An orchestrator runs the real flow (score the resume, verify each document, reclassify) and saves every raw response. Pure metric functions and per-SOP evaluators turn the responses into numbers, and a report generator writes them up. Laravel and MySQL are not involved.

**Tech Stack:** Python 3.10+, the HTTP library the repo already uses (plus `fastapi.testclient` for tests), NumPy, pytest. No scikit-learn; metrics are small, hand-tested functions.

**Spec:** the five SOPs in the project files (`STATEMENT_OF_THE_PROBLEM_AND_OBJECTIVES.txt`) and `docs/superpowers/specs/2026-12-01-synthetic-resume-data-design.md` (sections 8 and 10). Plan 5 of 5. Requires plans 1 to 4, and the output of `derive_skill_labels` (`data/synthetic/skill_labels.jsonl`).

## Global Constraints

- Code lives in `nlp-service/training/synthetic/evaluation/` (new package) with the CLI `nlp-service/training/synthetic/evaluate.py`. Tests live in `nlp-service/tests/synthetic/` named `test_eval_*.py`. Run commands from `nlp-service/`.
- **Real uploads, no Laravel.** The harness sends the actual resume and document files as multipart uploads to the FastAPI service, with the same fields, JSON shapes, and timeouts that Laravel uses in a default install. It never passes a file path, extracted text, or answer-key value to the service.
- **The harness never reads the answer key inside the part that talks to the service.** The client and orchestrator receive only files and the job payloads. Answer keys are read only by the evaluators.
- **Do not tune on the test split.** The CLI refuses `--split test` without `--allow-test`, prints a warning, and appends every test run to `data/synthetic/eval_runs/test_split_runs.log`. Debugging uses train and dev only. Report the test split separately and always say how many applicants it has.
- Every run records the service's git commit, the dictionary fingerprint from `skill_labels.jsonl`, the splits run, and the time. Results from different commits are never mixed in one report.
- This plan never writes to `profiles.jsonl`, `ground_truth.jsonl`, `results.jsonl`, `render_manifest.jsonl`, `document_plan.jsonl`, `document_coverage.jsonl`, `doc_wording.jsonl`, `doc_manifest.jsonl`, `skill_labels.jsonl`, or any rendered file. New outputs go only in `data/synthetic/eval_runs/<run_id>/`.
- Statistics: report accuracy, precision, recall, and F1 with 95% bootstrap confidence intervals (1,000 resamples over applicants, fixed seed). The test split has about 60 applicants, so intervals are wide and must be shown. Never report only a point estimate.
- Disk and time: about 870 service calls. Runs append to `responses.jsonl` after each applicant and resume where they stopped.
- Coding-tool rules: do not run `git checkout`, `git reset`, `git stash`, `git clean`, or `git restore`. **Do not commit.** Never print or open `.env`. Use `pip install` without `-U`. Automated tests make no network calls beyond loopback; the in-process `TestClient` is used for service fidelity.

## Review Focus

1. **The answer key must stay out of the request.** Tested in Tasks 3 and 4.
2. **Pre-document and post-document results are separate.** The score call gives a decision from the resume alone, and the reclassify call after document verification gives a second one. They are compared against different answer-key columns. Tested in Task 7.
3. **Honest document labels.** Plan 4 marks some expected verdicts as `ocr_dependent`, `scorer_unchecked_field`, or `name_gate_conflict`. Those are reported in their own rows and never counted as service errors. Tested in Task 7.
4. **No double counting between SOP 1 and SOP 2.** A resume with a deliberately malformed email should be flagged. Flagging it is correct, not a parse failure. The SOP 1 definitions are fixed in Task 6.
5. **The dictionary version is part of the answer key.** SOP 2's "unrecognized" labels use `skill_labels.jsonl`, not the older flags in `ground_truth.jsonl`. Tested in Task 6.
6. **The custom NER model is evaluated on its own.** The report must say plainly which labels the model actually produces. Tested in Task 8.
7. **One bad file never stops the run.** A timeout or an HTTP error is recorded and counted as a failure of that case. Tested in Tasks 3 and 4.

---

### Task 1: Service contract

**Files:**
- Create: `docs/synthetic-evaluation-contract.md`, `training/synthetic/evaluation/__init__.py` (empty), `evaluation/contract.py`
- Create: `tests/fixtures/eval/` (golden request and response files)
- Test: `tests/synthetic/test_eval_contract.py`

This task is read-only discovery plus a typed wrapper. The service has changed since the last review (stage events, zero-config settings, HEIC), so read the **current** code, not the older notes.

**Interfaces:**
- Read first: `nlp-service/app/main.py` (the routes for scoring, supporting-document verification, reclassification, and health), the pipeline and validation code it calls, and Laravel's `NlpService.php`, `ScreeningService.php`, and `DocumentVerificationService.php`.
- Write `docs/synthetic-evaluation-contract.md` listing, with file and line numbers: for each of the health route, `POST /screening/score`, `POST /verification/supporting-document`, `POST /screening/reclassify`: the multipart field names and types, which JSON fields are required and which are optional under the zero-config defaults, exactly what Laravel sends in a default install (`requirements`, `open_jobs`, `reference_data`, `screening_settings`, `document_verifications`), how Laravel builds `requirements` from a job post, the timeouts, and every response field Laravel reads, including error shapes.
- Produce:
```python
DECISION_TO_GT = {"PERFECT_FOR_THE_JOB": "PERFECT", "FIT_FOR_OTHER_JOB": "FIT_FOR_OTHER_JOB",
                  "NOT_FITTED_TO_JOB": "NOT_FITTED", "INVALID_CREDENTIAL": "INVALID_CREDENTIAL"}   # pinned; SOP 3 requires this mapping documented
@dataclass(frozen=True) class ScoreResult: success: bool; processing_status: str | None; decision: str | None
    match_score: float | None; resume_match_score: float | None; entities: tuple[tuple[str, str], ...]   # (label, value)
    profile: dict; validation: dict; warnings: tuple[str, ...]; stage_events: tuple; error: str | None
@dataclass(frozen=True) class VerifyResult: verdict: str | None; details: dict; error: str | None
build_score_request(file_path: Path, requirements: dict, open_jobs: list, reference_data: dict, settings: dict | None, document_verifications: list | None) -> tuple[dict, dict]   # (form data, files)
build_verify_request(file_path: Path, document_type: str, claim: dict, applicant_name: str) -> tuple[dict, dict]
build_reclassify_request(profile: dict, validation: dict, requirements: dict, open_jobs: list, document_verifications: list, settings: dict | None) -> dict
parse_score_response(status_code: int, body: dict | None) -> ScoreResult
parse_verify_response(status_code: int, body: dict | None) -> VerifyResult
```
Adjust the argument lists to what the service really takes; the names above are the intent, and the contract document is the authority.

- [ ] **Step 1: Read and write the contract document.** Show the report before coding.
- [ ] **Step 2: Capture golden fixtures.** Start the real app in-process with `fastapi.testclient.TestClient(app)` and call the three endpoints once each using one native-PDF resume and one native-PDF document from `data/synthetic/files` and `doc_files`. Save the request fields (without the files) and the real responses under `tests/fixtures/eval/`. No network and no server process.
- [ ] **Step 3: Write the failing tests**
  - `test_build_score_request_has_the_exact_field_names_from_the_contract`.
  - `test_parse_score_response_reads_the_golden_fixture` (every `ScoreResult` field populated), `test_parse_handles_failed_and_422_shapes`.
  - `test_parse_verify_response_reads_the_golden_fixture`.
  - `test_decision_mapping_covers_all_four_statuses_and_every_ground_truth_outcome`.
  - `test_requests_never_contain_answer_key_fields` (no `expected_verdict`, `mutation`, `intended_outcome`, `computed_outcome`, `trap_tags`, `qualification_level`, `defects`).
- [ ] **Step 4: Implement, run to verify pass, then run `python -m pytest tests/synthetic -q`.**
- [ ] **Step 5: Stop and report** the changed files, the test result, and the contract document's key points (especially anything that differs from the older notes). Do not commit.

---

### Task 2: Evaluation cases

**Files:**
- Create: `evaluation/cases.py`
- Test: `tests/synthetic/test_eval_cases.py`

**Interfaces:**
- Produces:
```python
@dataclass(frozen=True) class EvalDocument:
    doc_id: str; kind: str; scorer_type: str; path: Path; expected_verdict: str | None
    strength: str; mutation_tag: str; group: str; claim_ref: dict | None; file_format: str; quality_applied: str
@dataclass(frozen=True) class EvalCase:
    applicant_id: str; split: str
    resume_path: Path; resume_format: str; resume_layout: str; resume_quality: str
    job_id: str; requirements: dict; open_jobs: list
    gt_outcome_resume_only: str; gt_outcome_with_documents: str
    gt_qualification_level: Any; gt_defects: tuple; gt_trap_tags: tuple; gt_gaps: dict
    text: str; spans: tuple[dict, ...]; skills: tuple[dict, ...]       # skills: canonical, written_as, in_dictionary_now
    facts: dict                                                        # name, education, job titles, certifications, skills from the profile
    documents: tuple[EvalDocument, ...]; missing_claims: tuple[dict, ...]; applicant_name: str
load_eval_cases(data_dir: Path, split: str | None = None, ids: Collection[str] | None = None) -> tuple[list[EvalCase], list[str]]   # (cases, problems)
```
- Rules (pinned): only applicants whose resume has a verified row in `results.jsonl` and an `ok` latest line in `render_manifest.jsonl` with an existing file are cases; the latest line per id wins everywhere. Documents come from `document_plan.jsonl` rows joined with the latest `ok` line in `doc_manifest.jsonl`; a planned document with no `ok` file is added to `problems` and kept out of the case's documents (never silently dropped). `requirements` and `open_jobs` are built the way the contract says Laravel builds them from the job catalog and the applicant's `applied_job_id`. `skills` come from `skill_labels.jsonl` (`in_dictionary_now`), not from `ground_truth.jsonl`. `gt_outcome_with_documents` comes from `document_coverage.jsonl` (`with_documents_outcome`). Results are sorted by applicant id.

- [ ] **Step 1: Write the failing tests** (tiny fixtures in `tmp_path`)
  - `test_loads_a_case_with_resume_documents_and_answer_key`, `test_latest_line_wins_for_resume_and_documents`.
  - `test_unverified_resume_or_missing_file_is_not_a_case_and_is_reported`.
  - `test_planned_document_without_file_goes_to_problems`.
  - `test_skills_use_skill_labels_not_ground_truth_flags`.
  - `test_split_and_ids_filter`, `test_requirements_match_the_contract_shape`.
  - `test_cases_do_not_expose_paths_outside_the_data_dir`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Include a real-data load: the number of cases per split, the number of problems, and the first 5 problems. Do not commit.

---

### Task 3: Service client

**Files:**
- Create: `evaluation/client.py`
- Test: `tests/synthetic/test_eval_client.py`

**Interfaces:**
- Produces:
```python
class ServiceClient:
    def __init__(self, base_url: str, timeout_s: float = 120.0, transport=None) -> None: ...
    def health(self) -> dict                                  # raises ServiceDown with a clear message
    def score(self, case: EvalCase, settings: dict | None = None, document_verifications: list | None = None) -> CallRecord
    def verify(self, case: EvalCase, doc: EvalDocument) -> CallRecord
    def reclassify(self, case: EvalCase, profile: dict, validation: dict, document_verifications: list) -> CallRecord
@dataclass(frozen=True) class CallRecord: call: str; status_code: int | None; ok: bool; error_kind: str | None   # http_error | timeout | connection | bad_json
                                          latency_s: float; body: dict | None; raw_text: str | None
```
- Rules (pinned): files are opened from disk and sent as multipart with their real filename and a content type guessed from the extension, the way Laravel's `Http::attach` does. The client takes only files and the job payloads, never an answer-key value. A timeout or connection error returns a failed `CallRecord`, never raises. No retry on 4xx; one retry on a connection error. `raw_text` is kept (truncated to 20 KB) for failures.

- [ ] **Step 1: Write the failing tests** using `TestClient(app)` as the transport for the real service, and a loopback fake server for failure cases.
  - `test_score_uploads_the_real_file_bytes` (the service receives the same bytes and filename).
  - `test_real_service_roundtrip_on_a_native_pdf_resume` (golden fixture file; skip if the service needs Tesseract for it).
  - `test_timeout_and_connection_errors_become_failed_records`, `test_4xx_is_not_retried_and_5xx_is_recorded`.
  - `test_bad_json_is_recorded_with_raw_text`.
  - `test_client_never_sends_answer_key_fields` (inspect the outgoing form of a fake transport).
  - `test_health_failure_raises_service_down_with_the_url`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 4: Run orchestrator and CLI

**Files:**
- Create: `evaluation/runner.py`, `training/synthetic/evaluate.py`
- Test: `tests/synthetic/test_eval_runner.py`

**Interfaces:**
- Produces:
```python
run_cases(cases, client, out_dir: Path, run_header: dict, out=print) -> RunSummary
main(argv=None) -> int
# python -m training.synthetic.evaluate run [--service-url http://127.0.0.1:8001] [--split train|dev|test] [--allow-test]
#     [--limit N] [--ids ID ...] [--data-dir data/synthetic] [--out-dir data/synthetic/eval_runs] [--run-id ID] [--resume]
# python -m training.synthetic.evaluate report --run-dir data/synthetic/eval_runs/<run_id> [--model-path PATH] [--split train|dev|test] [--allow-test]
```
- Per-applicant flow (pinned, mirrors Laravel): (1) `score` the resume with no document verdicts and keep the profile and validation; (2) `verify` each of the applicant's documents; (3) `reclassify` with the document verdicts. Each stage is recorded in `responses.jsonl` as one row per applicant: `{"applicant_id", "split", "score": CallRecord, "verifications": [{"doc_id", CallRecord}], "reclassify": CallRecord | null, "ts"}`. A failed score call skips the later steps for that applicant and is recorded. The run header (first line of `responses.jsonl`) holds `run_id`, `service_url`, `service_commit` (from `git rev-parse HEAD`, or null), `dictionary_fingerprint` (from the `skill_labels.jsonl` header), `splits`, `started_at`, the library versions, and whether Tesseract was found (from the service's health answer if it reports it).
- Rules (pinned): sequential, one applicant at a time. `--split test` without `--allow-test` exits with an error message that explains why; with it, print a warning and append `{run_id, ts, applicants, commit}` to `test_split_runs.log`. `--resume` skips applicants already in `responses.jsonl`. A half-written last line is ignored. Before starting, run `client.health()`, and print the number of applicants, the number of calls, and a time estimate from the first 5 latencies. A failed applicant never stops the run. The orchestrator is given `EvalCase` objects but only passes files and job payloads to the client.

- [ ] **Step 1: Write the failing tests** (fake client)
  - `test_flow_order_is_score_verify_each_document_then_reclassify`.
  - `test_failed_score_skips_later_stages_and_run_continues`.
  - `test_resume_skips_done_applicants_and_ignores_a_half_line`.
  - `test_test_split_requires_allow_test_and_logs_the_run`.
  - `test_run_header_contains_commit_fingerprint_and_splits`.
  - `test_responses_contain_no_answer_key_fields`.
  - `test_one_exception_in_an_applicant_is_recorded_not_raised`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 5: Metric functions

**Files:**
- Create: `evaluation/metrics.py`
- Test: `tests/synthetic/test_eval_metrics.py`

**Interfaces:**
- Produces (all pure, NumPy only):
```python
confusion_matrix(y_true, y_pred, labels) -> dict          # counts[true][pred]
classification_report(y_true, y_pred, labels) -> dict     # accuracy, per-label precision/recall/f1/support, macro_f1, weighted_f1
binary_report(y_true: Sequence[bool], y_pred: Sequence[bool]) -> dict   # accuracy, precision, recall, f1, tp, fp, tn, fn
set_prf(true_sets: Sequence[set[str]], pred_sets: Sequence[set[str]], match=None) -> dict     # micro precision/recall/f1 over items; optional match(a,b)->bool
spearman(x, y) -> float | None;  auc_binary(scores, labels) -> float | None     # tie-aware average ranks
bootstrap_ci(metric_fn, n_items: int, n_boot: int = 1000, seed: int = 20261201, alpha: float = 0.05) -> tuple[float, float, float]   # (point, low, high); resamples applicants
normalize_value(text: str) -> str          # NFC, casefold, collapse whitespace, strip punctuation at the ends
fuzzy_match(a: str, b: str, threshold: float = 0.85) -> bool
```
- Rules (pinned): undefined values return `None`, never `nan` or a crash (an empty class, zero variance). Precision with no predicted positives is `None`. `bootstrap_ci` resamples at the applicant level so one applicant's items stay together.

- [ ] **Step 1: Write the failing tests** with hand-computed numbers
  - A 3-class example with a known confusion matrix, accuracy, per-class P/R/F1, macro and weighted F1.
  - A binary example with known tp/fp/tn/fn; a case with no positives returns `None` for precision and recall.
  - `set_prf` on a small example with duplicates and with a fuzzy matcher.
  - Spearman and AUC on tiny inputs with ties; both known values; constant input returns `None`.
  - `bootstrap_ci` is deterministic for a fixed seed, `low <= point <= high`, and the interval narrows with more items.
  - `normalize_value` and `fuzzy_match` cases (case, accents, trailing dots).
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 6: SOP 1 and SOP 2 evaluators, and the method document

**Files:**
- Create: `evaluation/sop12.py`, `docs/synthetic-evaluation-method.md`
- Test: `tests/synthetic/test_eval_sop12.py`

**Interfaces:**
- Produces:
```python
evaluate_sop1(cases, responses) -> dict        # by overall, split, resume_format, resume_quality, resume_layout
evaluate_sop2(cases, responses) -> dict
```
- **SOP 1 definitions (pinned; the thesis picks which one is primary and the report shows all):**
  - `parse_success_rate`: the score call succeeded (HTTP 2xx, `success` true, not FAILED) **and** the profile contains a name and at least one of education, experience, or skill.
  - `no_intervention_rate`: among applicants whose answer key has no defects, no traps that should raise a flag, and no unrecognized skills (per `skill_labels.jsonl`), the share the service returned `PROCESSED` for.
  - `correct_flag_rate`: among all applicants, the share where the service's `PROCESSED` or `PARTIALLY_PROCESSED` matches what the answer key implies (no expected flags gives `PROCESSED`, at least one expected flag gives `PARTIALLY_PROCESSED`).
  Each reported with a 95% bootstrap interval and broken down by format, quality level, and layout.
- **SOP 2 definitions (pinned):** labels RECOGNIZED, UNRECOGNIZED, MISSING, INVALID_FORMAT, INVALID_CREDENTIAL, and manual verification, as in the SOP file. `docs/synthetic-evaluation-method.md` contains a table mapping **every** defect and trap tag in `ground_truth.jsonl` (read the real tag vocabulary from `catalog.py` and the file) to its expected SOP 2 label or labels, with a one-line reason. Mark the table "construction rules (my call), reviewed by the owner". Evaluation: (a) applicant-level precision, recall, and F1 per label (flag present or not); (b) item-level for skills, using `skill_labels.jsonl` (`in_dictionary_now`) as the truth for RECOGNIZED vs UNRECOGNIZED and the service's recognized or unrecognized skill lists as the prediction; (c) UNRECOGNIZED must not by itself make a rejection (check the service's decision for an applicant whose only flag is an unrecognized skill and report how many were rejected). A resume with a deliberately malformed email counts as correctly handled when INVALID_FORMAT is flagged.

- [ ] **Step 1: Write the method document first** and show it in the report.
- [ ] **Step 2: Write the failing tests** (fake responses and tiny answer keys)
  - SOP 1: each of the three rates on a hand-built case set, with a defect case counted correctly in `correct_flag_rate` but excluded from `no_intervention_rate`.
  - SOP 2: per-label counts, item-level skill counts using `skill_labels.jsonl`, and the "unrecognized is not rejection" count.
  - `test_every_ground_truth_tag_has_a_mapping_row` (fails when a tag is missing).
  - `test_breakdowns_by_format_quality_layout_sum_to_the_overall_counts`.
- [ ] **Step 3: Run to verify failure.** [ ] **Step 4: Implement.** [ ] **Step 5: Run to verify pass.**
- [ ] **Step 6: Stop and report.** Do not commit.

---

### Task 7: SOP 3, SOP 5 and document-verdict evaluators

**Files:**
- Create: `evaluation/sop35.py`
- Test: `tests/synthetic/test_eval_sop35.py`

**Interfaces:**
- Produces:
```python
evaluate_sop3(cases, responses) -> dict       # stage "pre_documents" and "post_documents"
evaluate_sop5(cases, responses) -> dict
evaluate_documents(cases, responses) -> dict
```
- **SOP 3 (pinned mapping, documented in the report):**
  - Primary: the four-status result, with the mapping `DECISION_TO_GT` from Task 1: accuracy, confusion matrix, per-class precision, recall, and F1, macro F1, and weighted F1.
  - Secondary binaries, always shown next to the four-status result and labeled: (1) *qualified for the applied job*: positive is `PERFECT_FOR_THE_JOB`, negatives are the other three; (2) *acceptable for the pipeline*: positive is `PERFECT_FOR_THE_JOB` or `FIT_FOR_OTHER_JOB`, negatives are `NOT_FITTED_TO_JOB` and `INVALID_CREDENTIAL`. `INVALID_CREDENTIAL` is negative in both because an unresolved credential problem means not qualified. The four statuses are never collapsed to a binary without these named rules.
  - Two stages: `pre_documents` uses the score call's decision and `gt_outcome_resume_only`; `post_documents` uses the reclassify call's decision and `gt_outcome_with_documents`. A failed call counts as a wrong prediction (label `NO_RESULT`) and is shown as its own column; the number of such cases is reported.
- **SOP 5 (pinned):** the service's `match_score` (post-document) and `resume_match_score` (resume only) against `gt_qualification_level`. Report: Spearman correlation, mean and median score per qualification level (with counts), AUC for `PERFECT` versus the rest, and a calibration table (score bands 0 to 25, 25 to 50, 50 to 75, 75 to 100 versus the share of `PERFECT`). Read the ordinal order of `gt_qualification_level` from `catalog.py` or `qualification.py`; do not invent one. Each with a bootstrap interval. The method document states how the level is determined (by construction from gaps, not by calling the scorer).
- **Documents (pinned):** a verdict confusion matrix of the service's verdict versus `expected_verdict`, split into groups by `strength`: `firm` (the main result), `ocr_dependent`, `scorer_unchecked_field`, `name_gate_conflict`. Rows with `expected_verdict` of `None` (`unclaimed_extra`) are listed but never scored. Each group is reported with its own counts, and only the `firm` group counts toward the headline document accuracy. Also report by `file_format` and `quality_applied`, and the name-gate false rejections (matched or benign documents returned UNABLE_TO_VERIFY).

- [ ] **Step 1: Write the failing tests** (hand-built responses)
  - SOP 3: known confusion matrix and per-class numbers at both stages; a failed call appears as `NO_RESULT`; the two binaries compute from the four-status labels as pinned; `test_four_status_never_collapsed_without_named_binary`.
  - SOP 5: Spearman, per-level means, AUC and calibration table on a small fixed set.
  - Documents: `test_only_firm_strength_counts_toward_headline_accuracy`; `test_unclaimed_extra_is_listed_but_not_scored`; `test_name_gate_false_rejections_are_counted`.
  - `test_pre_and_post_stage_use_different_answer_key_columns`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 8: SOP 4 evaluators (entity extraction and the custom NER model)

**Files:**
- Create: `evaluation/sop4.py`
- Test: `tests/synthetic/test_eval_sop4.py`

**Interfaces:**
- Produces:
```python
evaluate_sop4_values(cases, responses) -> dict       # service output, file level
evaluate_sop4_model(cases, model_path: Path | None) -> dict     # custom spaCy model, text level, test split by default
```
- **Value level (pinned):** for each label PERSON, EDUCATION, JOB_TITLE, SKILL, CERTIFICATION compare the entities the service returned for the uploaded file with the facts in `case.facts`: normalize with `normalize_value`, match exactly or with `fuzzy_match` at 0.85 (both numbers reported, exact first), and report micro precision, recall, and F1 per label plus macro, overall and broken down by `resume_format` and `resume_quality` so the OCR effect is visible. Also report the entity lists the service returns for labels outside these five. Never compare offsets.
- **Model level (pinned):** load the custom spaCy model the service uses (find the path in the service config; if none loads, return `{"available": false, "reason": ...}`). Run it on each case's recorded `text` and compare its entities with `case.spans` for the five labels, with exact-span and token-overlap matching. Only the split asked for is evaluated (default `dev`; `--split test` needs `--allow-test` on the `report` command, prints the same warning, and is logged like a test run), and the report states the model's training provenance (which files it was trained on, if known). The report must show which labels the model produced at all; a model that only produces `PERSON` shows zeros for the rest, and the report says so plainly.

- [ ] **Step 1: Write the failing tests**
  - Value level: a hand-built response and answer key with a known per-label P/R/F1, a fuzzy-only match counted separately from an exact match, and the format breakdown summing to the overall counts.
  - `test_labels_outside_the_five_are_listed_not_scored`.
  - Model level: with a tiny blank spaCy pipeline and a rule-based `EntityRuler` fixture, known exact and overlap counts; `test_missing_model_returns_available_false`; `test_model_eval_never_uses_offsets_from_the_service_response`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Include whether the real model loads and which labels it can produce. Do not commit.

---

### Task 9: Report generator

**Files:**
- Create: `evaluation/report.py`
- Test: `tests/synthetic/test_eval_report.py`

**Interfaces:**
- Produces:
```python
build_report(run_dir: Path, data_dir: Path, model_path: Path | None = None) -> Path    # writes report.md, metrics.json, errors/*.csv
```
- Rules (pinned): `report.md` has one section per SOP, in this order: run information (commit, dictionary fingerprint, splits, counts, applicants per split, failed calls), SOP 1, SOP 2, SOP 3 (four-status result first, then the two named binaries, pre and post documents), SOP 4 (values, then the model), SOP 5, documents. Every table shows counts and 95% intervals. Each section ends with a short "How to read this" box taken from `docs/synthetic-evaluation-method.md`. A "What this does not prove" section lists: results come from synthetic, fictional data and are not a substitute for real resumes; the test split has few applicants; one writer wrote most of the wording library; the answer key is built by rule from the generator's own profiles; HEIC and OCR results depend on the installed Tesseract. `errors/` holds one CSV per SOP listing each wrong case (id, expected, got, file format, quality, layout, the raw reason). Reports for different `service_commit` or `dictionary_fingerprint` values are never merged; `build_report` refuses a run directory whose header is missing.

- [ ] **Step 1: Write the failing tests**
  - `test_report_has_all_sections_in_order_and_every_table_shows_intervals`.
  - `test_errors_csv_lists_every_wrong_case`.
  - `test_not_prove_section_is_always_present`.
  - `test_refuses_a_run_without_a_header`, `test_metrics_json_matches_the_report_numbers`.
  - `test_report_runs_on_a_small_synthetic_run_directory` (hand-built responses for 6 applicants).
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 10: Dev dry run (never the test split)

**Files:** none (a run and a short notes file at the end).

- [ ] **Step 1: Start the service** in a separate window: from `nlp-service/`, `.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8001` (use the real entrypoint from the contract document). Confirm `python -m training.synthetic.evaluate run --split dev --limit 3` passes the health check.
- [ ] **Step 2: Dry run.** `python -m training.synthetic.evaluate run --split dev --limit 30`. Expect no crash; failed calls are listed with reasons. Check the time estimate against the real time.
- [ ] **Step 3: Report.** `python -m training.synthetic.evaluate report --run-dir <the run directory>`. Read the report. Do not draw conclusions from 30 applicants.
- [ ] **Step 4: Run train and dev fully** (`--split train`, then `--split dev`), then build one report per split. These are the numbers used for debugging the service.
- [ ] **Step 5: Stop and report** the run directories, the number of failed calls and why, and the headline numbers per SOP for dev. **Do not run `--split test`.** The owner decides when to run it, once, after any service changes are finished.

**Updated execution order (2026-12-18):**

1. Start the service in a new window with the same interpreter/environment
   that has Tesseract on PATH (new windows only; `tesseract --version` must
   work there): from `nlp-service/`,
   `.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8001`.
2. Run `python -m training.synthetic.evaluate preflight` and require all PASS
   (health, Tesseract, custom model, dictionary fingerprint, sampled files,
   disk ≥ 3 GB, cases/problems, service fingerprint).
3. Run `python -m training.synthetic.evaluate run --split dev --limit 30`;
   check the time estimate against the real time; failed calls are listed
   with reasons.
4. Run train and dev in full (`--split train`, then `--split dev`), then the
   `--variants` run, then build one report per run/split.
5. Test split only after the owner approves, once, with `--allow-test`.


## Amendments after Task 1

a. Verify call (Tasks 3 and 4): /verification/supporting-document takes doc_type
   and resume_profile (the profile the service extracted in the score call), not
   the answer key. The orchestrator passes the profile from the score response,
   as Laravel does. Run header field profile_source = "service".
b. Optional flag --oracle-profile (Task 4): verification runs with a
   resume_profile built from the case facts (what the resume claims, never an
   expected verdict), so the document verifier can be measured without
   extraction errors. Header profile_source = "oracle". Oracle and service runs
   are never mixed in one report.
c. Verify failures come back as HTTP 200 UNABLE_TO_VERIFY. Task 7 must capture
   the reason from the response details and separate "unable because the name
   gate did not match" from "unable because extraction or OCR failed", and
   report document accuracy end to end (service profile) and, when present, for
   the oracle run.
d. Score failures are HTTP 422 with a detail dict; the client records them as
   failed calls with error_kind http_error and keeps the detail.
e. A default Laravel install sends screening_settings (weights 40/30/20/10,
   passing score 75, coverage 0.6); the harness sends the same defaults.
f. Task 7, documents: a discrepancy document with mutation tag
   credential_issuer_different whose printed certification name still contains
   the resume's issuer string (for example "TESDA ..." in the name) goes in its
   own group "scorer_ambiguous": listed with counts, never in the headline
   document accuracy, because the service may legitimately read the issuer from
   the certification name.
g. Task 3 client: verify(case, doc, resume_profile) takes the profile the
   service extracted in the score call (or, with --oracle-profile in Task 4, a
   profile built from the case facts). The client never receives an expected
   verdict, mutation tag, strength or any other answer-key field.
h. SOP 3 is reported in two views, always side by side. View A "as
   constructed": every case, with the answer key as it is. View B "fair": removes
   (1) applicants whose only INVALID_CREDENTIAL cause at the pre-document stage
   is malformed_email or malformed_phone (the system calls these INVALID_FORMAT;
   list their count), and (2) at the post-document stage, applicants whose
   INVALID_CREDENTIAL expectation depends only on documents with strength
   name_gate_conflict or scorer_unchecked_field, or on documents in the
   scorer_ambiguous group. Show the number removed per split and per reason.
   Never change the answer key.
i. Every SOP 3 table includes baseline rows: always-the-most-common-class
   (name the class) and always INVALID_CREDENTIAL, with accuracy and macro F1.
j. Any class with support below 10 in a table is marked "low support: interpret
   with caution", and the report lists the supports.
k. SOP 2 MISSING uses the missing-information variants: python -m
   training.synthetic.evaluate run --variants runs the score call only on the
   files in data/synthetic/missing_variants (same flow header, profile_source n/a,
   no documents). MISSING recall = share of variants where the service lists every
   expected missing field in validation.missing_information; wrong extra fields
   are counted separately. MISSING false alarms = base cases (resume text has all
   three fields) where the service lists name, email or phone as missing. The
   variants are never mixed into SOP 1, 3, 4 or 5.
