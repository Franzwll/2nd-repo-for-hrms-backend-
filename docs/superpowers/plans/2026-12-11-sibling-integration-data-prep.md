# Sibling Integration Data Prep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export clean, validated HR master data (departments, positions, salary grades, employees) from live `hotel_hr` for the sibling internal system, with a canonical schema snapshot and rejected-rows report — no in-place DB edits.

**Architecture:** A pure export/validation service (`App\Services\Integration\IntegrationExportService`) transforms Eloquent rows into allowlisted assoc-array datasets with canonical-status and FK checks; a thin artisan command (`integration:export-master-data`) reads the four `App\Models\*` tables, calls the service, and writes CSV+JSON+manifest+reports. Docs tasks archive the 62 SQL dumps and publish the sibling contract. Phase 2 API work is designed in the spec only — no endpoint code here.

**Tech Stack:** PHP ^8.2, Laravel 11/12, Eloquent (`App\Models\Employee|Department|Position|SalaryGrade`), PHPUnit (`backend-laravel/tests/Unit`, `backend-laravel/tests/Feature`), MySQL `hotel_hr` (read-only in this plan).

**Spec:** `docs/superpowers/specs/2026-12-11-sibling-integration-data-prep-design.md`

## Global Constraints

- HRMS is master; sibling reads only. No sibling DB access, no cross-writes, no new endpoints in Phase 1.
- Source = live `hotel_hr` at a frozen point-in-time, read-only, from an isolated worktree. Freeze timestamp goes in the manifest.
- Employee inclusion: `status ∈ Active|On Leave` AND not soft-deleted. All other employees are excluded and counted, never silently dropped.
- Export field allowlists below are exact. `monthly_rate`, personal contacts (`personal_email`, phone, address), gov IDs (`sss_number`, `philhealth_number`, `pagibig_number`, `tin_number`), and JSON columns (`emergency_contacts_json`, `schedule_json`, `benefits_json`) never appear in any output file.
- Canonical employee status: `Active|On Leave|Resigned|Terminated|Retired`; employment_type: `Regular|Contractual|Probationary`. Non-canonical values → rejected row with reason, never coerced.
- Gate failures ship with a rejected-rows report (`docs/integration/exports/<date>/rejected-rows.csv`); nothing is altered in source.
- Join key for sibling: `employee_id`. Custom PK names (`employee_id`, `position_id`, `department_id`, `salary_grade_id`) preserved verbatim.
- Canonical models: `App\Models\*` only. Exports read DB only — never `frontend/src/data/*` mock data.
- All work on an isolated branch/worktree (tree is dirty with unrelated changes). Dumps move via `git mv` to repo-root `database/archive/`, preserving subpaths; never delete, never touch `backend-laravel/database/migrations|seeders`.

## File Structure

- Create: `backend-laravel/app/Services/Integration/IntegrationExportService.php` — pure transform + validation (no DB, no IO). One responsibility: rows in → clean dataset + rejected list + validation issues out.
- Create: `backend-laravel/app/Console/Commands/ExportMasterData.php` — `integration:export-master-data {--out=}`; reads models, calls service, writes files. Only IO layer.
- Create: `backend-laravel/tests/Unit/Integration/IntegrationExportServiceTest.php` — service behavior with plain arrays.
- Create: `backend-laravel/tests/Feature/Integration/ExportMasterDataCommandTest.php` — end-to-end command on test DB.
- Create: `docs/integration/schema-snapshot.md` — canonical 1-truth schema inventory (recounted from `information_schema`).
- Create: `docs/integration/README.md` — sibling contract (keys, formats, exclusions, dictionaries §6.2 of spec, known gaps §8 of spec).
- Create: `docs/integration/exports/<YYYY-MM-DD>/` — generated: `departments.{csv,json}`, `positions.{csv,json}`, `salary-grades.{csv,json}`, `employees.{csv,json}`, `manifest.md`, `rejected-rows.csv`, `validation-report.md`.
- Move: `database/**/*.sql` (repo root) → `database/archive/**` + `database/archive/MANIFEST.md`.

## Review Focus

