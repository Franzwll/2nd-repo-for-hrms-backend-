# SuperAdmin Dashboard Polish — Design

## Intent

Make `/superadmin` (`frontend/src/routes/superadmin/index.tsx`) feel interactive and polished without changing layout, data source, or routes. Keep all four sections: Workforce, System access, Audit activity, Departments.

## Goals

- Workforce: clickable legend toggles Headcount / Hires / Exits series. Existing 6M/12M toggle stays.
- System access: role rows get hover highlight; share bars animate width on mount.
- Audit activity: severity filter chips (All / Critical / Warning / Info). Row hover highlight.
- Departments: staff-share bars animate width on mount; row hover highlight.
- Metric cards: keep existing hover lift; add active scale feedback.
- Low-data satisfaction: with few or zero records, every card still reads as intentional and complete — never broken, blank, or error-like. User always sees what the number means and what happens next.

## Non-goals

- No backend, API, route, or data-shape change.
- No new dependency (no motion library). CSS transitions + existing Recharts only.
- No tabbed sections, no bento redesign, no new cards or sparklines.

## Constraints

- Keep `DashboardList` fixed heights so cards do not jump.
- Keep existing loading, error, and empty states per card.
- Keyboard accessible: toggles and chips are real buttons with visible focus rings and `aria-pressed`.
- Reduced motion: bar animation uses CSS transition only; respects via `motion-safe:` where Tailwind supports it, else stays harmless.

## Approaches considered

1. **Polish in place (picked).** Same layout/data, small interactive affordances. Lowest risk, one file.
2. Tabbed sections. Rejected: hides overview, more state/layout work.
3. Full bento redesign. Rejected: most code, new dependency, risks fixed-height layout.

## Low-data behavior (applies per card)

- Empty state = small icon + one plain sentence + existing next-step link, replacing bare muted text. Examples: Workforce — "No workforce history yet. Hires and exits will chart here month by month." Audit — "No audit activity recorded yet. User actions will appear here as they happen." Departments — "No departments yet. Add one to start building your organization." System access — "No system accounts yet. New user accounts will appear here."
- Near-empty is not empty: do not hide cards, charts, or bars when count is small (1–3 rows). Recharts renders 1–2 point series fine; bars show real share. Copy uses counts ("1 role · 1 user"), never percentages alone when total is tiny.
- All-zero trend (rows exist, every value 0): keep axes/legend, but add the "history will chart here" hint under the chart instead of a mysterious flat line.
- Audit filter guardrail: render severity chips only when 2+ severities exist. If a filter matches nothing, show "No Critical events yet." inside the list area — never a blank card.
- Fixed list heights stay (no card jump), but low-row lists are not padded with filler rows or fake data. No placeholder/sample numbers anywhere — real data only.
- Metric hints stay meaningful at zero: e.g. "of 0 on record" becomes "No employees on record yet" style copy derived from the same totals.

## Implementation sketch

- Local state only: `hiddenSeries: Set<"headcount"|"hires"|"exits">`, `auditFilter: "All"|severity`.
- Recharts: conditionally render Bar/Line series not in `hiddenSeries`; legend buttons toggle set, dim when hidden.
- Audit: derive filtered `recent` list before render; chips row under header when data present.
- Bars: mount at width 0, transition to target width via `useEffect` mounted flag + `transition-[width] duration-700`.
- Rows: `rounded-md px-2 -mx-2 hover:bg-muted/50` pattern, no height change.

## Verification

- `npm run build` (or typecheck script in `frontend/package.json`) passes.
- Manual check: legend toggles, audit chips filter, bars animate, empty/error states still render per card.
- Low-data check: with stubbed/real small data (0–3 rows, all-zero trend, single severity), every card shows guidance copy or a filtered-empty message — no blank card, no fake numbers.
