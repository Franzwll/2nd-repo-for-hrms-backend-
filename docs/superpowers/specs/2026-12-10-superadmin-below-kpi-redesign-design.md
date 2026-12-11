# SuperAdmin Dashboard — Below-KPI Redesign: Design

## Intent

Replace the UI/UX below the KPI/metric cards on `/superadmin` with a fresh layout. KPI cards, header, tabs, data source, and routes stay untouched.

## Scope

- **In:** everything below metric cards — Workforce, System access, Audit activity, Departments cards in `frontend/src/routes/superadmin/index.tsx`.
- **Out:** KPI cards, page header, Dashboard/Announcement tabs, backend/API, new dependencies.

## New layout

- Row 1: Workforce (wide, ~2/3) + System access (~1/3).
- Row 2: Audit activity (wide, ~2/3) + Departments (~1/3).
- Same 4 sections, same order, same links (Manage users / Open audit log / Manage).

## Per-section UX

- **Workforce:** header gains period summary inline (hires · exits · net). Clickable legend toggles Headcount/Hires/Exits (kept). Chart area unchanged data.
- **System access:** role donut (Recharts `PieChart`, hover tooltip) plus top roles as animated bars. Counts always shown next to %.
- **Audit activity:** timeline rail — severity dot on a vertical line; severity filter chips kept; row hover kept.
- **Departments:** ranked list (1, 2, 3…) with animated staff-share bars and staff/open counts (kept).

## Low-data behavior (carried over, mandatory)

- Empty section = `EmptyNote` icon + sentence + existing link. No blank cards.
- Audit chips only when 2+ severities; empty filter shows "No X events yet".
- All-zero trend shows hint under chart. No fake/sample data ever.

## Constraints

- One file. CSS transitions + existing Recharts only (`PieChart` already in installed recharts).
- Keep `DashboardList` fixed heights, loading/error states, `aria-pressed` + focus rings on all toggles/chips.
- Responsive: stacks to one column below `xl`, as today.

## Verification

- `npm run build` + ESLint on changed file pass.
- Manual: legend toggles, donut tooltip, audit chips, empty states per section.
