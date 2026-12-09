# Synthetic Profile Generator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate `profiles.jsonl` and `ground_truth.jsonl` for a few hundred fictional hospitality applicants, balanced across the four screening outcomes, with ground truth derived from profile attributes.

**Architecture:** A pure-Python package in the NLP service's training folder. A catalog of jobs and fictional data feeds a sampler that builds an `Applicant`, confirms that an independent attribute-based function returns the target outcome, then writes two records: a formatted profile (what a writer LLM will see) and a separate ground-truth record. Nothing here calls an API or the scorer.

**Tech Stack:** Python 3.10+, standard library (`dataclasses`, `random`, `json`, `datetime`, `re`), pytest.

**Spec:** `docs/superpowers/specs/2026-12-01-synthetic-resume-data-design.md` (section 7.1, plus the split rules in section 8). This is plan 1 of 3. Plan 2: provider loop and verifier. Plan 3: renderers and supporting documents. Both need this plan's output files.

## Global Constraints

- Code lives in `nlp-service/training/synthetic/`, tests in `nlp-service/tests/synthetic/`. Run every command from `nlp-service/`.
- Outcome strings (exact): `PERFECT_FOR_THE_JOB`, `FIT_FOR_OTHER_JOB`, `NOT_FITTED_TO_JOB`, `INVALID_CREDENTIAL`.
- Writes `profiles.jsonl` (what the LLM sees) and `ground_truth.jsonl` (never sent to any API), deterministic from a seed.
- Only fictional profiles are ever sent to an API: fictional Filipino names, `@example.com` emails, invented schools and employers.
- Facts are pre-formatted by the script (names, dates, phones). The model never reformats a fact.
- Qualification ground truth is set by construction from the profile and the job requirements. It does not call the scorer's code.
- About 300 resumes (default `--n 300`).
- Role families: `front_office`, `fb_service`, `kitchen`, `housekeeping`, `admin_hr`, `engineering`, `security`.
- In-dictionary flags come from the project's `skills.json`, reached only through the adapter in Task 2.
- All date logic uses the reference date 2026-12-01.
- JSONL files: UTF-8, `\n` newlines, `ensure_ascii=False`.

## Review Focus

1. Same seed under different `PYTHONHASHSEED` values must give byte-identical files (no iteration over sets). Tested in Task 9.
2. Names, emails, and ids must be unique across 300 profiles, and `n` of 0, 1, 2, 3, or any number not divisible by 4 must work. Tested in Task 9.
3. No ground-truth field may leak into `profiles.jsonl`. Tested in Task 8.
4. Timelines must be possible: no job before age 16, no end before start, no date after the reference date unless the `future_dated_entry` defect was injected on purpose. Tested in Task 6.
5. Non-ASCII names (ñ) and Windows newlines must survive. Tested in Task 1.

---

### Task 1: Models and JSONL I/O

**Files:**
- Create: `nlp-service/training/__init__.py` (only if missing), `nlp-service/training/synthetic/__init__.py`, `nlp-service/training/synthetic/models.py`, `nlp-service/training/synthetic/jsonl.py`
- Test: `nlp-service/tests/synthetic/test_jsonl.py`

**Interfaces:**
- Produces, in `models.py` (all `@dataclass(frozen=True)` except the alias):
```python
Outcome = Literal["PERFECT_FOR_THE_JOB", "FIT_FOR_OTHER_JOB", "NOT_FITTED_TO_JOB", "INVALID_CREDENTIAL"]
Job(job_id: str, title: str, role_family: str, required_skills: tuple[str, ...],
    min_education: str, min_experience_years: float, required_certifications: tuple[str, ...])
Education(degree: str, school: str, level: str, start_year: int, end_year: int | None, status: str)  # status: "graduated" | "undergraduate"
Experience(title: str, employer: str, city: str, role_family: str, start: date, end: date | None, duty_hints: tuple[str, ...])  # end None = present; role_family "other" for unrelated work
SkillItem(canonical: str, written_as: str, in_dictionary: bool)
Certification(name: str, issuer: str, year: int)
Extra(kind: str, text: str, year: int)  # kind: "award" | "project"
Applicant(applicant_id: str, background: str, first_name: str, middle_name: str, last_name: str,
          email: str, phone: str, city: str, birthdate: date, civil_status: str,
          education: tuple[Education, ...], experience: tuple[Experience, ...],
          skills: tuple[SkillItem, ...], certifications: tuple[Certification, ...], extras: tuple[Extra, ...])
Style(section_names: dict[str, str | None], tone: str, length: str, language_mix: str,
      include_objective: bool, include_personal_details: bool, typo_level: str, date_format: str, name_format: str)
RenderingPlan(split: str, layout: str, file_format: str, file_extension: str, quality_level: str)
Gaps(skill_gap: int, edu_gap: int, exp_gap_years: float, cert_gap: int)
```
- Produces, in `jsonl.py`: `write_jsonl(path: Path, rows: Iterable[dict]) -> int` (returns the row count, creates parent folders) and `read_jsonl(path: Path) -> list[dict]`.

