# Sibling Subsystem Integration — Data Clean & Prep Design

**Date:** 2026-12-11
**Status:** Draft — awaiting approval before any data preparation
**System:** Oxford Suites Makati HRMS (`hotel_hr`, Laravel 11/12 modular API + React frontend + FastAPI NLP)

## 1. Intent and why

This HRMS will integrate with a sibling internal system owned by the same organization/team. The sibling must consume shared HR master data (employees, positions, departments, salary grades) that this HRMS already owns end-to-end (recruitment → onboarding → CoreHCM → ESS/Employee Records).

Before any integration code or data movement, the HRMS data must be cleaned and prepared so the sibling receives one canonical, trustworthy version of each entity — not the current mix of status vocabularies, dual code prefixes, duplicate models, and 62 competing SQL dumps.

## 2. Goals

1. Produce a canonical data dictionary: one status vocabulary, one code format, one field definition per entity in scope.
2. Produce a verified schema snapshot: exactly one authoritative dump/migration set other subsystems can build against.
3. Produce clean, validated export datasets (CSV/JSON) for the sibling to consume, with integrity checks (FK validity, uniqueness, status audit).
4. Define the read contract for live sync (Phase 2): sibling reads via Laravel API under Sanctum + permission middleware; HRMS remains system of record.
5. Preserve every existing cross-module handoff key (`applicant_id`, `employee_id`, `position_id`, `department_id`, `source_type+source_id`).

## 3. Non-goals

- No sibling-system code changes (sibling team implements consumption against the contract we publish).
- No direct sibling database access to `hotel_hr` (rejected: shared-DB writes bypass lifecycle gates and inherit status drift).
- No changes to recruitment transactional data ownership (applicants, screenings, interviews stay HRMS-only unless sibling later requests them).
- No authentication sharing / SSO in Phase 1 (sibling gets its own Sanctum client credential in Phase 2).
- No in-place destructive DB cleaning in Phase 1; transforms happen in the export layer first. In-place fixes are a separate, approved follow-up.

## 4. Constraints (verified in codebase)

- **Ownership map:** CoreHCM owns `departments, positions, salary_grades, employees` (employment master). EmployeeRecords owns personal/gov-ID fields on the same `employees` row plus `employee_documents`. NewHireOnboarding provisions employees at Probationary stage. ESS reads employees; it does not own them.
- **Custom primary keys everywhere** (`employee_id`, `position_id`, … — no `id`). Exports must keep exact column names.
- **No DB enums.** Statuses are `varchar` + MySQL CHECK constraints via `DB::statement`; frontend unions duplicate the lists. Canonical values must be enforced in export transforms and later in API validation.
- **JSON columns on `employees`:** `emergency_contacts_json`, `schedule_json`, `benefits_json` (legacy tables dropped in Nov merges; models guarded by `Schema::hasTable`).
- **Duplicate Eloquent models** (`app/Models` vs `Modules/*/app/Models`) for Applicant, JobPost, SystemUser, SystemSetting — exports must name one canonical model per table.
- **62 SQL dumps** under `database/` (branch dumps, backups, dated sets) with no single canonical snapshot; seed truth is `migrate` + `HotelHrDatabaseSeeder` SQL (`database/seeders/data/hotel_hr_seed_mysql.sql`).
- **Frontend mock data** (`frontend/src/data/hr.ts`, `applicants.ts`, `records.ts`, ESS catalogue) is a second source of truth for departments/positions/facilities and will diverge if used as export source. Exports come from DB only.
- **Sensitive fields:** gov IDs (`sss_number`, `philhealth_number`, `pagibig_number`, `tin_number`), personal email/phone, addresses. Phase 1 exports employment fields only; gov IDs excluded unless sibling confirms need + secure channel.
- **Working tree is dirty** (uncommitted changes across backend/frontend/NLP). All prep work happens on an isolated branch/worktree; nothing overwrites in-flight work.

## 5. Approaches considered

| Approach | Tradeoff | Verdict |
|---|---|---|
| **A. API sync, HRMS master** | Sibling reads via `/api/v1` (Sanctum + permissions). Safe, respects lifecycle gates; sibling must implement an API client. | **Chosen (Phase 2)** |
| **B. Shared DB direct access** | Fastest; sibling writes bypass Hr3/checklist gates, inherit `published`/`Open` drift, hit model-less tables (payroll, learning). | Rejected |
| **C. One-way clean export only** | Zero coupling, data stale immediately. Fits one-time handoff. | **Chosen (Phase 1)** |
| **D. Bidirectional sync** | Needs conflict/delete semantics (`exit` vs soft-delete archive differences). Most prep work. | Rejected for now; revisit only if sibling must write employee records |

**Decision (user-confirmed):** HRMS is master for employee/position/department records; sibling reads. Phase 1 = A-prep + C (clean spec + canonical export). Phase 2 = read-only API contract.

## 6. Phase 1 — Clean & prepare (this design)

