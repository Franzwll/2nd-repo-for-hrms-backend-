# Synthetic Supporting Documents Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** For each fictional applicant, produce 0 to 4 supporting documents (Certificate or TOR, Credential, Certificate of Employment) as PDF, scan, or phone photo. Every document has an exact answer key: matched, benign difference, real discrepancy, or unable to verify. The words around the facts are written by AI once, as a reusable library with placeholders, and the script fills in the facts.

**Architecture:** A planner decides coverage, mutations, and expected verdicts from plans 1 to 3's data and writes an answer key. A wording library holds sentence templates with placeholders such as `{EMPLOYER}`. AI writes the templates, a validator rejects any template that contains a fact, and script-written templates fill gaps. A layout engine draws each document with ReportLab. Plan 3's scan and photo effects degrade it. A checker proves every fact printed and every mutation took effect.

**Tech Stack:** Python 3.10+, ReportLab, Pillow, NumPy, OpenCV, pypdfium2, pillow-heif, pytest. Reuses `training/synthetic/render/` (plan 3) and the provider loader and failover (plan 2).

**Spec:** `docs/superpowers/specs/2026-12-01-synthetic-resume-data-design.md` (section 7.3, supporting documents). Plan 4 of 5. Requires plans 1 to 3. Plan 5 (NLP test runner) reads `document_plan.jsonl`, `document_coverage.jsonl`, and `doc_manifest.jsonl`. The owner chose "templates plus AI-written wording". This plan implements it as an AI-written template library (about 30 calls in total) instead of one AI call per document, because documents must be exact and free providers are fragile.

## Global Constraints

- Code lives in `nlp-service/training/synthetic/documents/` (new package) plus three runners in `nlp-service/training/synthetic/`: `plan_documents.py`, `build_doc_wording.py`, `render_documents.py`. Tests go in `nlp-service/tests/synthetic/` named `test_docs_*.py`. Run every command from `nlp-service/`.
- **Facts are never written by AI.** AI writes only sentence templates containing `{PLACEHOLDERS}`. The script substitutes every name, employer, title, school, degree, certification, issuer, and date.
- This plan never writes to `profiles.jsonl`, `ground_truth.jsonl`, `results.jsonl`, `provider_state.json`, or anything plan 3 wrote (`render_manifest.jsonl`, `data/synthetic/files/`). It reads `profiles.jsonl` and `ground_truth.jsonl` (and `results.jsonl` only to know which resumes are verified). `ground_truth.jsonl` keeps its `document_plan: null`; the answer key lives in new files.
- New data files in `nlp-service/data/synthetic/`: `document_plan.jsonl` (one row per document), `document_coverage.jsonl` (one row per applicant), `doc_wording.jsonl` (the template library), `doc_manifest.jsonl` (one row per render attempt), and the folder `doc_files/<applicant_id>/`.
- Document kinds: `diploma`, `tor` (both scorer type `Certificate`), `credential`, `coe`. "Others" is skipped because the scorer ignores it. Formats: `native_pdf`, `scanned_pdf`, `phone_photo` (jpg, png, heic). Quality levels `clean`, `mild`, `medium`, `heavy` reuse plan 3's presets.
- Safety: fictional schools, employers, issuers, and signatories only. No official seals, logos, crests, real signatures, real serial-number formats, or official headers. Reference numbers look like `SYN-COE-04821`. A small footer "Synthetic test document – fictional data" appears on every page. The signature is a typed name above a plain line, never a handwriting font.
- Output is deterministic: `rng_for(seed, id, purpose)` from plan 3 (default seed `20261201`). Sorted iteration only. Files are written to a temp name and renamed.
- Disk: a full run writes roughly 600 files and can need 1 GB or more. The runner checks free space first (Task 9).
- Concurrency: `build_doc_wording.py` shares `provider_state.json` with `generate_resumes.py`. Never run them at the same time.
- Coding-tool rules: do not run `git checkout`, `git reset`, `git stash`, `git clean`, or `git restore`. **Do not commit** (the owner does not want tool commits). Never print or open `.env`. Use `pip install` without `-U`. Automated tests make no network calls.

## Review Focus

1. **Mutations must really differ.** A `coe_employer_different` document must not contain the resume's employer string anywhere. Tested in Tasks 3 and 8.
2. **AI templates cannot smuggle facts.** No digits, no capitalized names or organizations, no gendered pronouns, no real agency names, placeholders validated. Tested in Task 5.
3. **The scorer's name gate.** The scorer returns UNABLE_TO_VERIFY if the applicant's name is not found. Every document except name mutations must print the first and last name in some format. Tested in Tasks 3 and 8.
4. **Honest expectations.** Some expected verdicts depend on OCR, or on fields the current scorer does not check, or on the name gate. Each is labeled so plan 5 can report them separately and does not count them as scorer failures. Tested in Task 3.
5. **Multi-page TOR.** Table rows must not clip, the header repeats on every page, and every fact survives text extraction. Tested in Task 6.
6. **Splits stay disjoint.** Layout presets, signatory names, and the held-out AI writer never cross splits. Tested in Tasks 2, 4, and 5.
7. **Disk full mid-run.** An out-of-space error must stop the run cleanly with no half files and no manifest line for the failed document. Tested in Task 9.