- [ ] **Step 1: Write the failing tests**

```python
def test_roundtrip_keeps_non_ascii_names(tmp_path):
    p = tmp_path / "a.jsonl"
    assert write_jsonl(p, [{"name": "Niño Peña"}]) == 1
    assert read_jsonl(p) == [{"name": "Niño Peña"}]
    assert "Niño".encode("utf-8") in p.read_bytes()

def test_uses_unix_newlines(tmp_path):
    p = tmp_path / "a.jsonl"
    write_jsonl(p, [{"a": 1}, {"a": 2}])
    assert b"\r\n" not in p.read_bytes()

def test_empty_rows_write_an_empty_file(tmp_path):
    p = tmp_path / "x" / "a.jsonl"
    assert write_jsonl(p, []) == 0 and p.read_bytes() == b""
```
- [ ] **Step 2: Run to verify failure** — `python -m pytest tests/synthetic/test_jsonl.py -v` → FAIL (module not found).
- [ ] **Step 3: Implement** `models.py` exactly as the Interfaces block and `jsonl.py` (open with `encoding="utf-8", newline="\n"`, `json.dumps(..., ensure_ascii=False)`). Confirm pytest is installed in the NLP venv; if not, install it and add it to a `requirements-dev.txt`.
- [ ] **Step 4: Run to verify pass** — same command → 3 passed.
- [ ] **Step 5: Commit** — `git add nlp-service && git commit -m "feat(synthetic): models and jsonl io"`

### Task 2: Dictionary adapter

**Files:**
- Create: `nlp-service/training/synthetic/reference_adapter.py`
- Test: `nlp-service/tests/synthetic/test_reference_adapter.py`

**Interfaces:**
- Produces: `is_in_dictionary(kind: Literal["skill", "certification"], name: str) -> bool` and `canonical_skills() -> frozenset[str]`.
- Consumes: the NLP service's reference data. Read `app/services/profile_builder.py:33-38` (it calls `reference_data.classify_items`) and `app/data/skills.json` first, then wrap the existing classifier. Do not copy the dictionary and do not edit reference data.

