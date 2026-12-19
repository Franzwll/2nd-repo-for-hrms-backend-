# SuperAdmin Dashboard Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Interactive, satisfying SuperAdmin dashboard in one file, including low-data states.

**Architecture:** Local React state only in existing component. CSS transitions + existing Recharts. No API/backend/dependency change.

**Tech Stack:** React, TanStack Router, Recharts, Tailwind, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-09-superadmin-dashboard-polish-design.md`

## Global Constraints

- Only modify `frontend/src/routes/superadmin/index.tsx`.
- No fake/sample data. Keep `DashboardList` fixed heights, loading/error states.
- Buttons need `aria-pressed` + focus rings.

## Review Focus

- 0 records: guidance copy, never blank/broken card.
- 1–3 records: counts shown, chart/bars still render.
- All-zero trend: hint under chart.
- Audit filter with no matches: message, not blank; chips hidden when <2 severities.
- All series toggled off: chart area empty but summary line remains readable.

---

### Task 1: Polish + low-data states

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx`

**Interfaces:**
- Consumes: `dashboardApi.stats()` → `ApiDashboardStats` (unchanged).
- Produces: `EmptyNote` helper (icon, title, hint), `hiddenSeries`, `auditFilter`, `mounted` state.

- [ ] Add `EmptyNote`, `hiddenSeries` legend toggles, `severity` filter, mounted-bar animation, row hover classes, low-data copy per spec.
- [ ] Run frontend build/typecheck; fix errors.
- [ ] Manual grep sanity: no new dependency, no API change.