---

### Task 1: Document applicants (facts source)

**Files:**
- Create: `nlp-service/training/synthetic/documents/__init__.py` (empty), `documents/facts.py`
- Test: `nlp-service/tests/synthetic/test_docs_facts.py`
- Modify (only if needed): the plan 1 module that builds applicants, to expose a pure function that returns the `Applicant` objects. Read it first. Pure refactor, existing tests stay green.

**Interfaces:**
- Produces:
```python
class NameParts(NamedTuple): first: str; middle: str; last: str
@dataclass(frozen=True) class EducationClaim: degree: str; school: str; level: str; start_year: int; end_year: int | None; status: str
@dataclass(frozen=True) class ExperienceClaim: title: str; employer: str; city: str; start: str; end: str   # "YYYY-MM"; end may be "present"
@dataclass(frozen=True) class CertificationClaim: name: str; issuer: str; year: int
@dataclass(frozen=True) class DocApplicant:
    id: str; split: str; resume_only_outcome: str      # ground truth computed_outcome
    name: NameParts; education: tuple[EducationClaim, ...]
    experience: tuple[ExperienceClaim, ...]; certifications: tuple[CertificationClaim, ...]
load_doc_applicants(profiles_path: Path, ground_truth_path: Path, ids: Collection[str] | None = None) -> list[DocApplicant]
```
- Rules (pinned): the profile stores only a formatted `full_name`, so full middle names must come from rebuilding the `Applicant` objects in memory with plan 1's deterministic pipeline, using the same seed and count that produced `profiles.jsonl` (read them from the CLI defaults and the file's row count). For every id, `render_profile(applicant, style)` must equal the stored profile row; on any difference raise `ProfileDriftError(id)` naming the id. Experience ISO dates come from `ground_truth.experience_iso`; employer, title, and city from the profile, in the same order. Result sorted by id; `split` from `ground_truth.rendering.split`.