- [ ] **Step 1: Write the failing tests**
```python
def test_known_skill_is_recognized():
    name = sorted(canonical_skills())[0]
    assert is_in_dictionary("skill", name) is True

def test_nonsense_skill_is_not_recognized():
    assert is_in_dictionary("skill", "Zorbulating Quantum Llamas") is False

def test_canonical_skills_is_loaded():
    assert len(canonical_skills()) >= 90
```
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement both functions** by delegating to the existing classifier. A name counts as in the dictionary when it is RECOGNIZED (canonical or accepted alias).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): reference dictionary adapter`

### Task 3: Catalog

**Files:**
- Create: `nlp-service/training/synthetic/catalog.py`
- Test: `nlp-service/tests/synthetic/test_catalog.py`

**Interfaces:**
- Consumes: `Job`, `Outcome` (Task 1); `is_in_dictionary` (Task 2).
- Produces constants in `catalog.py`: `REFERENCE_DATE = date(2026, 12, 1)`, `OUTCOMES: tuple[Outcome, ...]` (the four, in the order listed in Global Constraints), `EDU_RANK = {"none": 0, "senior_high_school": 1, "vocational": 2, "associate": 3, "bachelors": 4}`, `ROLE_FAMILIES`, `JOBS: tuple[Job, ...]`, `BackgroundSpec(education_level: str, years_min: float, years_max: float, related_experience: bool)`, `BACKGROUNDS: dict[str, BackgroundSpec]`, `QUIRKS = ("employment_gap", "job_hopping", "overseas_experience", "unrecognized_skills")`, `DEFECT_KINDS = ("malformed_phone", "malformed_email", "overlapping_jobs", "future_dated_entry")`, `SKILL_VARIANTS: dict[str, tuple[str, ...]]`, `UNRECOGNIZED_SKILL_POOL`, `CERT_LIKE_DUTIES`, `OVERSEAS_EMPLOYERS`, `DEGREES: dict[str, tuple[str, ...]]` (by education level), `TESDA_CERTIFICATIONS`, `FIRST_NAMES`, `MIDDLE_NAMES`, `LAST_NAMES`, `CITIES`, `SCHOOLS`, `EMPLOYERS`, `SECTION_NAME_OPTIONS`, `HELD_OUT_STYLE = ("padded", "medium")` (tone, typo_level), `FORMAT_WEIGHTS = {"native_pdf": 0.40, "docx": 0.25, "scanned_pdf": 0.15, "phone_photo": 0.20}`, `TRAIN_LAYOUTS` (5: single_column, two_column_sidebar, table_experience, dense_compact, docx_textboxes), `DEV_LAYOUTS` (1: header_banner), `TEST_LAYOUTS` (2: timeline, photo_placeholder), `DOCX_ONLY_LAYOUTS = frozenset({"docx_textboxes"})`.
- Backgrounds (values pinned):

| background | education_level | years | related |
|---|---|---|---|
| senior_high_school_grad | senior_high_school | 0–3 | yes |
| tesda_only | vocational | 0–4 | yes |
| hrm_or_tourism_degree | bachelors | 0–6 | yes |
| unrelated_degree | bachelors | 0–5 | no |
| undergraduate | bachelors (status undergraduate, counts as rank 0) | 0–3 | yes |
| fresh_grad | bachelors | 0–0 | yes |
| supervisor | associate | 4–10 | yes |
| career_shifter | bachelors | 3–8 | no |

- [ ] **Step 1: Write the failing tests** (names and assertions)
  - `test_two_jobs_per_role_family`: `{j.role_family for j in JOBS} == set(ROLE_FAMILIES)` and each family has at least 2 jobs.
  - `test_job_fields_are_valid`: unique `job_id`s; `min_education in EDU_RANK`; 3 to 5 required skills; `min_experience_years >= 0`; at least one job needs 1 or more years.
  - `test_required_skills_are_in_dictionary`: every required skill passes `is_in_dictionary("skill", s)`.
  - `test_every_required_skill_has_a_nondictionary_variant`: for each required skill, `SKILL_VARIANTS[s]` has at least one wording where `is_in_dictionary` is False.
  - `test_unrecognized_pool_is_not_in_dictionary`: pool has at least 12 entries, all not in the dictionary.
  - `test_name_pools_support_300_unique`: at least 40 first names, 20 middle names, 40 surnames, and at least 3 first names or surnames contain ñ.
  - `test_layout_pools_are_disjoint_5_1_2`.
  - `test_backgrounds_match_the_table_above` and `test_format_weights_sum_to_one`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Fill in `catalog.py`.** Job titles, skill choices, and data values are yours, within these rules: 2 or more jobs per family, a junior and a senior job in each, required certifications drawn from real TESDA qualifications (for example Front Office Services NC II, Food and Beverage Services NC II, Cookery NC II, Housekeeping NC II, Security Services NC II) where a family has one, all schools and employers invented (no real hotel chains), `OVERSEAS_EMPLOYERS` invented cruise or hotel names abroad.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): catalog of jobs and fictional data`

### Task 4: Formatting helpers

**Files:**
- Create: `nlp-service/training/synthetic/formatting.py`
- Test: `nlp-service/tests/synthetic/test_formatting.py`

