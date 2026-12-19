# Synthetic Resume Writer (Provider Loop and Verifier) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn each fictional profile from plan 1 into resume text written by free-tier LLM APIs (Gemini, then OpenRouter, then Groq, failing over automatically), accept only replies a script has verified, and save results so a stopped run can resume.

**Architecture:** Small pure modules (reply parsing, prompt, verifier, span locator) feed a failover pool that wraps one OpenAI-compatible HTTP client. A runner reads `profiles.jsonl`, loops with retries, and appends one line per attempt to `results.jsonl`. Tests inject a fake caller, clock, and sleep, so no automated test touches the network.

**Tech Stack:** Python 3.10+, standard library, `requests`, pytest.

**Spec:** `docs/superpowers/specs/2026-12-01-synthetic-resume-data-design.md` (section 7.2). Plan 2 of 3. It requires plan 1 to be finished first: it reads `profiles.jsonl` (the shape produced by `render_profile`), `catalog.DEGREES`, `catalog.TESDA_CERTIFICATIONS`, and `reference_adapter`. Plan 3 (renderers and supporting documents) comes after.

## Global Constraints

- Code lives in `nlp-service/training/synthetic/`, tests in `nlp-service/tests/synthetic/`. Run every command from `nlp-service/`.
- Provider order is Gemini, then OpenRouter, then Groq. Only the first available provider is used for a call.
- Error handling (exact): 429 rate limit → switch now, short cooldown (use retry-after if given); daily quota used → out until the next day, saved in a state file; 5xx, timeout, network → switch, short cooldown; 401/403 → disable for the run and warn loudly; bad request or refusal → do not switch, count as a failed attempt; failed verification → retry once on the same provider, then the next.
- If all providers are cooling down, wait for the earliest. If all are out for the day, stop cleanly with a summary.
- 1 to 3 workers, a minimum gap between calls per provider, and an optional "rotate the starting provider".
- One line per attempt is appended to `results.jsonl` and flushed. On start, ids that already have a verified result are skipped. Maximum 4 attempts per resume, then it is marked failed.
- The model replies with JSON only, shaped `{"sections": [{"heading": "...", "lines": ["..."]}]}`.
- Facts are compared as exact substrings, normalized for whitespace only. Log the rejection rate per model.
- API keys live in `.env`, never in code or git. Only profiles are sent to an API. This plan never reads `ground_truth.jsonl`.
- Automated tests make no network calls.

## Review Focus

1. Replies with chatter around the JSON, code fences, or truncated JSON must be rejected cleanly, not crash the run. Tested in Task 1.
2. A key must never appear in results, errors, or logs, and a provider with a missing key is skipped with a warning. Tested in Task 6.
3. A run killed mid-write leaves a half line in `results.jsonl`, and the next run must still start. Tested in Task 8.
4. Facts must not be falsely rejected for invisible differences: non-breaking spaces, decomposed accents (ñ), or a lowercase "present". Tested in Task 3.
5. A corrupt state file, or two threads recording at once, must not break the pool. Tested in Task 7.

---

### Task 1: Reply parsing and flattening

**Files:**
- Create: `nlp-service/training/synthetic/reply.py`
- Test: `nlp-service/tests/synthetic/test_reply.py`

