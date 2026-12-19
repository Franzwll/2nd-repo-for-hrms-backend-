# Responsive All Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every HRMS module (Dashboard, Applicant, Recruitment, Onboarding, Core HCM, Employee Records, ESS, User Management, Audit Logs, Settings, My Profile) is usable at 375/768/1024/1440px for Super Admin, Admin, Employee — no page-level horizontal scroll, no clipped dialogs, no crushed tables/toolbars.

**Architecture:** Audit visually first (Puppeteer screenshots + overflow detector), fix shared primitives once (they serve all roles via thin route wrappers), then patch only per-module breakage the audit proves. Re-run audit as the test suite.

**Tech Stack:** React 19, TanStack Start, Tailwind v4, shadcn/Radix, Lucide, Recharts, Puppeteer (already in devDependencies).

**Spec:** `docs/superpowers/specs/2026-12-10-responsive-all-modules-design.md`

## Global Constraints

- Breakpoints: phone 375, tablet 768, laptop 1024, PC 1440. Tailwind defaults `sm`640 `md`768 `lg`1024 `xl`1280.
- No redesign, no backend/route changes, no new dependencies.
- Hidden table columns must stay reachable (row detail/modal or in-card scroll) — never delete data.
- Touch targets ≥40px height on phone widths for primary actions.
- `npm run build` in `frontend/` must pass at the end.

## Review Focus

- Fake/no backend auth makes pages render blank or redirect — audit must distinguish "cannot reach" from "broken layout"; unreachable pages get static-class audit and are flagged, never silently passed.
- DataTable column-hiding hides data a user needs on phone — every hidden column needs a reachable detail path; test by opening a row on 375px.
- Tall dialogs (forms, payslip viewer) overflow viewport height — must scroll internally, reachable close button.
- Org chart (`min-w-[980px]`) — must pan inside its own region, must never widen the page.
- Long names/emails in headers, badges, table cells — truncate with `min-w-0` parents, never push layout wide (test with longest seeded strings).

---

### Task 1: Audit harness + baseline defect list

**Files:**
- Create: `frontend/scripts/responsive-audit.mjs`
- Create: `docs/responsive-audit/baseline.md` (output)

**Interfaces:**
- Consumes: dev server `npm run dev` in `frontend/` (port from Vite output, default 5173).
- Produces: `responsive-audit.mjs [baseURL]` → screenshots `docs/responsive-audit/shots/{role}-{module}-{width}.png` + overflow JSON report; baseline.md lists defects per page.

- [ ] **Step 1: Write the audit script.** Puppeteer, viewports [375,768,1024,1440]. Before goto, inject localStorage auth (`frontend/src/lib/auth.ts` keys: token + user JSON with role) per role. Routes per role from `src/lib/nav.ts` + module paths (applicants, recruitment, onboarding, org-chart, dept-pos, employees, ess, my-ess, users, audit, settings, profile, dashboard `/`).
- [ ] **Step 2: Overflow detector.** In-page: `document.documentElement.scrollWidth > innerWidth + 1` → record; also list elements whose `getBoundingClientRect().right > innerWidth + 1` (top 10, with className snippet).
- [ ] **Step 3: Run against dev server.** `node scripts/responsive-audit.mjs http://localhost:5173`
- [ ] **Step 4: Triage.** If a role redirects to login/blank despite injected auth, try real seeded credentials from backend seeders/env; if still unreachable, mark page "static-audit only" in baseline.md with reason. Write baseline.md: page × width × defect.
- [ ] **Step 5: Commit.** `git add frontend/scripts/responsive-audit.mjs docs/responsive-audit/baseline.md && git commit -m "test: responsive audit harness + baseline defects"` (shots gitignored or committed small — decide in commit; default: do not commit PNGs).

### Task 2: Dialog / Sheet / Drawer viewport safety

**Files:**
- Modify: `frontend/src/components/ui/dialog.tsx:41`, `ui/alert-dialog.tsx`, `ui/sheet.tsx`, `ui/drawer.tsx`

**Interfaces:**
- Consumes: Task 1 baseline dialog defects.
- Produces: all modal surfaces capped `max-w-[calc(100vw-2rem)]`, `max-h-[90dvh]`, internal `overflow-y-auto`; Sheet sides `w-[85vw] max-w-sm` on phone.