**Interfaces:**
- Consumes: `random.Random`.
- Produces:
```python
format_date(d: date | None, fmt: str) -> str   # fmt in "mon_yyyy" | "month_yyyy" | "mm_yyyy" | "iso"; None -> "Present"
format_name(first: str, middle: str, last: str, fmt: str) -> str  # fmt in "first_mi_last" | "first_middle_last" | "last_comma_first_mi" | "first_last"
make_email(first: str, last: str, rng: random.Random) -> str      # always ends "@example.com"
make_phone(rng: random.Random) -> str                              # "09XX-555-XXXX"
break_phone(phone: str, rng: random.Random) -> str
break_email(email: str, rng: random.Random) -> str
is_valid_phone(s: str) -> bool   # ^09\d{2}-\d{3}-\d{4}$
is_valid_email(s: str) -> bool   # ^[\w.+-]+@[\w-]+\.[\w.]+$
```

- [ ] **Step 1: Write the failing tests**
```python
def test_format_date_variants():
    d = date(2021, 2, 1)
    assert [format_date(d, f) for f in ("mon_yyyy", "month_yyyy", "mm_yyyy", "iso")] == \
        ["Feb 2021", "February 2021", "02/2021", "2021-02"]
    assert format_date(None, "iso") == "Present"

def test_format_name_variants():
    got = [format_name("Maria Cristina", "Dizon", "Villanueva", f) for f in
           ("first_mi_last", "first_middle_last", "last_comma_first_mi", "first_last")]
    assert got == ["Maria Cristina D. Villanueva", "Maria Cristina Dizon Villanueva",
                   "Villanueva, Maria Cristina D.", "Maria Cristina Villanueva"]

def test_made_values_are_valid_and_broken_values_are_not():
    for seed in range(50):
        rng = random.Random(seed)
        assert is_valid_phone(make_phone(rng)) and is_valid_email(make_email("Ana", "Cruz", rng))
        assert not is_valid_phone(break_phone(make_phone(rng), rng))
        assert not is_valid_email(break_email(make_email("Ana", "Cruz", rng), rng))
        assert make_email("Niño", "Peña", rng).isascii()
```
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.** Strip accents or spaces for emails (`ana.cruz@example.com` style); keep the original name text unchanged elsewhere.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): formatting helpers`

### Task 5: Qualification by construction, defects, and the written method

**Files:**
- Create: `nlp-service/training/synthetic/qualification.py`, `docs/synthetic-ground-truth.md`, `nlp-service/tests/synthetic/conftest.py` (provides `make_applicant(**overrides) -> Applicant` and `make_job(**overrides) -> Job` with fully qualified defaults)
- Test: `nlp-service/tests/synthetic/test_qualification.py`

**Interfaces:**
- Consumes: models (Task 1), `EDU_RANK` (Task 3), `is_valid_phone`, `is_valid_email` (Task 4).
- Produces:
```python
total_experience_years(experience: Sequence[Experience], reference_date: date) -> float  # merges overlaps; end None = reference_date; 365.25 days/year
compute_gaps(applicant: Applicant, job: Job, reference_date: date) -> Gaps
qualification_level(gaps: Gaps) -> int   # 0-3
find_defects(applicant: Applicant, reference_date: date) -> tuple[str, ...]  # sorted subset of DEFECT_KINDS
decide_outcome(applicant: Applicant, applied_job: Job, open_jobs: Sequence[Job], reference_date: date) -> Outcome
```
- Rules (pinned; copy them into `docs/synthetic-ground-truth.md`):
  - `skill_gap`: required skills whose canonical name is not among the applicant's `SkillItem.canonical`.
  - `edu_gap`: `max(0, rank(job.min_education) - applicant_rank)`, where `applicant_rank` is the highest `EDU_RANK` of education entries with status `graduated` (0 if none).
  - `exp_gap_years`: `max(0, min_experience_years - years)`, counting only experience whose `role_family` equals the job's.
  - `cert_gap`: required certifications not among the applicant's certification names.
  - Level 3: no failing category. Level 2: exactly one failing category and it is minor (`skill_gap == 1`, `edu_gap == 1`, `exp_gap_years <= 1.0`, or `cert_gap == 1`). Level 1: one major failing category, or exactly two failing. Level 0: three or more failing.
  - Defects: `malformed_phone`, `malformed_email`; `overlapping_jobs` (two periods overlap by more than 60 days); `future_dated_entry` (any experience date, education `end_year`, certification year, or extra year after the reference date).
  - Outcome order: any defect → `INVALID_CREDENTIAL`; else applied job level 3 → `PERFECT_FOR_THE_JOB`; else any other open job at level 3 → `FIT_FOR_OTHER_JOB`; else `NOT_FITTED_TO_JOB`.

- [ ] **Step 1: Write the failing tests**
  - `test_total_experience_merges_overlap`: Jan 2020–Jan 2021 plus Jul 2020–Jul 2021 → 1.5 years (±0.05).
  - `test_present_end_uses_reference_date`.
  - `test_gaps_count_only_same_family_experience`: 5 years in `"other"` gives `exp_gap_years == job.min_experience_years`.
  - `test_level_boundaries`: `Gaps(0,0,0,0)`→3; `Gaps(1,0,0,0)`→2; `Gaps(0,0,1.0,0)`→2; `Gaps(0,0,1.5,0)`→1; `Gaps(2,0,0,0)`→1; `Gaps(1,1,0,0)`→1; `Gaps(1,1,1,0)`→0.
  - `test_find_defects_each_kind`: one case per defect kind, plus a clean applicant → `()`.
  - `test_decide_outcome_order`: a fully qualified applicant with a bad phone → `INVALID_CREDENTIAL`; clean and qualified → `PERFECT_FOR_THE_JOB`; fails the applied job but fully meets another → `FIT_FOR_OTHER_JOB`; otherwise `NOT_FITTED_TO_JOB`.
  - `test_ground_truth_doc_lists_all_outcomes`: the markdown file (at `Path(__file__).parents[3] / "docs" / "synthetic-ground-truth.md"`) contains each of the four outcome strings.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement the five functions** per the rules, and write `docs/synthetic-ground-truth.md` stating the rules and that the scorer's code is not used.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service docs && git commit -m "feat(synthetic): qualification by construction and defect detection"`