- [ ] **Step 1: Write the failing tests** (build a 5-applicant fixture with plan 1's own generator)
  - `test_loads_all_fields_with_full_middle_name`, `test_split_and_outcome_come_from_ground_truth`.
  - `test_rebuilt_profiles_match_stored_rows` and `test_drift_raises_with_the_id` (edit one stored row).
  - `test_ids_filter_and_sorted_order`, `test_present_end_is_lowercase_present`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass**, then `python -m pytest tests/synthetic -q` → all green.
- [ ] **Step 5: Stop and report** the changed files and the test result. Do not commit.

---

### Task 2: Document catalog (pools, presets, splits)

**Files:**
- Create: `documents/doc_catalog.py`
- Test: `tests/synthetic/test_docs_catalog.py`

**Interfaces:**
- Produces constants:
```python
DOC_KINDS = ("diploma", "tor", "credential", "coe")
SCORER_TYPE = {"diploma": "Certificate", "tor": "Certificate", "credential": "Credential", "coe": "COE"}
TONES = ("formal", "warm", "terse"); LANGUAGE_MIXES = ("english", "filipino_english")
DOC_LAYOUT_POOLS: dict[str, dict[str, tuple[str, ...]]]    # kind -> split -> preset names
DOC_FORMAT_WEIGHTS = {"native_pdf": 0.35, "scanned_pdf": 0.35, "phone_photo": 0.30}      # my call
DOC_QUALITY_WEIGHTS = {"clean": 0.40, "mild": 0.25, "medium": 0.20, "heavy": 0.15}       # scanned and photo only; native is always clean (my call)
PHOTO_EXTENSION_WEIGHTS = {"jpg": 0.80, "png": 0.15, "heic": 0.05}                        # my call
SIGNATORIES: dict[str, tuple[Signatory, ...]]   # split -> fictional people; Signatory(name, title_by_kind: dict[str, str])
FICTIONAL_ISSUERS: tuple[str, ...]              # fictional training centers for credential_issuer_different
DEGREE_ABBREVIATIONS: dict[str, str]            # every degree in catalog.DEGREES -> abbreviation, for example "BS in Hospitality Management" -> "BSHM"
TOR_SUBJECTS: tuple[tuple[str, str, int], ...]  # (course code, title, units), all fictional
DOC_TITLES: dict[str, tuple[str, ...]]          # kind -> title variants printed by the layout
LETTERHEAD_STREETS: tuple[str, ...]
```
- Layout presets (pinned; each preset is a named parameter set used by Task 6):

| kind | train | dev | test |
|---|---|---|---|
| diploma | `diploma_classic` (landscape, double border, centered, serif), `diploma_left_band` (landscape, colored left band, left-aligned) | `diploma_minimal` (portrait, thin border, centered) | `diploma_ornate` (landscape, line-drawn corner ornaments, centered) |
| tor | `tor_standard` (portrait, header block, full-width grade table) | `tor_compact` (portrait, two-column grades, small font) | `tor_banded` (portrait, shaded header rows, school block on the right) |
| credential | `cred_banner` (landscape, top color banner), `cred_plain` (portrait, thin rule, left-aligned) | `cred_card` (landscape, boxed card, centered) | `cred_wide` (landscape, title left, details in a two-column table) |
| coe | `coe_letterhead` (portrait, letterhead text block, right-aligned date), `coe_plain` (portrait, no header, left-aligned) | `coe_compact` (half-page letter, tight margins) | `coe_bordered` (portrait, thin page border, centered title) |

- Rules (pinned): signatory pools are disjoint across splits with at least 4 names per split, and a signatory name never equals any applicant's full name. All names, issuers, and streets are fictional.

- [ ] **Step 1: Write the failing tests**
  - `test_layout_pools_are_disjoint_across_splits_for_every_kind`, `test_every_kind_has_a_preset_in_every_split`.
  - `test_signatory_pools_disjoint_and_have_titles_for_each_kind`.
  - `test_degree_abbreviations_cover_every_catalog_degree`.
  - `test_weights_sum_to_one`.
  - `test_catalog_text_has_no_forbidden_official_phrases` (see Task 5's blocklist; import it).
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 3: Mutation catalog

**Files:**
- Create: `documents/mutations.py`
- Test: `tests/synthetic/test_docs_mutations.py`

**Interfaces:**
- Produces:
```python
@dataclass(frozen=True)
class MutationSpec:
    tag: str; group: str                 # matched | benign | discrepancy | unable | unclaimed
    kinds: tuple[str, ...]; fields: tuple[str, ...]
    expected_verdict: str | None         # VERIFIED | DISCREPANCY | UNABLE_TO_VERIFY | None (undefined)
    strength: str                        # firm | ocr_dependent | scorer_unchecked_field | name_gate_conflict | undefined
    scorer_checks_field: bool
MUTATIONS: dict[str, MutationSpec]
apply_mutation(tag: str, base_facts: Mapping[str, str], applicant: DocApplicant, rng: random.Random, split: str) -> tuple[dict[str, str], tuple[str, ...]]
# returns (new printed facts, the field names that actually differ from base_facts)
```
- Base facts by kind (pinned keys, all printed strings): `coe`: `NAME, EMPLOYER, TITLE, START, END`; `diploma`: `NAME, DEGREE, SCHOOL, END_YEAR`; `tor`: `NAME, DEGREE, SCHOOL, START_YEAR, END_YEAR`; `credential`: `NAME, CERTIFICATION, ISSUER, YEAR`.
- The catalog (pinned):

| group | tags (kinds) | expected_verdict | strength |
|---|---|---|---|
| matched | `matched` (all) | VERIFIED | firm |
| benign | `middle_initial_variation` (all), `nickname_added` (all, name still present), `date_format_variation` (coe), `employer_suffix` (coe, adds "Inc." or "Corp."), `degree_abbreviation` (diploma, tor) | VERIFIED | firm |
| discrepancy | `coe_employer_different`, `coe_title_different`, `coe_dates_shifted` (6 to 18 months), `coe_dates_shortened` (end earlier by 12 months or more), `diploma_degree_different`, `diploma_school_different`, `credential_level_different` (NC II to NC III or the reverse), `credential_issuer_different` | DISCREPANCY | firm |
| discrepancy | `diploma_year_different` (±1 to 3 years), `credential_year_later` (1 to 3 years later) | DISCREPANCY | scorer_unchecked_field |
| discrepancy | `name_different_person` (all) | DISCREPANCY | name_gate_conflict |
| unable | `name_garbled` (2 to 3 character swaps in the last name), `name_surname_variant` (a different last name, same first and middle names), `name_nickname_only` (first name replaced by a nickname) | UNABLE_TO_VERIFY | firm |
| unable | `heavy_blur` (no fact change; Task 7 forces quality heavy plus extra blur) | UNABLE_TO_VERIFY | ocr_dependent |
| unclaimed | `unclaimed_extra` (a coe or credential about something not on the resume) | None | undefined |

- `scorer_checks_field` initial values come from the earlier code review (COE: employer, title, dates; Certificate: degree, institution; Credential: certification, issuer; the name gate applies to all). **Confirm each by reading `document_verification.py` lines around 1573 to 1605 and fix any value that is wrong.** Year fields are expected to be `False`.
- Rules (pinned): a mutation changes exactly its declared `fields`; benign mutations never remove the first or last name tokens; name mutations in `unable` remove or alter them so that the resume's last name (or first name for `name_nickname_only`) is absent; a different employer, school, or issuer is drawn from the catalog pools and never equals the resume's value; `credential_level_different` works on the `NC II` token inside `CERTIFICATION`, and a certification without an NC level cannot take this mutation.

- [ ] **Step 1: Write the failing tests**
  - Parametrized over every tag: `test_changes_exactly_the_declared_fields`, `test_deterministic_for_the_same_rng`.
  - `test_discrepancy_value_never_equals_the_resume_value` (each of the 10 discrepancy tags).
  - `test_benign_mutations_keep_first_and_last_name`, `test_unable_name_mutations_remove_the_resume_name_token`.
  - `test_expected_verdict_group_and_strength_table_matches_the_pinned_table`.
  - `test_level_mutation_not_applicable_without_nc_token`.
  - `test_every_tag_applies_to_at_least_one_kind_and_kinds_are_known`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Include the result of the `scorer_checks_field` confirmation (file, line, what each type checks). Do not commit.

---

### Task 4: Document planner

**Files:**
- Create: `documents/planner.py`, `training/synthetic/plan_documents.py`
- Test: `tests/synthetic/test_docs_planner.py`

**Interfaces:**
- Produces:
```python
plan_applicant(a: DocApplicant, seed: int) -> tuple[dict, list[dict]]     # (coverage row, document rows)
build_plan(applicants: Sequence[DocApplicant], seed: int) -> tuple[list[dict], list[dict]]
main(argv=None) -> int      # python -m training.synthetic.plan_documents [--seed 20261201] [--out data/synthetic] [--ids ID ...]
```
- Document row keys (pinned): `doc_id` (`<applicant_id>-<kind>-<n>`, no spaces), `applicant_id`, `kind`, `scorer_type`, `split`, `layout`, `file_format`, `file_extension`, `quality_level`, `claim_ref` (`{"kind": "education"|"certification"|"experience", "index": int}` or null for unclaimed), `mutation` (`tag`, `group`, `fields`), `facts` (printed strings), `facts_iso` (the date fields in ISO), `resume_facts` (the same fields as claimed on the resume), `expected_verdict`, `expectation_strength`, `scorer_checks_field`, `effect_under_current_rule`, `style` (`tone`, `language_mix`, `name_format`, `date_style`, `signatory` name, `reference_no`, `issue_date`).
- Coverage row keys: `applicant_id`, `split`, `coverage` (`full`|`partial`|`none`), `claims` (how many documentable claims), `docs` (count), `missing_claims` (list of `claim_ref`), `resume_only_outcome`, `with_documents_outcome`.
- Rules (pinned, my call unless noted):
  - Documentable claims: the highest graduated education (kind `diploma` 70% or `tor` 30%), each certification (up to 2, kind `credential`), and the 2 longest experiences (kind `coe`). Maximum 4 documents per applicant.
  - Coverage weights: full 0.40, partial 0.35, none 0.25. Partial leaves out at least one claim and lists it in `missing_claims`. 30% of applicants with any document also get one `unclaimed_extra` document, still within the 4-document limit.
  - Mutation group per document: matched 0.45, benign 0.20, discrepancy 0.25, unable 0.10; tag chosen uniformly among the tags applicable to the kind. Tags that cannot apply (for example no NC level) are skipped and redrawn.
  - Effect rules (documented in the repo, **not** computed by calling the scorer, so the evaluation is not circular): `effect_under_current_rule` is `INVALID_CREDENTIAL` for a discrepancy, `HALF_CREDIT_NO_ESCALATION` for unable, `FULL_CREDIT` for matched and benign, `UNDEFINED` for unclaimed. `with_documents_outcome` is `INVALID_CREDENTIAL` if any document is a discrepancy, otherwise equal to `resume_only_outcome`. Missing claims never change the outcome (they are flagged only).
  - Layout from `DOC_LAYOUT_POOLS[kind][split]`; format and quality from the catalog weights; the signatory from `SIGNATORIES[split]`; `heavy_blur` forces `quality_level == "heavy"` and a scanned or photo format.
  - `facts` are formatted with the document's own `name_format` and `date_style`; the first and last name always appear unless a name mutation applies.
  - The plan covers every applicant in `profiles.jsonl`, whether or not the resume is verified, so ids never shift.

- [ ] **Step 1: Write the failing tests**
  - `test_same_seed_same_plan_and_other_seed_differs`.
  - `test_document_limit_and_ids_are_unique_and_space_free`.
  - `test_coverage_none_has_no_documents_and_partial_lists_missing_claims`.
  - `test_layout_comes_from_the_applicants_split_pool`.
  - `test_discrepancy_documents_make_with_documents_outcome_invalid_credential`; `test_unable_and_missing_do_not_change_the_outcome`.
  - `test_heavy_blur_forces_heavy_and_non_native`.
  - `test_facts_contain_first_and_last_name_unless_name_mutation`.
  - Over a 300-applicant fixture: `test_distribution_is_within_tolerance` (coverage ±8 points of the weights, mutation groups ±6 points, every tag in the catalog appears at least once).
  - `test_plan_does_not_touch_ground_truth_file` (checksum before and after).
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass**, then run `python -m training.synthetic.plan_documents` for real; it prints counts by kind, group, split, and coverage.
- [ ] **Step 5: Stop and report** the printed counts. Do not commit.

---

### Task 5a: Wording library (schema, validator, script templates)

**Files:**
- Create: `documents/wording.py`
- Test: `tests/synthetic/test_docs_wording.py`

**Interfaces:**
- Produces:
```python
@dataclass(frozen=True)
class WordingTemplate: id: str; kind: str; language_mix: str; tone: str
                       paragraphs: tuple[str, ...]; closing: str; source: str   # "script" or "ai:<provider>/<model>"
PLACEHOLDERS: dict[str, dict[str, tuple[str, ...]]]   # kind -> {"required": (...), "allowed": (...)}
FORBIDDEN_PHRASES: tuple[str, ...]
validate_template(kind: str, paragraphs: Sequence[str], closing: str) -> list[str]   # reasons; empty means valid
SCRIPT_TEMPLATES: tuple[WordingTemplate, ...]
load_library(path: Path) -> list[WordingTemplate]; append_template(path: Path, t: WordingTemplate) -> None
fill(t: WordingTemplate, facts: Mapping[str, str]) -> tuple[tuple[str, ...], str]   # filled paragraphs and closing
choose_held_out_writer(library) -> str | None     # the "provider/model" with the most AI templates; None if fewer than two writers exist
eligible(library, kind, language_mix, tone, split, held_out_writer: str | None) -> list[WordingTemplate]
```
- Placeholders (pinned), written `{NAME}` in uppercase braces: `coe` required `NAME EMPLOYER TITLE START END`, allowed also `ISSUE_DATE SIGNATORY SIGNATORY_TITLE`; `diploma` required `NAME DEGREE SCHOOL END_YEAR`, allowed also `ISSUE_DATE`; `tor` (the intro paragraph above the grade table) required `NAME DEGREE SCHOOL START_YEAR END_YEAR`, allowed also `ISSUE_DATE`; `credential` required `NAME CERTIFICATION ISSUER YEAR`, allowed also `ISSUE_DATE`.
- Validation rules (pinned): valid JSON-shaped input only; every required placeholder appears at least once and no placeholder appears more than twice; no unknown placeholder; no digit anywhere outside placeholders; no email, phone, or URL; no capitalized word other than the first word of a sentence and the words `I`, `Filipino`; none of the phrases in `FORBIDDEN_PHRASES`; no gendered pronouns (`he she his her him hers`, `Mr. Ms. Mrs.`); 1 to 4 paragraphs of 40 to 600 characters in total, and a closing of 0 to 160 characters; not a near-duplicate (word-set Jaccard 0.85 or more) of an existing template of the same kind. `FORBIDDEN_PHRASES` includes: `republic of the philippines`, `technical education and skills development`, `commission on higher education`, `department of education`, `department of labor`, `tesda`, `ched`, `deped`, `dole`, `notary`, `notarized`, `seal`, `registrar general`.
- `fill` receives the row's `facts` plus `ISSUE_DATE`, `SIGNATORY`, and `SIGNATORY_TITLE` taken from the row's `style` (the runner merges them); a missing key raises `KeyError`.
- `SCRIPT_TEMPLATES`: at least 8 per kind, covering all three tones and both language mixes (Filipino-English ones use natural Taglish phrasing), all passing `validate_template`. Written by the implementer from the placeholder sets above.
- `eligible`: templates whose `kind`, `language_mix`, and `tone` match; for `split == "test"` an AI template by the `held_out_writer` is allowed and every other AI template is not; for train and dev the held-out writer's templates are excluded; script templates are eligible for every split. Raises `NoTemplate` if the result is empty.

- [ ] **Step 1: Write the failing tests**
  - `test_valid_template_passes_for_each_kind`.
  - One test per rule: missing required placeholder, unknown placeholder, placeholder used three times, a digit, a capitalized name, an email, `Republic of the Philippines`, `she`, too short, too long, near-duplicate.
  - `test_all_script_templates_validate_and_cover_all_tones_and_mixes_for_each_kind`.
  - `test_fill_replaces_every_placeholder_and_leaves_no_braces`.
  - `test_fill_does_not_interpret_braces_inside_facts` (an employer called `A {B} Inc.`).
  - `test_eligible_applies_the_writer_holdout_and_raises_when_empty`.
  - `test_choose_held_out_writer_picks_the_most_templates_and_none_with_a_single_writer`.
  - `test_library_file_roundtrip_skips_a_corrupt_last_line`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 5b: AI wording builder

**Files:**
- Create: `documents/wording_ai.py`, `training/synthetic/build_doc_wording.py`
- Test: `tests/synthetic/test_docs_wording_ai.py`

**Interfaces:**
- Consumes: the provider loader, `ProviderPool`, and the error handling used by `generate_resumes.py` (read that file and `failover.py` first; mirror them: `.env` handling, `provider_state.json`, errors that do not consume attempts, the 5-errors-in-a-row stop, disabling of restricted providers, the wait-time limits).
- Produces:
```python
build_prompt(kind: str, language_mix: str, tone: str, count: int) -> tuple[str, str]   # (system, user)
parse_templates(reply_text: str) -> list[dict]      # expects {"templates": [{"paragraphs": [...], "closing": "..."}]}
build_library(pool, library_path: Path, target_per_cell: int = 3, per_call: int = 4, out=print) -> BuildSummary
main(argv=None) -> int     # python -m training.synthetic.build_doc_wording [--no-ai] [--target-per-cell 3] [--library data/synthetic/doc_wording.jsonl] [--providers providers.json]
```
- Rules (pinned): **no personal data is sent.** The prompt names the document kind, tone, language mix, and the allowed placeholders with a one-line meaning each, and says: write sentence templates only; use each required placeholder; no digits, no names, no dates, no he or she; do not mention any agency, seal, or logo. A "cell" is `(kind, language_mix, tone)`: 4 × 2 × 3 = 24 cells, about 3 AI templates each, 4 per call, so about 20 to 30 calls. Each accepted template is appended to `doc_wording.jsonl` right away with `source = "ai:<provider>/<model>"`. A rejected template is dropped with its reasons printed; a cell is retried up to 3 times, then left to the script templates. Resumable: cells already at the target are skipped. `--no-ai` writes only the script templates (and works with no keys at all). The held-out writer is chosen when the library is used (Task 6/9): the provider/model with the most templates, unless fewer than two writers exist, then none (with a printed warning).

- [ ] **Step 1: Write the failing tests** (a fake pool returns canned replies; no network)
  - `test_prompt_contains_placeholders_and_no_fact_values`.
  - `test_parse_accepts_fenced_json_and_rejects_prose`.
  - `test_invalid_templates_are_dropped_with_reasons_and_valid_ones_are_appended_with_source`.
  - `test_resume_skips_cells_at_target`, `test_cell_gives_up_after_three_rounds`.
  - `test_provider_errors_do_not_count_as_rejections_and_five_in_a_row_stop_the_run`.
  - `test_no_ai_writes_only_script_templates_and_needs_no_providers`.
  - `test_never_reads_or_writes_provider_state_when_no_ai`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass**, then `python -m training.synthetic.build_doc_wording --no-ai` for real (safe, no API).
- [ ] **Step 5: Stop and report.** Do not run the AI mode and do not commit; the owner runs `build_doc_wording` with keys when the resume batch is idle.

---

### Task 6: Layout engine (PDF)

**Files:**
- Create: `documents/layouts.py`, `documents/pdf_docs.py`
- Test: `tests/synthetic/test_docs_layouts.py`

**Interfaces:**
- Consumes: plan 3's `render/fonts.py` (`find_fonts`, `family_covers`, `register_pdf_fonts`) and `pdf_backend.extract_pdf_text`.
- Produces:
```python
@dataclass(frozen=True) class DocTheme: sans: FontFamily; serif: FontFamily; accent_hex: str; border_hex: str; margin_mm: float
choose_doc_theme(rng, sans, serif, text: str) -> DocTheme          # only families that cover every character of text
draw_document(row: dict, paragraphs: Sequence[str], closing: str, theme: DocTheme, rng) -> bytes   # one PDF, deterministic bytes
```
- Rules (pinned): `draw_document` dispatches on `row["layout"]` (the 15 presets of Task 2) and uses ReportLab (flowables and canvas). Every page carries the footer "Synthetic test document – fictional data". Page content: the kind's title from `DOC_TITLES`, the filled paragraphs and closing, and the signatory block (typed name and title above a plain line). `coe` shows a letterhead text block with the employer name and a fictional street and city; `credential` shows the reference number; `tor` shows a grade table of 24 to 36 rows from `TOR_SUBJECTS` with seeded grades on the 1.00 to 3.00 scale and a header that repeats on every page. Text is XML-escaped, `splitLongWords=0`, and a single long token shrinks to a floor of 7 pt before the checker would flag it. Landscape or portrait follows the preset. No images except plain drawn lines and rectangles; no seals, crests, or logos.

- [ ] **Step 1: Write the failing tests**
  - Parametrized over all 15 presets: `test_renders_and_every_printed_fact_survives_text_extraction` (casefolded, whitespace-normalized, order-insensitive).
  - `test_footer_on_every_page`, `test_signature_is_text_and_a_line_only`.
  - `test_landscape_and_portrait_follow_the_preset` (page width versus height).
  - `test_tor_flows_to_multiple_pages_with_header_repeated_and_no_lost_rows`.
  - `test_unicode_and_markup_characters_render_literally` (`Muñoz`, `R&D <Lead>`).
  - `test_long_unbroken_token_is_not_split`.
  - `test_same_inputs_give_identical_bytes`.
  - `test_rendered_text_contains_no_forbidden_phrases` (import `FORBIDDEN_PHRASES`, skipping the words that legitimately come from the facts, such as the issuer name).
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement** one small function per preset family sharing helpers for borders, headers, and signature blocks.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 7: Formats and degradation

**Files:**
- Create: `documents/formats.py`
- Modify (backward compatible): `render/degrade.py` so `apply_scan` and `apply_photo` accept an optional keyword `extra_blur_sigma: float = 0.0`.
- Test: `tests/synthetic/test_docs_formats.py`

**Interfaces:**
- Produces:
```python
render_file(row: dict, clean_pdf: bytes, seed: int) -> tuple[bytes, dict]
# returns (file bytes, effects dict). Raises HeicUnavailable if the extension is heic and pillow-heif is missing.
```
- Rules (pinned): `native_pdf` returns `clean_pdf` unchanged. `scanned_pdf` rasterizes every page at the preset dpi, applies `apply_scan` per page, and packs them with `to_scanned_pdf`. `phone_photo` rasterizes the first page only at 150 dpi, applies `apply_photo`, and encodes to the row's extension. `quality_level` must be `clean` for `native_pdf`. A `heavy_blur` mutation passes `extra_blur_sigma = 1.0`. Plan 3 tests keep passing unchanged.

- [ ] **Step 1: Write the failing tests**
  - `test_native_pdf_is_returned_unchanged`, `test_scanned_pdf_keeps_page_count_and_has_no_text_layer`.
  - `test_photo_is_first_page_only_and_matches_the_extension` (jpg, png).
  - `test_heic_unavailable_raises` (monkeypatch) and `test_heic_roundtrip_when_available` (skip otherwise).
  - `test_extra_blur_lowers_sharpness_but_default_is_identical_to_before` (Laplacian variance, and a pixel-equality check against the old default call).
  - `test_same_seed_same_bytes`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass** and run `python -m pytest tests/synthetic -q` to confirm plan 3's tests still pass.
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 8: Document checker

**Files:**
- Create: `documents/check.py`
- Test: `tests/synthetic/test_docs_check.py`

**Interfaces:**
- Produces:
```python
normalize(text: str) -> str                           # NFC, casefold, whitespace runs to one space
missing_facts(extracted: str, row: dict) -> list[str]            # printed facts not found
absent_violations(extracted: str, row: dict) -> list[str]        # resume values that must NOT appear but do
check_clean_render(pdf: bytes, row: dict) -> dict     # {"missing": [...], "violations": [...]}
```
- Rules (pinned): every value in `row["facts"]` must appear (order-insensitive). For each field in `row["mutation"]["fields"]` whose group is `discrepancy` or `unable`, the **resume's** value (`resume_facts`) must not appear in the extracted text (for name mutations, the resume's last name, or first name for `name_nickname_only`, must not appear). For `matched` and `benign` rows the resume's first and last name tokens must both appear. A violation means the mutation did not take effect.

- [ ] **Step 1: Write the failing tests**
  - `test_missing_fact_is_reported`, `test_case_and_whitespace_differences_are_ignored`.
  - `test_discrepancy_with_the_resume_value_still_present_is_a_violation`.
  - `test_matched_document_must_contain_first_and_last_name`.
  - `test_name_mutation_requires_the_resume_last_name_to_be_absent`.
  - `test_unclaimed_rows_have_no_absence_rules`.
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.** [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 9: Runner and manifest

**Files:**
- Create: `training/synthetic/render_documents.py`, `documents/runner.py`
- Test: `tests/synthetic/test_docs_runner.py`

**Interfaces:**
- Produces:
```python
render_one(row: dict, library, held_out_writer, seed: int, out_dir: Path, sans, serif) -> dict   # manifest record; writes the file only on success
main(argv=None) -> int
# python -m training.synthetic.render_documents [--seed 20261201] [--limit N] [--ids APPLICANT_ID ...] [--out-dir data/synthetic/doc_files]
#   [--plan data/synthetic/document_plan.jsonl] [--library data/synthetic/doc_wording.jsonl] [--manifest data/synthetic/doc_manifest.jsonl]
#   [--include-unverified] [--overwrite] [--retry-failed] [--font-dir DIR ...] [--min-free-gb 2.0]
```
- Manifest keys (pinned): `doc_id`, `applicant_id`, `status` (`ok`, `fact_check_failed`, `mutation_check_failed`, `error`, `skipped_heic_unavailable`, `no_wording`), `path` (relative to `out_dir`, null unless ok), `kind`, `layout`, `file_format`, `file_extension`, `quality_level`, `pages`, `bytes`, `wording_id`, `wording_source`, `effects`, `theme`, `missing_facts`, `violations`, `error`, `ts`. Latest line per `doc_id` wins.
- Rules (pinned): only applicants whose resume is verified (latest `results.jsonl` row) are rendered unless `--include-unverified`. For each row: pick a template with `eligible(...)` using `rng_for(seed, doc_id, "wording")` (record `wording_id` and `wording_source`), `fill` it, `draw_document`, run `check_clean_render`, and only then degrade and write. A failed check writes no file. The held-out writer is chosen as in Task 5b. Before starting, the runner prints the number of documents to write and an estimate in GB, then aborts with a clear message if free space is below `--min-free-gb`. An out-of-space `OSError` stops the run cleanly, removes the temp file, and writes no manifest line for that document. Files are `<out-dir>/<applicant_id>/<doc_id>.<ext>`, temp-written and renamed. An id with an `ok` line and an existing non-empty file is skipped; failed ids are skipped unless `--retry-failed`. One failing document never stops the run. The end prints a summary table by `kind × status`, by `layout`, by `mutation group`, and by `quality_level`.

- [ ] **Step 1: Write the failing tests** (one applicant per kind and format in `tmp_path`, small library)
  - `test_each_format_writes_the_planned_extension` (pdf, scanned pdf, jpg, png).
  - `test_manifest_record_has_all_keys_and_relative_paths`, `test_same_seed_same_wording_choice_and_theme`.
  - `test_fact_check_failure_writes_no_file`, `test_mutation_check_failure_writes_no_file_and_lists_violations`.
  - `test_unverified_resume_is_skipped_unless_include_unverified`.
  - `test_no_wording_status_when_the_library_has_no_eligible_template`.
  - `test_heic_without_pillow_heif_is_skipped_not_crashed`.
  - `test_rerun_skips_ok_and_retry_failed_retries`, `test_half_written_last_manifest_line_is_ignored`.
  - `test_out_of_space_stops_cleanly_with_no_partial_file_and_no_manifest_line` (monkeypatch the write to raise `OSError(errno.ENOSPC)`).
  - `test_low_free_space_aborts_before_writing` (monkeypatch `shutil.disk_usage`).
  - `test_does_not_modify_any_plan_1_2_3_file` (checksums).
- [ ] **Step 2: Run to verify failure.** [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass**, then `python -m pytest tests/synthetic -q` → all green.
- [ ] **Step 5: Stop and report.** Do not commit.

---

### Task 10: Smoke run and notes

**Files:**
- Create: `docs/synthetic-documents.md`

- [ ] **Step 1: Prepare.** Run `python -m training.synthetic.plan_documents`, then `python -m training.synthetic.build_doc_wording --no-ai`. (The owner runs the AI mode separately later; re-running `render_documents` afterwards picks up the new templates. Documents already rendered keep their `wording_id`.)
- [ ] **Step 2: Render a small batch.** `python -m training.synthetic.render_documents --limit 25`. Expect every status `ok`; investigate any `fact_check_failed` or `mutation_check_failed` instead of hiding it. Run again and confirm all 25 are skipped.
- [ ] **Step 3: Check by eye.** Open one file per layout preset (15) and one per format (3) from `data/synthetic/doc_files`, plus two heavy ones. Look for: boxes or odd symbols, text overlapping or off the page, a TOR table that loses rows, a signature that looks like handwriting, anything that looks like an official seal or crest, and a heavy scan or photo that is unreadable. Write one line per finding into the notes file.
- [ ] **Step 4: Write `docs/synthetic-documents.md`:** the document kinds, the mutation catalog with each tag's group, expected verdict, strength, and `scorer_checks_field`; the coverage and effect rules, labeled as construction rules and not scorer output; what the expectation strengths mean for plan 5; the layout presets by split and the signatory and writer holdouts; the manifest keys; how to rerun; and the known limits (the AI wording library is small and checked by rule, scans and photos are made from the same PDF, expected verdicts for `heavy_blur` depend on OCR).
- [ ] **Step 5: Stop and report.** Do not commit.