- [ ] **Step 1: Reproduce** — open tallest dialog per baseline at 375px; confirm edge-touch/overflow in screenshot.
- [ ] **Step 2: Edit** DialogContent classes (keep caller `className` overrides working — caller `max-w-*` must still win via `cn`/tw-merge order).
- [ ] **Step 3: Same cap** for AlertDialog, SheetContent, DrawerContent where baseline shows overflow.
- [ ] **Step 4: Verify** — re-run audit for 3 dialog-heavy pages (Settings, ESS modals, Recruitment); screenshot tall form at 375, close button reachable, content scrolls.
- [ ] **Step 5: Build check** `npm run build` (or dev compile) passes.
- [ ] **Step 6: Commit** `git commit -m "fix(ui): cap dialogs/sheets to viewport on small screens"`

### Task 3: DataTable phone behavior

**Files:**
- Modify: `frontend/src/components/portal/DataTable.tsx` (DataColumn type + head/cell render)
- Modify: `frontend/src/components/ui/table.tsx` (only if baseline requires)

**Interfaces:**
- Produces: `DataColumn.hideBelowMd?: boolean` — when true, header+cell get `hidden md:table-cell`. Existing columns default visible (no behavior change until modules opt in, Task 5/6). Filter row + pagination wrap: `flex-wrap`, controls `w-full sm:w-auto`.

- [ ] **Step 1: Failing check** — audit shows a DataTable page at 375 with >6 visible columns squeezed/scrolling page-wide. Record columns to hide (keep: identity/first render, status, primary action).
- [ ] **Step 2: Add `hideBelowMd`** to `DataColumn<T>`; apply class in head and body cell render; add `min-w-0` to table container.
- [ ] **Step 3: Toolbar/pagination wrap** — search + filters stack full-width below `sm`; pagination centered, page-size select reachable.
- [ ] **Step 4: Verify** — pick one table page, screenshot 375 before/after; open a row detail and confirm hidden-column data is reachable there (if the module has no detail view, keep horizontal scroll inside card instead — note in baseline).
- [ ] **Step 5: Commit** `git commit -m "feat(DataTable): hideBelowMd column option for phone widths"`

### Task 4: Shell + header + stat cards + search fluidity

**Files:**
- Modify: `frontend/src/components/portal/PortalShell.tsx`, `PageHeader.tsx`, `StatCard.tsx`, `GlobalSearch.tsx`, `PageTabs.tsx`
- Modify (only if baseline proves): `ui/chart.tsx` container (`min-w-0 w-full`), `ui/select.tsx` content max-width, `ui/card.tsx` padding at phone

**Interfaces:**
- Consumes: Task 1 screenshots of shell at 375 (header crowding, search, notifications, avatar menu).
- Produces: header actions icon-only below `sm` where labeled buttons overflow; GlobalSearch collapses to icon/expandable on phone; PageHeader actions wrap under title; StatCard grid 1→2→4 cols via `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` at call sites lacking it.

- [ ] **Step 1:** From baseline, list exact shell defects at 375/768.
- [ ] **Step 2:** Apply minimal class changes per defect (labels `hidden sm:inline` pattern already used in shell:1470).
- [ ] **Step 3:** Verify all three role shells at 375/768 by audit re-run (dashboard route each role).
- [ ] **Step 4: Commit** `git commit -m "fix(portal): fluid shell header, search, stat cards on small screens"`

### Task 5: Recruitment pipeline modules

**Files:**
- Modify (per baseline defects only): `frontend/src/components/modules/ApplicantManagement.tsx`, `RecruitmentManagement.tsx`, `NewHireOnboarding.tsx`
- Modify: same files' DataTable usages — set `hideBelowMd: true` on secondary columns chosen in Task 3 Step 1.

**Interfaces:**
- Consumes: `DataColumn.hideBelowMd` (Task 3); baseline defect rows for these modules.

- [ ] **Step 1:** For each module, fix listed defects: toolbar wrap, card grids → `grid-cols-1 sm:grid-cols-2` (+lg), dialog forms single-column below `sm`, stepper/pipeline horizontal-scroll inside its container only.
- [ ] **Step 2:** Opt secondary table columns into `hideBelowMd`.
- [ ] **Step 3:** Re-run audit for admin + superadmin routes of the three modules at all widths; zero page-overflow.
- [ ] **Step 4: Commit** per module or one commit `fix(recruitment): responsive applicant/recruitment/onboarding modules`

### Task 6: Core HCM (org chart + dept/position)

**Files:**
- Modify: `frontend/src/components/modules/CoreHCM.tsx` (org chart ~:1031 `min-w-[980px]`, dept/pos grids/toolbars)

**Interfaces:**
- Consumes: baseline Core HCM defects.
- Produces: org-chart canvas inside explicit `overflow-auto` region with visible scroll/pan affordance; page itself never overflows. Dept/Pos tables use `hideBelowMd`.