### Task 6: Applicant sampler

**Files:**
- Create: `nlp-service/training/synthetic/sampler.py`
- Test: `nlp-service/tests/synthetic/test_sampler.py`

**Interfaces:**
- Consumes: catalog (Task 3), formatting (Task 4), qualification (Task 5), models (Task 1).
- Produces:
```python
class SamplingError(RuntimeError): ...
compatible_backgrounds(job: Job, target: Outcome) -> tuple[str, ...]   # backgrounds that can reach the target for this job
sample_applicant(rng: random.Random, applicant_id: str, applied_job: Job, target: Outcome,
                 background: str, quirks: tuple[str, ...] = ()) -> Applicant
```
- Behavior (pinned): build a candidate for the target, then accept it only if `decide_outcome` equals the target; retry with fresh draws up to 50 times, then raise `SamplingError`.
  - `compatible_backgrounds`: for PERFECT and INVALID_CREDENTIAL, the background's education rank (0 for `undergraduate`) is at least the job's `min_education` rank and its effective years (`years_max` if `related_experience`, else 0) is at least `min_experience_years`; for FIT_FOR_OTHER_JOB, the same test passes for at least one other job in `JOBS`; for NOT_FITTED, all eight backgrounds.
  - PERFECT: meets every requirement of the applied job.
  - FIT_FOR_OTHER_JOB: fully meets a different job from `JOBS` and fails the applied job.
  - NOT_FITTED: fails at least two categories for the applied job and fully meets no job.
  - INVALID_CREDENTIAL: a qualified candidate with exactly one injected defect from `DEFECT_KINDS`.
  - `written_as` is the canonical name about 60% of the time, otherwise a wording from `SKILL_VARIANTS`; `in_dictionary` is `is_in_dictionary("skill", written_as)`.
  - Quirks: `employment_gap` (a gap of 12 or more months between two jobs), `job_hopping` (3 or more jobs, each under 12 months), `overseas_experience` (an employer from `OVERSEAS_EMPLOYERS`), `unrecognized_skills` (1 to 3 items from `UNRECOGNIZED_SKILL_POOL`, `in_dictionary=False`). Quirks are not defects and must not change the outcome.
  - Some applicants get an award or project with a year in `extras`, and some duty hints come from `CERT_LIKE_DUTIES`.