- An employee whose `status` is non-canonical (legacy/lowercase value): expected rejected row with reason, export still completes. Pinned in Task 1 test `test_non_canonical_status_is_rejected_not_coerced`.
- A soft-deleted `Active` employee: expected excluded and counted in manifest excluded-count, NOT in rejected-rows. Pinned in Task 1 test `test_soft_deleted_employee_excluded_not_rejected`.
- Orphan FK (`department_id`, `head_employee_id`, `supervisor_employee_id` pointing nowhere, incl. supervisor filtered out by status): expected rejected row(s) naming the missing key, valid rows still exported. Pinned in Task 1 test `test_orphan_foreign_keys_are_rejected`.
- Duplicate `employee_code`/`email`: expected first row wins (lowest `employee_id`), later duplicates rejected. Pinned in Task 1 test `test_duplicate_business_keys_rejected_after_first`.
- `monthly_rate` present on source model (it is in `EmployeeResource:35`): expected absent from both CSV and JSON output (allowlist, not denylist). Pinned in Task 2 test `test_export_never_contains_salary_or_personal_fields`.

---

### Task 1: IntegrationExportService (pure transform + validation)

**Files:**
- Create: `backend-laravel/app/Services/Integration/IntegrationExportService.php`
- Test: `backend-laravel/tests/Unit/Integration/IntegrationExportServiceTest.php`

