# Responsive audit — baseline (before fixes)

Date: 2026-12-10
Method: `frontend/scripts/responsive-audit.mjs` — system Chrome via CDP, fake
localStorage auth per role, viewports 375/768/1024/1440, every role module.
119 checks: superadmin 48 (run1), admin 47 (run1+admin2), employee 24.
Raw data: `audit-run1.log` (79 ok), `report-admin2.json` (16), `report-employee.json` (24).
Screenshots in `shots/` (not committed).

## Result

- Page-level horizontal overflow: **0 of 119**.
- 1 false positive: admin/my-ess @375 measured `textLen=16`, but its screenshot
  shows shell + skeleton rendering normally (measurement raced route transition).
- Shell, headers, tab bars, filter toolbars, stat-card grids already stack/wrap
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
- GlobalSearch: `lg:block` only — fixed the 768px header overlap seen in
  `superadmin-recruitment-768.png` (before/after screenshots in `shots/`).
- Recruitment vacancy list: 1240px row layout now starts at `xl`; below that
  stacked cards (tablet included).
- Tables: Department hidden <md on User roster; Type + Date Hired hidden <md
  on Employee Records (data in View Records/201 file); Device/IP + URL hidden
  <md on Audit Logs (data in the row detail dialog).
- Re-audit after fixes: 16/16 + spot 8/8 checks `ok`, zero page overflow.
- `npm run build` in `frontend/`: exit 0 (`build.log`).

## Verified not broken (no churn)

- PortalShell mobile drawer, header, GlobalSearch trigger, avatar menu.
- PageHeader actions wrap; StatCard grids `sm:2 lg:4` at dashboard call sites.
- Employee dashboard grids/quick actions (`routes/employee/index.tsx`).
- Recruitment aside pattern (`w-full md:w-[320px]`), search inputs `w-full sm:w-64`.