- [ ] **Step 1: Write the failing tests**
  - `test_each_target_is_reached`: for each of the four outcomes, 5 seeds, every job in `JOBS` that has a compatible background → `decide_outcome(...) == target`.
  - `test_sampled_timelines_are_possible`: over 200 samples without the `future_dated_entry` defect, every experience starts at least 16 years after birth, ends no earlier than it starts, and no date is after `REFERENCE_DATE`.
  - `test_each_quirk_is_present`: one assertion per quirk, as described above, and the target is still reached.
  - `test_impossible_combination_raises`: `fresh_grad` with `PERFECT_FOR_THE_JOB` on a job needing 1 or more years raises `SamplingError`, and `compatible_backgrounds` excludes it.
  - `test_same_rng_same_applicant`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the two functions. Keep internal helpers private; only the interface above is relied on by later tasks.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): applicant sampler with outcome check`

### Task 7: Style, split, and rendering assignments

**Files:**
- Create: `nlp-service/training/synthetic/plans.py`
- Test: `nlp-service/tests/synthetic/test_plans.py`

**Interfaces:**
- Consumes: catalog (Task 3), `Style`, `RenderingPlan` (Task 1).
- Produces:
```python
assign_splits(n: int, rng: random.Random) -> list[str]   # "train" | "dev" | "test"; dev = round(0.1*n), test = round(0.2*n)
sample_style(rng: random.Random, split: str) -> Style
assign_rendering(rng: random.Random, split: str) -> RenderingPlan
```
- Rules (pinned): layout comes from the split's pool (train/dev/test layouts), and `docx_textboxes` is only used with `file_format == "docx"`. `file_format` follows `FORMAT_WEIGHTS`. Extensions: native_pdf → `pdf`, docx → `docx`, scanned_pdf → `pdf`, phone_photo → `jpg` (70%), `png` (20%), `heic` (10%). Quality: native_pdf and docx → `clean`; scanned_pdf → clean/mild/medium/heavy; phone_photo → mild/medium/heavy. The style combination `HELD_OUT_STYLE` appears only in the test split. `section_names` has keys `experience`, `education`, `skills`, `certifications`, `personal_details` (options in `SECTION_NAME_OPTIONS[key]`), and `section_names["experience"]` is `None` about 10% of the time. Value sets: tone `polished|average|plain|padded`; length `short|one_page|two_page`; language_mix `english|filipino_english`; typo_level `none|low|medium`; date_format `mon_yyyy|month_yyyy|mm_yyyy|iso`; name_format as in Task 4.

- [ ] **Step 1: Write the failing tests**
  - `test_split_counts`: `n=300` → 210/30/60; `n=0` → `[]`; `n=3` → length 3.
  - `test_layouts_never_cross_splits`: 500 draws per split; used layouts never intersect across splits.
  - `test_docx_textboxes_only_with_docx`.
  - `test_format_mix_is_close_to_weights`: 5000 draws, each share within ±0.03.
  - `test_heic_is_only_a_phone_photo_extension`.
  - `test_held_out_style_only_in_test`: 300 train/dev styles never match `HELD_OUT_STYLE`; 100 test styles include it at least once.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): style, split, and rendering assignment`

### Task 8: Profile and ground-truth records

**Files:**
- Create: `nlp-service/training/synthetic/records.py`
- Test: `nlp-service/tests/synthetic/test_records.py`