**Interfaces:**
- Consumes: iterables of assoc-array rows shaped like model attributes + relation names (`department_name`, `position_title` may be pre-resolved by caller; service computes them from FK maps when absent is builder's choice — simplest: caller passes rows already carrying `department_name`/`position_title`).
- Produces (exact signatures, used by Task 2 verbatim):
  - `buildDataset(iterable $employees, iterable $departments, iterable $positions, iterable $salaryGrades): array` → `['employees'=>list<array>, 'departments'=>list<array>, 'positions'=>list<array>, 'salary_grades'=>list<array>, 'rejected'=>list<array{entity:string,key:string,reason:string}>, 'excluded_employee_count'=>int]`
  - `validate(array $dataset): array` → `list<array{check:string,entity:string,key:string,detail:string}>` covering FK integrity (incl. `departments.head_employee_id`, `employees.supervisor_employee_id`), uniqueness (`employee_code`, `email`, department `code`, department `name`), status audit vs canonical lists, `filled_count` drift (expected = count of non-deleted `Active|On Leave` employees per position).
- Constant: `CANONICAL_STATUSES = ['Active','On Leave','Resigned','Terminated','Retired']`, `CANONICAL_EMPLOYMENT_TYPES = ['Regular','Contractual','Probationary']`, `INCLUDED_STATUSES = ['Active','On Leave']`.
- Employee allowlist (exact keys, this order): `employee_id, employee_code, first_name, middle_name, last_name, full_name, email, department_id, department_name, position_id, position_title, salary_grade_id, salary_step, supervisor_employee_id, employment_type, status, date_hired, onboarding_complete, employee_record_last_updated_at, created_at, updated_at`.
- Department allowlist: `department_id, code, name, description, head_employee_id, budget, created_at, updated_at`.
- Position allowlist: `position_id, position_code, title, department_id, salary_grade_id, level, headcount, filled_count, requires_assessment, requires_practical, requires_final_interview, created_at, updated_at`.
- SalaryGrade allowlist: `salary_grade_id, code, title, min_salary, max_salary, currency_code, level, notes`.
- Rows sorted ascending by PK. Duplicate business keys: first (lowest PK) wins, rest rejected. Rows failing FK/status checks → `rejected`, excluded from dataset lists. Soft-deleted employees (`deleted_at` set) → `excluded_employee_count++`, not rejected.

- [ ] **Step 1: Write the failing tests**

```php
public function test_non_canonical_status_is_rejected_not_coerced(): void
public function test_soft_deleted_employee_excluded_not_rejected(): void
public function test_orphan_foreign_keys_are_rejected(): void
public function test_duplicate_business_keys_rejected_after_first(): void
public function test_included_statuses_and_allowlists(): void // Active+On Leave kept; Resigned excluded; keys === allowlist exactly, monthly_rate absent
```

Input rows are plain arrays; department/position/salary-grade fixtures minimal (id + name/title/code only). Assert rejected reasons mention the failing field/value.

- [ ] **Step 2: Run tests to verify they fail**

Run: `php artisan test --filter=IntegrationExportServiceTest` (from `backend-laravel/`)
Expected: FAIL — class not found.

- [ ] **Step 3: Implement `IntegrationExportService` per Interfaces above**

Pure PHP, no Eloquent/DB/IO. `full_name`: trim(join of first/middle/last) if input lacks it. Booleans `onboarding_complete`, `requires_*` cast to bool. Dates passed through as strings unchanged.

- [ ] **Step 4: Run tests to verify they pass**

Run: `php artisan test --filter=IntegrationExportServiceTest`
Expected: PASS (all 5 tests).

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/app/Services/Integration/IntegrationExportService.php backend-laravel/tests/Unit/Integration/IntegrationExportServiceTest.php
git commit -m "feat(integration): pure master-data export service with validation"
```

### Task 2: `integration:export-master-data` artisan command

**Files:**
- Create: `backend-laravel/app/Console/Commands/ExportMasterData.php`
- Test: `backend-laravel/tests/Feature/Integration/ExportMasterDataCommandTest.php`

**Interfaces:**
- Consumes: Task 1 `buildDataset()`/`validate()` on `App\Models\Employee` (with `->withTrashed()` so soft-deleted reach the service exclusion path), `Department`, `Position`, `SalaryGrade`, all `->orderBy(PK)`. Relation names resolved via `department`/`position` relations (caller supplies `department_name`/`position_title`).
- Produces: signature `integration:export-master-data {--out= : Output directory (default docs/integration/exports/<today> at repo root)}`; writes per-entity `.csv` (header = allowlist order) and `.json` (pretty-printed list), `rejected-rows.csv` (`entity,key,reason`), `validation-report.md` (one section per check, `PASS` or issue rows), `manifest.md` (freeze timestamp `now()`, row counts per entity, `excluded_employee_count`, source note "live hotel_hr, read-only"). Manifest written last. Returns `self::SUCCESS`; on empty `employees` table after filtering, still writes files + manifest stating 0 rows (sibling-visible, not an error).

- [ ] **Step 1: Write the failing test**

```php
public function test_command_writes_csv_and_json_for_all_entities(): void // seed 1 dept/position/grade/employee via models, run command with --out=<tmp>, assert 8 files + manifest exist, JSON decodes, first row keys === employee allowlist
public function test_export_never_contains_salary_or_personal_fields(): void // employee with monthly_rate + personal_email + sss_number set; assert neither string appears in employees.csv employees.json
public function test_rejected_rows_file_lists_orphan_employee(): void // employee with nonexistent department_id (insert via DB::table to bypass FK if test DB allows, else delete dept after insert with constraints disabled per existing test conventions); assert rejected-rows.csv contains employee_id
```

Follow existing Feature test DB conventions in `backend-laravel/tests/` (check `phpunit.xml` DB env first; do not introduce a new connection).

- [ ] **Step 2: Run test to verify it fails**

Run: `php artisan test --filter=ExportMasterDataCommandTest`
Expected: FAIL — command not found / files missing.

- [ ] **Step 3: Implement command per Interfaces above**

Follow `RefreshLmsMetadata.php` command shape (signature/description/`handle(...): int`). CSV via `fputcsv` to `fopen` stream; JSON via `json_encode(..., JSON_PRETTY_PRINT)`. Create output dir recursively. No writes to any DB table.

- [ ] **Step 4: Run test to verify it passes**

Run: `php artisan test --filter=ExportMasterDataCommandTest`
Expected: PASS (3 tests). Then run full suites touched: `php artisan test --filter=Integration` PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/app/Console/Commands/ExportMasterData.php backend-laravel/tests/Feature/Integration/ExportMasterDataCommandTest.php
git commit -m "feat(integration): export-master-data command writing CSV/JSON + reports"
```

### Task 3: Canonical schema snapshot + dump archive

**Files:**
- Create: `docs/integration/schema-snapshot.md`
- Move: `database/**/*.sql` → `database/archive/**` (repo root `database/` only)
- Create: `database/archive/MANIFEST.md`

**Interfaces:**
- Consumes: live `hotel_hr` `information_schema` (junction of `TABLES`, `KEY_COLUMN_USAGE`, `TABLE_CONSTRAINTS`) + spec §6.1/§4 classification (master / transactional / user-audit).
- Produces: snapshot doc listing every table with PK, FKs (custom names), unique constraints, owning module — count is whatever `information_schema` returns (expected ~52; never hardcode). MANIFEST.md: one row per moved file (original path, archive path, size, date). No `backend-laravel/database/**` file moves.

- [ ] **Step 1: Capture before-counts**

Run (PowerShell, repo root): `(Get-ChildItem database -Recurse -File -Filter *.sql).Count` → record N.
Expected: N ≈ 62 (record actual).

- [ ] **Step 2: Generate snapshot from live DB**

Query `information_schema` read-only (via `php artisan tinker` `DB::select` or `mysql` client; store the exact SQL used in the doc appendix). Write `docs/integration/schema-snapshot.md` grouped master/transactional/user-audit per spec §4 table classification.

- [ ] **Step 3: Archive dumps with `git mv`**

Run: create `database/archive/`, `git mv` each top-level/subdir `.sql` preserving subpaths (`database/kalat/`, `database/backups/`, `database/2026-10-16/`, root files), then write `MANIFEST.md` from Step 1 list. Leave non-SQL files (`.md`, `.txt`, `.json`) in place.

- [ ] **Step 4: Verify counts and no loss**

Run: `(Get-ChildItem database/archive -Recurse -File -Filter *.sql).Count` equals N; `git status --short database/` shows only renames; `(Get-ChildItem database -Recurse -File -Filter *.sql | Where-Object FullName -NotMatch archive).Count` = 0.

- [ ] **Step 5: Commit**

```bash
git add docs/integration/schema-snapshot.md
git add -A database
git commit -m "docs(integration): canonical schema snapshot; archive legacy SQL dumps"
```

### Task 4: Sibling contract README + first live export

**Files:**
- Create: `docs/integration/README.md`
- Generate: `docs/integration/exports/<YYYY-MM-DD>/` (Task 2 command output against live `hotel_hr`)

**Interfaces:**
- Consumes: Task 2 outputs + Task 3 snapshot + spec §6.2 dictionaries and §8 known gaps.
- Produces README sections: join keys (`employee_id` PK names verbatim), file formats, inclusion filter, excluded fields list (salary, personal contacts, gov IDs, JSON columns) with reason "pending sibling field-requirements list", canonical dictionaries (employee status/type; note `job_posts.status published→Open` mapping and `APL-`/`APP-` code rule as documented-but-not-exported), rejected-rows semantics, Phase 2 read contract summary (existing CoreHCM routes, Sanctum read-only client, polling fields).

- [ ] **Step 1: Run the live export (read-only)**

Run: `php artisan integration:export-master-data` (from `backend-laravel/`, `.env` pointing at live `hotel_hr`)
Expected: SUCCESS; `docs/integration/exports/<date>/manifest.md` shows freeze timestamp + per-entity counts; spot-check `employees.json` first row has no `monthly_rate` key.

- [ ] **Step 2: Review validation report with partner**

Open `validation-report.md` + `rejected-rows.csv`. `filled_count` drift lines need partner sign-off (spec §6.4 approver). No source fixes in this task — fixes are separate approved work.

- [ ] **Step 3: Write `docs/integration/README.md` per Interfaces**

Plain sibling-facing contract; state explicitly: "HRMS is system of record; sibling stores `employee_id`; do not write to `hotel_hr` directly."

- [ ] **Step 4: Verify handover pack**

Run: `php artisan test --filter=Integration` (PASS) and PowerShell check that all 11 expected files exist under `docs/integration/exports/<date>/`.

- [ ] **Step 5: Commit**

```bash
git add docs/integration/README.md docs/integration/exports
git commit -m "docs(integration): sibling contract README + first live master-data export"
```

## Scope check against spec

- Spec §6.1 snapshot/source → Tasks 3 + 4 Step 1. §6.2 dictionaries → Task 1 constants + Task 4 README. §6.3 exports → Tasks 1–2. §6.4 gates/policy → Task 1 `validate()` + Task 2 report files + Task 4 Step 2 sign-off. §6.5 handoff keys → Task 1 allowlists. §7 Phase 2 → README summary only, no code (by design). §8 gaps → README known-gaps section. §9 builder choices → settled in Interfaces (command tooling, `database/archive/`, API-resource-minus-salary field set).
- Deliberately skipped (spec non-goals): in-place DB cleaning, `published`/`hire()` code fixes, sibling code, auth sharing, applicants/transactions export.