**Interfaces:**
- Produces:
```python
class ReplyFormatError(ValueError): ...   # message is "not_json" or "bad_shape"
parse_reply(raw: str) -> list[dict]       # each dict: {"heading": str, "lines": list[str]}
flatten(sections: Sequence[dict]) -> str  # per section: heading, then its lines, joined by "\n"; sections joined by "\n\n"
```
- Rules (pinned): strip Markdown code fences (including ```json); parse the text from the first `{` to the last `}`; require a non-empty `sections` list whose items each have a string `heading` and a list-of-strings `lines`, with at least one line overall.

- [ ] **Step 1: Write the failing tests**
  - `test_fenced_json_parses`, `test_chatter_before_and_after_json_parses`.
  - `test_invalid_json_raises_not_json` (including truncated JSON cut mid-string).
  - `test_missing_sections_key_raises_bad_shape`, `test_non_string_line_raises_bad_shape`, `test_all_empty_lines_raise_bad_shape`.
  - `test_flatten_exact`: `[{"heading": "Skills", "lines": ["A", "B"]}, {"heading": "Education", "lines": ["C"]}]` → `"Skills\nA\nB\n\nEducation\nC"`.
- [ ] **Step 2: Run to verify failure** — `python -m pytest tests/synthetic/test_reply.py -v` → FAIL.
- [ ] **Step 3: Implement** both functions.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `git add nlp-service && git commit -m "feat(synthetic): reply parsing and flattening"`

### Task 2: Prompt

**Files:**
- Create: `nlp-service/training/synthetic/prompts.py`
- Test: `nlp-service/tests/synthetic/test_prompts.py`

**Interfaces:**
- Consumes: the profile dict shape from plan 1's `render_profile` (keys `id`, `person`, `education`, `experience`, `skills`, `certifications`, `extras`, `style`).
- Produces: `SYSTEM_PROMPT: str`, `USER_PROMPT_TEMPLATE: str` (with `{profile_json}` and `{style_json}` placeholders), `build_user_prompt(profile: dict) -> str`.
- Exact copy:
  - `SYSTEM_PROMPT`: `You write realistic resumes for a software test dataset. All people and organizations are fictional. Reply with valid JSON only, in this shape:` followed by a newline and `{"sections": [{"heading": "...", "lines": ["...", "..."]}]}`
  - `USER_PROMPT_TEMPLATE`:
```
Write a resume for the applicant below.

RULES
1. Include every fact in PROFILE exactly as written: names, email, phone,
   schools, degrees, employers, titles, cities, dates, skills, certifications,
   awards. Do not rename, reformat, abbreviate, or omit any of them.
2. Do not add any employer, school, degree, certification, license, skill,
   year, or date that is not in PROFILE.
3. You write only the prose: the objective, the duty descriptions, and the
   wording around the facts.
4. Follow STYLE for section headings, tone, length, and language mix.
5. Typos are allowed only inside your own sentences, never inside a listed fact.
6. If include_personal_details is false, omit that section.

PROFILE:
{profile_json}

STYLE:
{style_json}
```
- `build_user_prompt`: PROFILE is the profile without `id` and `style`, STYLE is `profile["style"]`, both JSON-dumped with `ensure_ascii=False, indent=2`.

- [ ] **Step 1: Write the failing tests**
  - `test_prompt_contains_all_six_rules_and_the_name`.
  - `test_prompt_excludes_id_and_ground_truth_keys`: none of `intended_outcome`, `computed_outcome`, `defects`, `trap_tags`, `in_dictionary`, `qualification_level`, `gaps`, `split`, `layout`, `quality_level`, `alt_job_id`, `background` appear, and the profile `id` value does not appear.
  - `test_style_appears_once_under_style_heading`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): resume prompt`

### Task 3: Verifier, part 1: required facts

**Files:**
- Create: `nlp-service/training/synthetic/verify.py`
- Modify: `nlp-service/tests/synthetic/conftest.py` (add `make_profile(**overrides) -> dict` in the `render_profile` shape, and `clean_sections(profile: dict) -> list[dict]`, a valid reply containing every required fact and nothing invented, plus a heading equal to `style.section_names["skills"]` whose lines are exactly the profile's `written_as` skills)
- Test: `nlp-service/tests/synthetic/test_verify_required.py`

**Interfaces:**
- Produces:
```python
normalize_text(s: str) -> str                       # NFC-normalize, collapse every whitespace run (including non-breaking spaces) to one space, strip
required_facts(profile: dict) -> list[str]
check_required_facts(text: str, facts: Sequence[str]) -> list[str]   # reasons: "missing_fact:<fact>"
```
- `required_facts` pinned: `person.full_name`, `email`, `phone`; education `degree`, `school`, `str(start_year)`, and `str(end_year)` when not null; experience `title`, `employer`, `city`, `start`, and `end` unless it equals `"Present"`; each skill `written_as`; certification `name`, `issuer`, `str(year)`; extra `text`, `str(year)`. When `style.include_personal_details` is true, also `person.birthdate`, `civil_status`, `city`. Comparison is case-sensitive.

- [ ] **Step 1: Write the failing tests**
  - `test_required_facts_for_a_fixture_profile`: set equality with an explicit expected set.
  - `test_present_end_is_not_required`.
  - `test_personal_details_off_drops_birthdate_civil_status_and_city`.
  - `test_each_missing_fact_is_reported`: removing the employer line yields exactly `["missing_fact:<employer>"]`.
  - `test_matching_ignores_only_whitespace_and_unicode_form`: `"Maria  Cristina\u00a0D. Villanueva"` matches `"Maria Cristina D. Villanueva"`; decomposed `"Nin\u0303o"` matches `"Niño"`; `"maria cristina d. villanueva"` does not match.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): verifier required facts`

### Task 4: Verifier, part 2: invented content

**Files:**
- Modify: `nlp-service/training/synthetic/verify.py`, `nlp-service/training/synthetic/reference_adapter.py` (add `dictionary_entries(kind: Literal["skill", "certification"]) -> frozenset[str]`, returning canonical names and accepted aliases from the project's reference data)
- Test: `nlp-service/tests/synthetic/test_verify_invented.py`, and one added test in `test_reference_adapter.py`

**Interfaces:**
- Consumes: `flatten` (Task 1), `catalog.DEGREES`, `catalog.TESDA_CERTIFICATIONS`, `dictionary_entries`.
- Produces: `find_invented(profile: dict, sections: Sequence[dict]) -> list[str]` returning reasons.
- Checks (pinned), all on the flattened text:
  - Years: every `\b(?:19|20)\d{2}\b` not present among the years found in any string value of the profile → `invented_year:<yyyy>`.
  - Emails: any match of `[\w.+-]+@[\w-]+(?:\.[\w-]+)+` other than the profile email → `invented_email:<match>`.
  - Phones: any match of `(?:\+?63|0)9\d{2}[-\s]?\d{3}[-\s]?\d{4}` whose digits differ from the profile phone's digits → `invented_phone:<match>`.
  - Certifications: entries from `dictionary_entries("certification")` plus `TESDA_CERTIFICATIONS`, length 6 or more, found as whole phrases ignoring case, unless the entry is a substring (ignoring case) of a profile certification name → `invented_certification:<entry>`.
  - Degrees: entries from `DEGREES` (all levels), found as whole phrases ignoring case, unless a substring of a profile education degree → `invented_degree:<entry>`.
  - Skills: when `style.section_names["skills"]` is not null, find the section whose heading equals it (ignoring case). If none → `missing_section:skills`. Otherwise split its lines on `,`, `;`, `•`, `|`, strip bullets, numbering, and trailing periods, and every non-empty item must equal a profile `written_as` ignoring case → else `invented_skill:<item>`.
  - Organizations: take runs of 2 or more consecutive capitalized words (allowing `of`, `and`, `&` inside) that contain one of `Hotel, Resort, College, University, Suites, Restaurant, Inn`. A run is fine if some profile school or employer is a substring of the run, or the run is a substring of one. Otherwise → `invented_org:<run>`.

- [ ] **Step 1: Write the failing tests**
  - `test_clean_reply_has_no_invented_content`: `find_invented(p, clean_sections(p)) == []`.
  - One test per reason kind, each asserting the exact reason string: an added year 2015, an added email, a different phone, a TESDA name not in the profile, a degree not in the profile, an extra skills-section item, a missing skills heading, and "Seaside Grand Hotel".
  - `test_profile_employer_inside_a_longer_run_is_allowed`: "Harborview Suites Makati" with employer "Harborview Suites" is not flagged.
  - `test_lowercase_hotel_in_prose_is_not_flagged`: "worked in a hotel" is not flagged.
  - `test_no_skills_heading_in_style_skips_the_skill_check`.
  - In `test_reference_adapter.py`: `test_dictionary_entries_include_canonical_names`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** `dictionary_entries` and `find_invented`.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): verifier invented-content checks`

### Task 5: Span locator and `verify_resume`

**Files:**
- Create: `nlp-service/training/synthetic/spans.py`
- Modify: `nlp-service/training/synthetic/verify.py`
- Test: `nlp-service/tests/synthetic/test_spans.py`

**Interfaces:**
- Consumes: `flatten`, `required_facts`, `check_required_facts`, `find_invented`.
- Produces:
```python
LABELS = ("PERSON", "EDUCATION", "JOB_TITLE", "SKILL", "CERTIFICATION")
locate_spans(text: str, profile: dict) -> list[dict]   # {"start": int, "end": int, "label": str, "text": str}, sorted by start
VerifyResult(ok: bool, text: str, reasons: list[str], spans: list[dict])   # frozen dataclass, in verify.py
verify_resume(profile: dict, sections: Sequence[dict]) -> VerifyResult
```
- Rules (pinned): label sources are PERSON = `person.full_name`; EDUCATION = education `degree` and `school`; JOB_TITLE = experience `title`; SKILL = skill `written_as`; CERTIFICATION = certification `name`. Label every exact, case-sensitive occurrence in the flattened (not normalized) text. Where spans overlap, keep the longer one; no two kept spans overlap. `verify_resume` runs `check_required_facts` then `find_invented`; `ok` means no reasons; `spans` is computed only when `ok`, else `[]`; `text` is always the flattened text.

- [ ] **Step 1: Write the failing tests**
  - `test_every_occurrence_is_labeled`: a name appearing twice gives two PERSON spans.
  - `test_spans_slice_back_to_their_text`: `text[s["start"]:s["end"]] == s["text"]` for all spans.
  - `test_longer_span_wins_overlap`: job title "Front Desk Agent" beats skill "Front Desk"; no overlapping pairs in the output.
  - `test_verify_ok_returns_spans` and `test_verify_failure_returns_reasons_and_no_spans`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): span locator and verify_resume`

### Task 6: Provider config, HTTP client, and error mapping

**Files:**
- Create: `nlp-service/training/synthetic/providers.py`, `nlp-service/training/synthetic/providers.example.json`, `nlp-service/.env.example`
- Modify: `.gitignore` (add `.env` if absent), `nlp-service/requirements.txt` (add `requests` if absent)
- Test: `nlp-service/tests/synthetic/test_providers.py`

**Interfaces:**
- Produces:
```python
class ProviderError(Exception): ...
class RateLimited(ProviderError): retry_after: float | None
class QuotaExhausted(ProviderError): ...
class ServerError(ProviderError): ...
class AuthError(ProviderError): ...
class BadRequest(ProviderError): ...
class ConfigError(ValueError): ...
ProviderSpec(name: str, base_url: str, model: str, api_key_env: str, min_gap_seconds: float)   # frozen dataclass
load_env(path: Path) -> dict[str, str]    # KEY=VALUE lines, ignores blanks and # comments, strips quotes; missing file -> {}
load_providers(path: Path, env: Mapping[str, str]) -> list[ProviderSpec]
classify_http_error(status: int, headers: Mapping[str, str], body: str) -> ProviderError
call_openai_compat(spec: ProviderSpec, api_key: str, system: str, user: str, timeout: float = 60.0) -> str
```
- `providers.example.json` shape: `{"providers": [{name, base_url, model, api_key_env, min_gap_seconds}, ...]}` in the order gemini, openrouter, groq, with `api_key_env` values `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `model` set to `"CHECK_DOCS"`, and `min_gap_seconds` of 6, 4, 3. `.env.example` lists the three variable names with empty values.
- Rules (pinned):
  - `load_providers` skips a provider whose key variable is missing or empty (with a warning), raises `ConfigError` if an enabled provider's model is still `"CHECK_DOCS"` or if none remain.
  - `classify_http_error`: 429 with a body (lowercased) containing `per day`, `perday`, `daily`, or `day limit` → `QuotaExhausted`; other 429 → `RateLimited` with `retry_after` from the `Retry-After` header if numeric (header lookup ignores case), else `None`; 408 and 500 or above → `ServerError`; 401 and 403 → `AuthError`; anything else → `BadRequest`.
  - `call_openai_compat` POSTs to `{base_url}/chat/completions` with a Bearer header and body `{"model", "messages": [system, user], "temperature": 0.8, "max_tokens": 2000}`. A `requests` timeout or connection error → `ServerError`; a non-2xx status → `classify_http_error`; a 2xx with no choices or empty content → `BadRequest`. Error messages never contain the key or the Authorization header.