**Interfaces:**
- Consumes: models, `format_date`, `format_name`, `compute_gaps`, `qualification_level`, `find_defects`, `decide_outcome`.
- Produces:
```python
render_profile(applicant: Applicant, style: Style) -> dict
compute_trap_tags(applicant: Applicant, applied_job: Job, style: Style) -> tuple[str, ...]
build_ground_truth(applicant: Applicant, applied_job: Job, target: Outcome, style: Style,
                   plan: RenderingPlan, open_jobs: Sequence[Job], quirks: tuple[str, ...]) -> dict
```
- `render_profile` keys: `id`, `person` (`full_name` per `style.name_format`, `email`, `phone`, `city`, `birthdate` as "March 14, 1999", `civil_status`), `education`, `experience` (dates per `style.date_format`), `skills` (`name` = canonical, `written_as`), `certifications`, `extras`, `style`. The phone and email are included as stored, malformed ones too.
- `build_ground_truth` keys: `id`, `applied_job_id`, `intended_outcome`, `computed_outcome`, `qualification_level`, `gaps`, `defects`, `trap_tags`, `quirks`, `background`, `alt_job_id` (the job fully met for `FIT_FOR_OTHER_JOB`, else null), `experience_iso` (`start` "YYYY-MM", `end` "YYYY-MM" or "present", `role_family`), `skills` (`canonical`, `written_as`, `in_dictionary`), `document_plan: null`, `writer_model: null`, `rendering` (the `RenderingPlan` fields).
- Trap tags: `award_with_date`, `certificate_like_duty`, `alias_skill_wording` (any `written_as != canonical`), `nondictionary_skill_wording` (a required skill whose `in_dictionary` is False), `missing_required_cert`, `malformed_phone`, `malformed_email`, `no_experience_heading`.

- [ ] **Step 1: Write the failing tests**
  - `test_profile_has_no_ground_truth_keys`: walking the whole dict, none of these keys appear: `intended_outcome`, `computed_outcome`, `defects`, `trap_tags`, `in_dictionary`, `qualification_level`, `gaps`, `split`, `layout`, `quality_level`, `alt_job_id`, `background`.
  - `test_profile_uses_style_formats`: a style with `date_format="mm_yyyy"` and `name_format="last_comma_first_mi"` shows those formats.
  - `test_ground_truth_dates_are_iso_and_present_is_lowercase`.
  - `test_trap_tags_each_kind`: one case per tag.
  - `test_ground_truth_outcome_fields_agree`: `intended_outcome == computed_outcome` for a sampled applicant, and `quirks` equals the tuple passed in.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): profile and ground-truth records`

### Task 9: Dataset builder and CLI

**Files:**
- Create: `nlp-service/training/synthetic/generate_profiles.py`
- Modify: `.gitignore` (add `nlp-service/data/synthetic/`, since the output is regenerable from the seed)
- Test: `nlp-service/tests/synthetic/test_generate_profiles.py`

**Interfaces:**
- Consumes: everything above.
- Produces:
```python
generate_profiles(n: int, seed: int, out_dir: Path) -> dict   # {"n": int, "outcomes": {outcome: count}}
main(argv: list[str] | None = None) -> int   # --n (default 300), --seed (default 42), --out (default data/synthetic)
```
- Behavior (pinned): outcomes rotate in the order of `OUTCOMES` so counts differ by at most 1; jobs rotate through `JOBS`; backgrounds rotate through `compatible_backgrounds`; each quirk is applied with probability 0.25; ids are `app_0001` and up; the quirks drawn for each applicant are passed to both `sample_applicant` and `build_ground_truth`; the two files list the same ids in the same order; one `random.Random(seed)` drives everything, with sorted (never set) iteration.

- [ ] **Step 1: Write the failing tests**
  - `test_two_files_same_ids_same_order` (n=40).
  - `test_outcomes_are_balanced`: n=300 → 75 each; n=10 → counts differ by at most 1.
  - `test_ground_truth_agrees_with_decide_outcome` (n=100).
  - `test_names_emails_and_ids_are_unique` (n=300).
  - `test_same_seed_same_bytes_across_hash_seeds`: run the CLI in two subprocesses with `PYTHONHASHSEED=1` and `PYTHONHASHSEED=2`; both output files are byte-identical.
  - `test_edge_sizes`: n=0 writes two empty files; n=1, 2, 3 succeed.
  - `test_full_run_covers_everything`: n=300 uses all 8 backgrounds, all 7 role families, all 4 quirks, and all 3 splits.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the builder and CLI.
- [ ] **Step 4: Run all tests** — `python -m pytest tests/synthetic -v` → all pass. Then `python -m training.synthetic.generate_profiles --n 300 --seed 42 --out data/synthetic` → both files have 300 lines, and the first line of each parses as JSON.
- [ ] **Step 5: Commit** — `feat(synthetic): profile and ground-truth generator CLI`