### 6.1 Canonical schema snapshot
- Declare fresh `php artisan migrate` + `HotelHrDatabaseSeeder` SQL as the single truth.
- Move the other dumps under repo-root `database/` into `database/archive/` with a manifest (filename, date, origin branch if known), preserving subpaths via `git mv`. Never touch `backend-laravel/database/migrations|seeders`. Move, never delete, in Phase 1.
- Deliverable: `docs/integration/schema-snapshot.md` — table inventory grouped master/transactional/user-audit, with PK/FK/unique per table. Recount from a fresh `migrate` (`information_schema`); do not hardcode the 52-table estimate.

### 6.2 Canonical dictionaries (data-level, export transforms)
- **job_posts.status:** canonical `Open|Closed|Draft`. Source drift `published` (written by `releaseOneSlot()`) maps to `Open` in export; code fix filed as follow-up ticket, not mixed into prep.
- **applicants.applicant_code:** canonical `APL-#####`; Landing `APP-#####` rows map by prefix-normalizing the numeric part, flagging collisions. (Applicants are out of export scope Phase 1, but the rule is recorded because onboarding consumes them.)
- **employees.status:** `Active|On Leave|Resigned|Terminated|Retired`; **employment_type:** `Regular|Contractual|Probationary`.
- **stage vocabularies** recorded as-is (applicant 10 stages + Rejected; onboarding `Pre-onboarding|Probationary|Regular`) — no remapping, documented for sibling awareness.

### 6.3 Export datasets
Entities: `departments`, `positions`, `salary_grades`, `employees`. Field set mirrors the existing PII-trimmed API resources (`EmployeeResource`, `DepartmentResource`, `PositionResource`, `SalaryGradeResource` in CoreHCM) plus `updated_at` and `employee_record_last_updated_at` for Phase 2 polling. Excluded Phase 1: gov IDs, `emergency_contacts_json`, `schedule_json`, `benefits_json` (flatten only if sibling confirms need).
Each export ships with: row count, source query/migration reference, transform log (rows remapped by dictionary rules), and rejected-rows report (none silently dropped).

### 6.4 Validation gates (must pass before handover)
- FK integrity: every `employees.position_id/department_id/salary_grade_id/supervisor_employee_id` and `departments.head_employee_id` resolves; orphans listed, not passed through.
- Uniqueness: `employee_code`, `email`, department `code+name`, position title per department.
- Status audit: distribution of raw status values per entity vs canonical lists; every non-canonical value explained by a dictionary rule.
- Headcount consistency: `positions.filled_count` recomputed as non-soft-deleted `Active|On Leave` employees per position (existing Dashboard invariant); drift reported for manual review.
- No exports from frontend mock data; DB-only provenance recorded per file.

### 6.5 Handoff keys preserved
`employee_id` (EMP-#### via `code_sequences`), `position_id`, `department_id`, `salary_grade_id`, `supervisor_employee_id`, plus `system_users.employee_id` linkage documented (sibling never receives portal credentials or password hashes).

## 7. Phase 2 — Read contract (designed, not built in Phase 1)

- Reuse existing CoreHCM read routes (`GET /api/v1/employees`, departments, positions, salary grades) behind a dedicated read-only Sanctum client/role for the sibling; permission middleware (`Core HCM` View) already gates them.
- Sibling stores `employee_id` as its foreign key; no shared tables, no cross-writes.
- Change feed: poll `updated_at` / `employee_record_last_updated_at` (stamped by `EmployeeStatusChanged` listener) or webhook later — builder decides after sibling confirms volume.
- NewHire→Regular path currently bypasses the CoreHCM Hr3 gate; if sibling ever becomes a writer this must be fixed first (it will not — read contract keeps this out of scope, recorded as known gap).

## 8. Known gaps recorded (not fixed in Phase 1)

1. `hire()` endpoint path does not file a NewHire (only offer-accept does).
2. `releaseOneSlot()` reopens jobs as `published`, not `Open`.
3. NLP endpoints unauthenticated, CORS `*` — must stay internal-only; sibling must not call NLP directly (Laravel is the only caller).
4. ESS `resolveEmployee()` name-matching fallback can mislink accounts — irrelevant to export, flagged for any future account-sync discussion.
5. Payroll/learning tables have no Eloquent models (raw `DB::table`) — out of Phase 1 scope entirely.

## 9. Left to the builder

- Exact export tooling (artisan command vs script) and file formats (CSV vs JSON per entity — sibling preference).
- Whether to flatten or drop the three employee JSON columns based on sibling's field-requirements list (to be requested from sibling owner during planning).
- Polling vs webhook for Phase 2 change feed.
- Settled at builder check: archive = repo-root `database/archive/`; canonical models = `App\Models\*`; department uniqueness subsumed by DB constraints (checked separately).

## 10. Open items for sibling owner (does not block approval of this design)

- Sibling's required employee field list (decides gov-ID/JSON inclusion and secure-channel requirement).
- Sibling's preferred export format and refresh cadence for Phase 1 handoff.
- Confirmation sibling stores `employee_id` (not email) as the join key.

## 11. Risks

- Exporting from a dirty or mid-migration DB produces wrong snapshots — mitigated by snapshot-first order (6.1 before 6.3) and isolated worktree.
- Status remapping hides source bugs — mitigated by transform log + follow-up tickets (§8), never silent edits.
- Sibling builds against frontend mock shapes (`hr.ts`) instead of DB keys — mitigated by publishing custom PK names and the schema snapshot as the contract.