- [ ] **Step 1: Write the failing tests** (monkeypatch `requests.post` with a fake response; no network)
  - `test_load_env_parses_comments_and_quotes`.
  - `test_load_providers_skips_missing_keys_and_rejects_check_docs`.
  - `test_classify_http_error_table`: one assertion per rule above, including the `Retry-After` header spelled in lowercase.
  - `test_call_returns_message_content` and `test_empty_choices_is_bad_request`.
  - `test_timeout_and_connection_errors_are_server_errors`.
  - `test_key_never_appears_in_error_messages`: a fake `requests.post` raising an exception whose text contains the key yields a `ServerError` whose `str()` does not contain the key.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.** Before relying on the example file, look up each provider's current OpenAI-compatible base URL and a currently available free model in its docs, then copy `providers.example.json` to `providers.json` and fill them in there.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): provider config, client, and error mapping`

### Task 7: Failover pool

**Files:**
- Create: `nlp-service/training/synthetic/failover.py`
- Test: `nlp-service/tests/synthetic/test_failover.py`

**Interfaces:**
- Consumes: `ProviderSpec` and the error classes (Task 6).
- Produces:
```python
class AllProvidersExhausted(RuntimeError): ...
Completion(provider: str, model: str, text: str)   # frozen dataclass
class ProviderPool:
    def __init__(self, specs: Sequence[ProviderSpec], caller: Callable[[ProviderSpec, str, str], str],
                 state_path: Path, clock: Callable[[], float] = time.time,
                 sleep: Callable[[float], None] = time.sleep,
                 cooldown_seconds: float = 30.0, max_wait_seconds: float = 120.0): ...
    def complete(self, system: str, user: str, start_index: int = 0,
                 prefer: str | None = None, exclude: frozenset[str] = frozenset()) -> Completion: ...
    def status(self) -> dict[str, str]   # name -> "available" | "cooling" | "out_today" | "disabled"
```
- Rules (pinned): order is `specs` rotated left by `start_index % len(specs)`. `prefer` (a name) is tried first if available. `exclude` is a preference only: if no non-excluded provider is available, excluded ones are used. For each call, take the first available provider, sleeping first if its `min_gap_seconds` since its last call has not passed, then call `caller`. On `RateLimited` cool that provider until `now + (retry_after or cooldown_seconds)` and move on; on `ServerError` cool for `cooldown_seconds` and move on; on `QuotaExhausted` mark it out until the next UTC midnight (saved to `state_path` as `{"out_until": {name: epoch_seconds}}`, written atomically via a temp file and replace) and move on; on `AuthError` disable it for this run only and print a loud warning; on `BadRequest` re-raise without switching. If none are available: if the earliest cooling provider recovers within `max_wait_seconds`, sleep until then and retry; otherwise raise `AllProvidersExhausted`. Past or unreadable entries in the state file are ignored. Safe to call from 3 threads.

