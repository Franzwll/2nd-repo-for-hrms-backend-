# Super Admin Dashboard — Design

Date: 2026-12-07
Scope: `frontend/src/routes/superadmin/index.tsx` (single page, frontend only)

## Intent

The current page is four KPI tiles plus a Dashboard/Announcement toggle. It gives a
count but no trend, no access signal, and no recent activity, so it reads like a menu
rather than a dashboard. The Super Admin needs one screen that answers three
questions: is the company staffed and stable, is system access controlled, and what
changed recently.

## Goals

- Look and behave like an operations dashboard: scannable in under ten seconds.
- Show only Super Admin concerns: workforce health, account/access health, audit
  activity, department staffing.
- Reuse the existing "Crimson & Ivory" design system and existing components.
- Work at 375, 768, 1024 and 1440 px with no horizontal scroll.

## Non-goals

- No backend change. `GET /dashboard/stats` already returns every value used here.
- No new dependency. `recharts`, `Card`, `Badge`, `Progress`, `DashboardList` exist.
- No recruitment funnel or screening charts. Those belong to the HR Admin dashboard.
- No date-range picker, export, or configurable widgets.

## Anti-goals

- Crowded card grid with more than six data blocks.
- Decorative gradients, glassmorphism, glow, emoji icons, or an icon in every corner.
- A button on every card. Links only where a real destination exists.

## Approaches considered

- **A. System console** — access and audit first, minimal org data. Fits a pure system
  owner, but hides workforce health the Super Admin also oversees.
- **B. Company + system overview (chosen)** — four KPIs, one workforce trend, one
  access panel, one audit feed, one department list, announcements. Six blocks.
- **C. Compact summary** — four KPIs, one trend, one feed. Cheapest, but too close to
  the current page to fix the "not a dashboard" complaint.

B was chosen: it covers both oversight duties without exceeding six blocks.

## Design

### Header

`PageHeader` with eyebrow "Super Admin", title "System Overview", one-line description.
No header action button. The Dashboard/Announcement tab switch is removed;
announcements become a card at the bottom of the page.

### Block 1 — KPI row (4 tiles)

Reuse the existing tile pattern (`rounded-xl`, icon chip, label, `font-display` value).
Each tile links to its module.

| Tile | Value | Sub-line |
|---|---|---|
| Active employees | `employees.active` | `of {employees.total} on record` |
| System users | `system_users.total` | `{inactive} inactive` |
| Open roles | `job_posts.open` | `{job_posts.total_applicants} applicants in pipeline` |
| In onboarding | `new_hires.total` | `{probationary} probationary` |

Grid: 1 col mobile, 2 col `sm`, 4 col `xl`.

### Block 2 — Workforce trend (2/3 width)

Mixed chart over `employees.trend_6m` / `trend_ytd`: line for `headcount`, bars for
`hires` and `exits`. Small 6M / YTD toggle in the card header (the only control on the
page). Inline legend as text swatches, not a recharts `Legend` box. Footer line:
`{hires sum} hires · {exits sum} exits this period`. Links to Employee Records.

### Block 3 — Access panel (1/3 width)

From `system_users`:

- Total users, and inactive count as a caution-toned value.
- Role mix: one row per role from `by_role`, with count, share bar (`Progress`), and
  percentage. No role is hidden; the list scrolls past six rows.
- Footer link "Manage users" to `/superadmin/users`.

No recent-login list here; it duplicates the audit feed's purpose.

### Block 4 — Audit activity (2/3 width)

`audit.recent` (six rows): severity dot + badge using the existing treatment in
`components/modules/AuditLogs.tsx`, action text, actor, relative time with absolute
time in `title`. Header shows `audit.total` events. Footer link "Open audit log".

### Block 5 — Departments (1/3 width)

List, not a table, so mobile needs no horizontal scroll. Row: department name, staff
count, open roles count, and a thin share bar of staff. Fixed five visible rows via
`DashboardList`. Footer link to Core HCM.

### Block 6 — Announcements

Existing `<AnnouncementsCard role="superadmin" />`, full width.

### Grid

```
xl: [ trend (2) | access (1) ]
xl: [ audit (2) | departments (1) ]
     [ announcements (full)    ]
```

`gap-4` between blocks, `space-y-4` between rows.

### Visual rules

- Existing tokens only: crimson `primary`, `gold` for the hires series, `success` /
  `caution` / `destructive` for status. No raw hex.
- Cards: `border-border/70`, no heavy shadow, no hover lift unless the card is a link.
- Chart: dashed `border` gridlines, 12 px muted axis labels, no chart title inside the
  SVG, tooltip styled from card/border tokens.
- Numbers use `font-display` with `tabular-nums`. Uppercase `.eyebrow` only in the page
  header, not on every card.
- Empty state: one muted sentence, no illustration.

### States

- Each block owns its skeleton (`StatCardsSkeleton`, `CardSkeleton`, `ListSkeleton`,
  fixed-height chart skeleton) so layout does not shift when data lands.
- `stats === null` renders skeletons; a failed request leaves skeletons replaced by a
  one-line muted error inside each block, never a blank page.
- One request: `dashboardApi.stats()`. No second call, no polling.

### Accessibility

- Charts wrapped in `role="img"` with an `aria-label` summarizing the series.
- The 6M/YTD toggle is a `role="group"` of two `aria-pressed` buttons, keyboard usable.
- Links have visible focus rings; severity is conveyed by text badge, not color alone.

## Left to the builder

- Exact chart composition (line vs. composed chart) within the stated encoding.
- Final copy strings and the relative-time formatter (use `date-fns`, already a dep).
- Whether the department share bar uses `Progress` or an inline div.

## Verification

- `npm run lint` and `npm run build` in `frontend/`.
- Manual render at 375, 768, 1024, 1440 px, light and dark.
- Check with empty API data (zeroed stats) that no block collapses or overflows.
