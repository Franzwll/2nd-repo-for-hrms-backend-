# Responsive All Modules — Design

Date: 2026-12-10
Status: awaiting approval

## Intent

Every HRMS module must be usable on phone (375px), tablet (768px), laptop
(1024px), and PC (1440px): Dashboard, Applicant Management, Recruitment
Management, New Hire Onboarding, Core HCM (Org Chart, Department &
Position), Employee Records, ESS, User Management, Audit Logs, Settings,
My Profile — for Super Admin, Admin, and Employee roles.

Why now: pages were built desktop-first with uneven `sm:`/`md:` coverage.
Some adapt already (employee dashboard grids, PortalShell mobile drawer);
others overflow or crush (fixed min-widths, full-viewport dialogs).

## Goal / Non-goal / Anti-goal

- Goal: no horizontal page scroll, no clipped/overlapping controls, no
  unusable touch targets at any of the four widths, in any role/module.
- Non-goal: visual redesign, new features, backend changes, route changes.
- Anti-goal: a "works" state that only looks fine in code review — every
  fix is verified visually at each breakpoint.

## Constraints (from the codebase)

- One shared component per module serves all roles: route files under
  `frontend/src/routes/{admin,superadmin,employee}/` are thin wrappers
  passing `role` into `frontend/src/components/modules/*`. Fixing the
  shared component fixes every role at once.
- Stack: React 19 + TanStack Start + Tailwind v4 + shadcn/Radix + Lucide +
  Recharts. Breakpoints are Tailwind defaults (`sm` 640, `md` 768, `lg`
  1024, `xl` 1280).
- Role visibility comes from `src/lib/nav.ts` (`navForRole`): Super Admin
  adds User Management + Audit Logs; Employee sees Dashboard, ESS,
  Onboarding, Settings, My Profile only. Employee dashboard is an inline
  page component (`routes/employee/index.tsx`), not a shared module.

## Approach chosen

Audit-first, shared primitives first, then per-module leftovers.
Rejected: primitives-only (stranded page-level breakage) and
page-by-page rewrite (duplicates work across role copies).

## What the audit found (static pass, to confirm visually)

- `components/ui/table.tsx`: wrapper already `overflow-auto`, but tables
  never collapse — phones get cramped horizontal scrolling through every
  column. `components/portal/DataTable.tsx` is the shared place to add
  column hiding / card behavior.
- `components/ui/dialog.tsx:41`: `DialogContent` is `w-full max-w-lg`
  with no viewport margin and no max-height — on phones it touches both
  edges and tall content overflows the screen.
- `components/modules/CoreHCM.tsx:1031`: org chart canvas
  `min-w-[980px]` — acceptable only inside an explicit pan/scroll region.
- `components/portal/PortalShell.tsx`: already responsive in structure
  (mobile Sheet drawer, `min-w-0` flex children, collapsible sidebar) —
  audit confirms header/search/notification behavior at 375px.
- Search/filter toolbars mostly already use `w-full sm:w-64` pattern;
  exceptions go on the fix list from screenshots.

## The how

Phase 1 — Visual audit. Run the frontend, log in per role (or seed/use
existing dev accounts), screenshot every module × role at 375 / 768 /
1024 / 1440. Record defects per page: overflow-x, clipped dialogs,
crushed tables, toolbar wrap, chart squeeze, tap-target size.

Phase 2 — Shared primitives (fixes propagate to all modules/roles):
- `ui/dialog.tsx`: viewport margin (`max-w-[calc(100vw-2rem)]`),
  `max-h-[90dvh]` + internal scroll. Same treatment for Sheet/Drawer/
  Popover-based modals where they share the flaw.
- `portal/DataTable.tsx` + `ui/table.tsx`: below `md`, hide secondary
  columns by priority (core columns stay), keep horizontal scroll as
  fallback inside the card only — never on the page. Pagination and
  filter rows wrap full-width.
- `portal/PortalShell.tsx`, `PageHeader.tsx`, `StatCard.tsx`,
  `GlobalSearch.tsx`: header actions condense/icon-only on phone,
  search collapses, stat cards stack 1-col → 2-col → 4-col.
- `ui/card.tsx`, `ui/button.tsx`, `ui/input.tsx`, `ui/select.tsx`,
  `ui/progress.tsx`, `ui/chart.tsx`: fluid widths, min touch height
  40px on coarse pointers, charts `ResponsiveContainer` everywhere
  (no fixed pixel widths), progress bars full-width of their cell.

Phase 3 — Per-module leftovers (only what screenshots prove broken):
ApplicantManagement, RecruitmentManagement, NewHireOnboarding,
CoreHCM (org chart pan region, dept/pos grids), EmployeeRecords,
ess/* tabs + modals, UserManagement (role-matrix table scroll region),
AuditLogs, Settings, ProfilePage, employee/admin/superadmin dashboards.

Phase 4 — Verify. Re-screenshot the full matrix; diff against Phase 1.
`npm run build` in `frontend/` must pass. Report any page that cannot
be reached in audit (auth/data dependency) explicitly.

## Builder's discretion

- Exact columns hidden at phone width per table (keep identity + status
  + primary action visible; hide the rest).
- Whether a given broken table becomes card-list on phone instead of
  column-hiding, judged per table by column count.
- Icon-only vs stacked labels in toolbars at 375px.

## Risks

- Auth-gated pages may block screenshot audit without seeded accounts;
  fallback is static-class audit + build, flagged in the report.
- DataTable column-hiding must not hide data entirely: hidden columns
  remain reachable via row detail/modal or horizontal scroll.
