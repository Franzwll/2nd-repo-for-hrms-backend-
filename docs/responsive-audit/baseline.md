# Responsive audit — baseline (before fixes)

Date: 2026-12-10
Method: `frontend/scripts/responsive-audit.mjs` — system Chrome via CDP, fake
localStorage auth per role, viewports 375/768/1024/1440, every role module.
Final audit (after fixes, harness asserts final URL): 116 checks —
superadmin 48, admin 44, employee 24. Raw data committed:
`report-superadmin.json`, `report-admin.json`, `report-employee-final.json`.
Screenshots in `shots/` (not committed).

## Result (final audit)

- Page-level horizontal overflow: **0 among reached pages**.
- Reached and ok: 107 of 116.
- Unreachable (redirected to /login with fake auth; timing-dependent session
  validation, not a layout defect): 8 — employee/onboarding@1440,
  employee/profile@768/1024/1440, employee/my-requests@375/768/1024/1440.
  These routes render in other roles/widths; treat their employee-role
  layout as static-audit only.
- 1 measurement race: admin/my-ess @375 `textLen=16`, but its screenshot
  shows shell + skeleton rendering normally.
- Correction to the first baseline draft: it claimed "0 of 119" from a
  harness that did not assert the final URL and counted 3 login redirects
  as ok. The harness now asserts pathname; counts above are the corrected ones.
- Shell, headers, tab bars, filter toolbars, stat-card grids stack/wrap
  correctly at 375px in all roles (see shots).

## Known limitations of this audit

- No backend running during audit: API-backed areas render skeletons/empty
  states. Layout with real rows/cards is verified statically instead.
- Dialogs/modals/sheets were not opened by the audit; their defects are from
  static inspection of the primitives (below).
- Fake auth user: permission-gated content may render differently than real accounts.

## Defects to fix (proven)

1. **Dialogs touch screen edges and can overflow height on phones.**
   `components/ui/dialog.tsx:41` — `w-full max-w-lg`, no viewport margin, no
   `max-h`. Many callers override, the default is unsafe. Same class of issue:
   bottom `Sheet` (`ui/sheet.tsx:40`) has no `max-h`; `DrawerContent`
   (`ui/drawer.tsx:41`) no `max-h` guard. AlertDialog already uses
   `w-[calc(100%-2rem)]` — copy that pattern.
2. **Org chart opens mid-chart on phones.**
   `superadmin-org-chart-375.png`: canvas `min-w-[980px]` inside scroll region
   starts scrolled/centered — first nodes clipped, no visible affordance that
   it pans. Page itself does not overflow (region scrolls internally).
3. **Recruitment vacancy list forces 1240px width from `md` (768px) up.**
   `RecruitmentManagement.tsx:7367,7389` — inside `overflow-x-auto`, so tablet
   users sideways-scroll a table that would fit as stacked cards below `xl`.
4. **Wide data tables rely purely on in-card horizontal scroll on phones.**
   Onboarding hires table `min-w-[720px]` (`NewHireOnboarding.tsx:2213`, inside
   `overflow-auto` — page-safe), User Management roster, Employee Records,
   Audit Logs. Per spec: keep in-card scroll as fallback, but give the shared
   `DataTable` a `hideBelowMd` column option and opt secondary columns in where
   a row-detail view exists.

## After fixes (2026-12-10, commits 7016b6e..e67a6d1)

- `ui/dialog|alert-dialog|sheet|drawer`: viewport width `calc(100vw-2rem)`,
  `max-h-[90dvh]`, internal scroll. Verified by
  `frontend/scripts/check-responsive-primitives.mjs` (15 checks, all PASS).
- Org chart: fit-to-width scale applied when loading finishes (container
  `clientWidth`); skeleton rows wrap on phones. Skeleton verified visually at
  375px; real canvas fit is logic-verified only (no backend in audit env).
- Dialog close button: content now scrolls in an inner wrapper; the close
  button stays fixed (previously it scrolled away on tall dialogs).
- Header at tablet: GlobalSearch is `w-48` at `md` and the portal title is
  hidden at `md` only (sidebar brand shows there) — fixed the 768px overlap
  seen in `superadmin-recruitment-768.png` (before/after in `shots/`).
  Org-chart Reset button now reuses the fit-to-width scale.
- Recruitment vacancy list: 1240px row layout now starts at `xl`; below that
  stacked cards (tablet included).
- Tables: Department hidden <md on User roster; Type + Date Hired hidden <md
  on Employee Records (data in View Records/201 file); Device/IP + URL hidden
  <md on Audit Logs (data in the row detail dialog).
- Final re-audit: 116 checks, 107 reached ok, 8 login-redirect unreachable
  (listed above), 1 measurement race, 0 page overflow among reached.
- `npm run check:responsive`: 19 checks PASS.
- `npm run build` in `frontend/` after all fixes: exit 0.

## Verified at shell level only (no churn)

Skeleton/empty renders prove shell, header, toolbar, and grid behavior.
Content-level layout with real rows (long names/emails, full tables, opened
dialogs) was NOT runtime-verified — no backend in the audit environment.
Those areas are covered by static inspection only (see defects list).

- PortalShell mobile drawer, header, GlobalSearch trigger, avatar menu.
- PageHeader actions wrap; StatCard grids `sm:2 lg:4` at dashboard call sites.
- Employee dashboard grids/quick actions (`routes/employee/index.tsx`).
- Recruitment aside pattern (`w-full md:w-[320px]`), search inputs `w-full sm:w-64`.