- [ ] **Step 1: Write the failing tests** (fake caller, fake clock, fake sleep that advances the clock)
  - `test_first_provider_used_when_healthy`.
  - `test_rate_limit_switches_and_cools_down`: p1 raises `RateLimited(retry_after=10)`; the call succeeds on p2; 11 seconds later p1 is used again.
  - `test_server_error_cools_down_for_30_seconds`.
  - `test_quota_marks_out_until_next_utc_midnight_and_persists`: a new pool on the same state file still treats p1 as `out_today`.
  - `test_auth_error_disables_for_the_run_only`: a new pool uses that provider again.
  - `test_bad_request_is_raised_without_switching`: p2 is never called.
  - `test_waits_when_earliest_recovery_is_soon` and `test_raises_when_all_out_for_the_day`.
  - `test_min_gap_is_enforced`: the second consecutive call to one provider sleeps for the remaining gap.
  - `test_start_index_rotates_order`, `test_prefer_goes_first`, `test_exclude_is_only_a_preference`.
  - `test_corrupt_state_file_is_ignored`.
  - `test_three_threads_ten_calls_each_all_succeed`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the pool with one lock around state changes and gap bookkeeping, and sleeping outside the lock.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(synthetic): provider failover pool`

### Task 8: Runner and CLI

**Files:**
- Create: `nlp-service/training/synthetic/generate_resumes.py`
- Modify: `nlp-service/training/synthetic/jsonl.py`
- Test: `nlp-service/tests/synthetic/test_generate_resumes.py`, and one added test in `test_jsonl.py` (`test_read_jsonl_tolerant_skips_only_a_broken_final_line`)

**Interfaces:**
- Consumes: everything above and `read_jsonl` from plan 1 (for `profiles.jsonl`).
- Produces:
```python
append_jsonl(path: Path, row: dict) -> None          # in jsonl.py: UTF-8, "\n", flushed
read_jsonl_tolerant(path: Path) -> list[dict]       # in jsonl.py: like read_jsonl but skips an unparsable final line; missing file -> []
RunSummary(attempted: int, verified: int, failed_final: int, skipped: int,
           stopped_early: bool, per_model: dict[str, dict[str, int]])   # frozen dataclass
