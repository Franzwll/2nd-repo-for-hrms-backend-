# Responsive Portal Modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Execution mode (user-approved 2026-12-16):** inline (executing-plans), proceed on recommendation without approval gates. Prior audit `docs/responsive-audit/baseline.md` (2026-12-10) covered shell/primitives with fake auth, no backend — content-level layout with real data and opened modals was NOT runtime-verified. This pass closes that gap; backend (`:8000`, MySQL) is up with seed users (`Oxford@2026`; superadmin `bullseur@oxfordsuites.com.ph`, admin `jdelacruz@…`, employee `kdelacruz@…`).

**Goal:** Applicant Management, Recruitment Management, New Hire Onboarding, Core HCM, ESS (superadmin/admin/employee), Employee Records, Audit Logs, Settings, My Profile are clean at 360/768/1024/1440 with real data — tables, cards, tabs, toolbars, forms, modals.

**Global constraints:** No portal-shell redesign (drawer/header already fixed 2026-12-10); no backend changes; no new deps; stage only task files per commit (tree has unrelated dirty files); desktop `lg+` visuals unchanged except where a fix is invisible-or-better; verify with Playwright MCP screenshots + overflow audit (non-clipped offenders = 0, `scrollWidth ≤ innerWidth`); wait out the ~1.8s preloader (2400ms + z-9999 poll) and data-load selectors before screenshots; every fix gets a RED→GREEN assertion in `frontend/scripts/check-responsive-primitives.mjs`; open at least one representative modal per module that has them and audit it at 360px.

## Tasks

- Task 1: Portal primitives re-audit with real login (PortalShell, PageHeader, DataTable, DashboardList, StatCard) — fix only defects seen with real data.
- Task 2: ApplicantManagement (`/superadmin/applicants`, `/admin/applicants`).
- Task 3: RecruitmentManagement (vacancy list already xl-gated; audit board/cards/modals with real rows).
- Task 4: NewHireOnboarding (hires table `min-w-[720px]` in-card scroll known; audit cards/checklists/modals).
- Task 5: CoreHCM (`hcm`, `dept-pos`, `org-chart` fit already done; audit with real canvas/data).
- Task 6: ESS superadmin/admin (`ess` management queue + `my-ess` self-service, tabs, modals).
- Task 7: ESS employee (`/employee/ess` tabs overview/attendance/leave/payroll/documents/benefits/performance/promotion/recognition/schedule/requests + modals).
- Task 8: EmployeeRecords (phone column hiding done; audit real rows + View Records dialog).
- Task 9: AuditLogs (superadmin; phone column hiding done; audit real rows + detail dialog).
- Task 10: Settings (superadmin/admin/employee variants share Settings.tsx) + ProfilePage (all roles) + employee onboarding/my-requests spot-check.
- Task 11: Final matrix all roles × widths + `npm run check:responsive` + `npm run build`; fresh whole-branch review; fix Critical/Important in one pass.

## Review Focus

- Modal opened at 360px taller than viewport or close button scrolled away (primitives were capped 2026-12-10; caller overrides like `sm:max-w-*` + fixed heights may re-break).
- Wide tables with real long names/emails causing page-level overflow (audit must use real rows, not skeletons).
- Tab bars (ESS has many tabs) clipping unreachable tabs at 360px.
- Org chart canvas real-data fit at 375px (logic-verified only last pass).
- Employee-role routes that redirected under fake auth last pass (onboarding, profile, my-requests) — verify with real employee login.