- [ ] **Step 1:** Org chart: wrap canvas in scroll region (`max-w-full overflow-auto`), add `touch-pan-x touch-pan-y` semantics via overflow + `-webkit-overflow-scrolling` default; keep min-width inside region.
- [ ] **Step 2:** Dept/Position grids + toolbars stack below `md`; secondary columns `hideBelowMd`.
- [ ] **Step 3:** Verify 375/768 screenshots: chart pannable, no page scroll-x; department tree list usable.
- [ ] **Step 4: Commit** `git commit -m "fix(CoreHCM): pannable org chart + responsive dept/position"`

### Task 7: Employee Records + ESS

**Files:**
- Modify (per baseline): `frontend/src/components/modules/EmployeeRecords.tsx`, `employee-records/DocumentRequestInbox.tsx`, `ess/**` (tabs, modals, EssManagement/AdminEssSelfService/EmployeeEss), `my-request/**`

**Interfaces:**
- Consumes: Tasks 2–3 primitives; baseline ESS/Records defects.

- [ ] **Step 1:** Records: search/filter toolbar stack, table secondary columns hide, detail dialog scrolls (Task 2 covers cap).
- [ ] **Step 2:** ESS tabs: PageTabs scroll horizontally inside container on phone (never page-wide); tab panels grids stack; modal forms single-col; payslip/document viewers `max-w-[calc(100vw-2rem)]` + internal scroll.
- [ ] **Step 3:** Verify employee ESS + admin ESS management at 375/768/1024; open one modal per category at 375.
- [ ] **Step 4: Commit** `git commit -m "fix(ess/records): responsive employee records and ESS modules"`

### Task 8: User Management, Audit Logs, Settings, Profile, dashboards

**Files:**
- Modify (per baseline): `modules/UserManagement.tsx` (role matrix table ~:993), `modules/AuditLogs.tsx`, `modules/Settings.tsx`, `modules/ProfilePage.tsx`, `modules/MfaSettings.tsx`
- Modify: `routes/employee/index.tsx`, `routes/admin/index.tsx`, `routes/superadmin/index.tsx` dashboards only if audit shows defects (employee dashboard already uses `sm:/lg:` grids — verify, don't churn).

**Interfaces:**
- Consumes: Tasks 2–4.

- [ ] **Step 1:** UserManagement role-matrix: wrap in `overflow-auto` region, freeze first column if baseline shows confusion, else scroll-in-card only.
- [ ] **Step 2:** AuditLogs table: secondary columns `hideBelowMd`; filter bar wraps.
- [ ] **Step 3:** Settings/Profile forms: single-column below `sm`, avatar/upload rows wrap, switch rows keep label+control on one line with `min-w-0`.
- [ ] **Step 4:** Dashboards: confirm 375 no-overflow (stat grids, quick actions, feed cards); fix only proven defects.
- [ ] **Step 5:** Verify superadmin-only routes (users, audit) at all widths.
- [ ] **Step 6: Commit** `git commit -m "fix(admin): responsive users/audit/settings/profile/dashboards"`

### Task 9: Final verification

**Files:**
- Modify: `docs/responsive-audit/baseline.md` → append "after" results; final report to user.

- [ ] **Step 1:** Full audit re-run (all roles/modules/widths). Expected: zero page-level overflow-x; dialogs capped; every previously-broken page has after-screenshot.
- [ ] **Step 2:** Any page marked unreachable in Task 1: static class audit done (grep for fixed widths without scroll parent) and listed as risk in report — not counted as verified.
- [ ] **Step 3:** `npm run build` in `frontend/` — expect success (note pre-existing tsc-output issues only if build surfaces them; baseline build first if Task 1 shows pre-existing failure).
- [ ] **Step 4:** Sanity grep: no new `w-[NNNpx]`/`min-w-[NNNpx]` outside explicit `overflow-auto` containers in touched files.
- [ ] **Step 5: Commit** `git commit -m "docs: responsive audit after-state report"`

## Self-Review Notes (done by plan author)

- Spec coverage: audit (T1), shared primitives (T2–T4), per-module (T5–T8), verify (T9). Roles covered via shared components + dashboard checks.
- Review Focus items map to tests: unreachable pages (T1 Step 4), hidden-column reachability (T3 Step 4, T5 Step 2), tall dialogs (T2 Step 4), org-chart pan (T6 Step 3), long strings (T1 detector + T9 grep).
- `hideBelowMd` defined once in T3, consumed T5–T8 — consistent.