generate_resumes(profiles_path: Path, results_path: Path, pool: ProviderPool, workers: int = 1,
                 limit: int | None = None, rotate_start: bool = False,
                 retry_failed: bool = False, max_attempts: int = 4) -> RunSummary
summarize(results_path: Path) -> dict[str, dict[str, float]]   # key "provider/model": attempts, verified, rejected, errors, rejection_rate
main(argv: list[str] | None = None) -> int   # --profiles, --results, --providers, --workers (1-3, default 1), --limit, --rotate-start, --retry-failed
```
- Result row keys (pinned): `id`, `attempt`, `provider`, `model`, `status`, `reasons`, `raw`, `text`, `spans`, `ts`. `status` is `verified`, `rejected` (parse or verification failure; `reasons` holds `reply_format:<code>` or the verifier's reasons), `error` (a `BadRequest`), or `failed_final` (written once after the last attempt, with `provider` and `model` null). Rows reference the profile by `id`; the profile and ground truth stay in their own files.
- Behavior (pinned):
  - Attempts per profile: attempt 1 uses `pool.complete(start_index=s)`; attempt 2 repeats with `prefer=` the provider that answered attempt 1; attempt 3 uses `exclude=frozenset({that provider})`; attempt 4 prefers attempt 3's provider. Each LLM reply or `BadRequest` counts as an attempt; provider-level failover inside the pool does not. `s` is the profile's position when `rotate_start` is set, else 0.
  - Skip ids whose latest row is `verified` or `failed_final` (a `failed_final` id is reprocessed when `retry_failed` is set). Attempt numbers restart on every run.
  - On `AllProvidersExhausted`: finish in-flight work, write no row for the unfinished id, return with `stopped_early=True`.
  - Results are read with `read_jsonl_tolerant`, which ignores a final line that is not valid JSON. Every row is appended and flushed under a lock.
  - `main` loads `.env` and `providers.json` (from `--providers`, default `training/synthetic/providers.json`), builds the caller by binding each provider's key from the environment into `call_openai_compat`, builds the pool with state file `data/synthetic/provider_state.json`, runs, then prints the `summarize` table (rejection rate per `provider/model`). Defaults: `--profiles data/synthetic/profiles.jsonl`, `--results data/synthetic/results.jsonl`.

- [ ] **Step 1: Write the failing tests** (a scripted fake caller; no network)
  - `test_verified_resume_is_saved_with_spans`.
  - `test_rejected_reply_retries_same_provider_then_next`: provider sequence p1, p1, p2; rows `rejected`, `rejected`, `verified`.
  - `test_failed_final_after_four_attempts_and_run_continues_to_the_next_id`.
  - `test_rerun_skips_verified_and_failed_ids` and `test_retry_failed_reprocesses_only_failed_final`.
  - `test_stops_cleanly_when_all_providers_exhausted`: `stopped_early` is True, earlier rows are kept, no row for the unfinished id.
  - `test_truncated_last_line_in_results_is_ignored`.
  - `test_three_workers_process_each_id_once`.
  - `test_rotate_start_uses_every_provider_first_at_least_once` (6 profiles, 3 providers).
  - `test_summary_reports_rejection_rate_per_model`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the runner, `summarize`, and `main`.
- [ ] **Step 4: Run all tests** — `python -m pytest tests/synthetic -v` → all pass. Then the manual check with real keys in `.env`: `python -m training.synthetic.generate_resumes --limit 3` → prints the summary table, and `data/synthetic/results.jsonl` has rows for 3 ids, ending in `verified` or `failed_final`. Read one verified `text` yourself.
- [ ] **Step 5: Commit** — `feat(synthetic): resume writer runner and CLI`
