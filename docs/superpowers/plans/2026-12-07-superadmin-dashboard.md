# Super Admin Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the four-tile Super Admin landing page with a six-block operations dashboard built from data the API already returns.

**Architecture:** One route file (`frontend/src/routes/superadmin/index.tsx`) renders the page, matching the existing `admin/index.tsx` pattern. One fetch (`dashboardApi.stats()`) feeds every block. Blocks are inline sections of that file, not new components.

**Tech Stack:** React 19, TanStack Router, Tailwind v4 tokens, recharts, date-fns, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-07-superadmin-dashboard-design.md`

## Global Constraints

- Frontend only. Do not touch `backend-laravel/` or `nlp-service/`.
- Do not add a dependency. Use `recharts`, `date-fns`, `lucide-react`, and existing `components/ui` primitives.
- Colors come from tokens only: `var(--color-primary)`, `var(--color-gold)`, `var(--color-success)`, `var(--color-caution)`, `var(--color-destructive)`, `var(--color-border)`, `var(--color-muted-foreground)`. No raw hex, no gradients, no glass, no glow.
- Only one control on the page: the 6M / YTD toggle. No buttons beyond links that already have a destination.
- Do not show recruitment funnel, screening outcome, or applicant charts. Those are HR Admin concerns.
- Every number renders with `tabular-nums`; the page must not shift when data lands.
- No frontend test runner exists in `frontend/package.json`. Proof for each task is `npm run lint`, `npx tsc --noEmit`, and `npm run build`. Do not add vitest/jest.

## Review Focus

- Zeroed API data (fresh install): every block must render an empty state, never `NaN`, `Infinity%`, or a broken chart domain.
- A department or role with a count of 0 next to a non-zero total: share bars must show 0% width, not a sliver from a divide-by-zero.
- Timestamps that are `null` (system users who never logged in, audit rows with no actor time): render an em dash, not "Invalid Date".
- Long department and role names: must truncate with a title tooltip, not widen the card or overflow on mobile.
- Dark mode: chart axis labels, gridlines, and severity badges must stay readable on espresso; verify with the theme toggle.

---

### Task 1: Data layer, header, KPI row

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx` (replace file body)

**Interfaces:**
- Consumes: `dashboardApi.stats(): Promise<{ data: ApiDashboardStats }>`, `PageHeader` from `@/components/portal/PageHeader`, `StatCardsSkeleton` from `@/components/ui/loading-skeletons`.
- Produces: `type TrendRange = "6m" | "ytd"`, state `range`/`setRange`, and `const s = stats` in scope for later tasks. Removes `DashboardView`, `activeView`, `setActiveView`, and the `role="tablist"` block.
- Imports to add now (later tasks rely on them): `Link` from `@tanstack/react-router`, `PageHeader`, `Card`/`CardContent` from `@/components/ui/card`, `Progress` from `@/components/ui/progress`, `Badge` from `@/components/ui/badge`, `DashboardList` from `@/components/portal/DashboardList`, `formatDistanceToNow` from `date-fns`, and the lucide icons `Briefcase`, `ShieldCheck`, `UserPlus`, `Users`.

- [ ] **Step 1: Replace the page skeleton**

Keep the existing `Route` head meta, changing `title` to `"System Overview — Oxford Suites Makati HRMS"` and description to `"Workforce health, system access, and audit activity for the Super Admin."`.

Body shape:

```tsx
<PageHeader
  eyebrow="Super Admin"
  title="System Overview"
  description="Workforce health, system access, and audit activity."
/>

{/* KPI row */}
{/* Task 2: workforce trend */}
{/* Task 3: access panel */}
{/* Task 4: audit feed */}
{/* Task 5: departments */}
<AnnouncementsCard role="superadmin" />
```

- [ ] **Step 2: Add the fetch and error state**

```tsx
const [stats, setStats] = useState<ApiDashboardStats | null>(null);
const [loadError, setLoadError] = useState(false);
const [range, setRange] = useState<TrendRange>("6m");
```

`useEffect` calls `dashboardApi.stats()`, sets stats on success, sets `loadError` on failure. Keep the `cancelled` guard from the current file.

- [ ] **Step 3: Render the four KPI tiles**

Derive values, then map them through the existing tile markup (`rounded-xl border border-border/60 bg-card px-4 py-3.5`, icon chip `h-12 w-12 rounded-xl bg-primary/10 text-primary`, label `text-xs`, value `font-display text-[1.45rem] font-bold tabular-nums`):

```tsx
const activeUsers = s?.system_users.by_status?.["Active"] ?? 0;
const notActiveUsers = Math.max((s?.system_users.total ?? 0) - activeUsers, 0);
const probationary = s?.new_hires.by_stage?.["Probationary"] ?? 0;
```

| Label | Value | Sub-line | Icon | Link |
|---|---|---|---|---|
| Active employees | `employees.active` | `of {employees.total} on record` | `Users` | `/superadmin/employees` |
| System users | `system_users.total` | `{notActiveUsers} not active` | `ShieldCheck` | `/superadmin/users` |
| Open roles | `job_posts.open` | `{job_posts.total_applicants} applicants in pipeline` | `Briefcase` | `/superadmin/recruitment` |
| In onboarding | `new_hires.total` | `{probationary} probationary` | `UserPlus` | `/superadmin/onboarding` |

Sub-line renders as `text-[11px] text-muted-foreground` under the value. Grid: `grid gap-3 sm:grid-cols-2 xl:grid-cols-4`. Each tile is a `<Link to={...}>` wrapping the tile markup, not a `button` + `navigate`.

- [ ] **Step 4: Loading and error**

`stats === null && !loadError` renders `<StatCardsSkeleton count={4} />`. `loadError` renders one `text-sm text-muted-foreground` line: `"Couldn't load dashboard data. Refresh to try again."`

- [ ] **Step 5: Verify**

Run in `frontend/`: `npm run lint`, `npx tsc --noEmit`, `npm run build`.
Expected: all exit 0. Open `/superadmin` in dev; four tiles show real numbers and navigate.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/routes/superadmin/index.tsx
git commit -m "feat(superadmin): rebuild dashboard header and KPI row"
```

---

### Task 2: Workforce trend card

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx`

**Interfaces:**
- Consumes: `range`/`setRange` and `s` from Task 1.
- Produces: `const trend = range === "6m" ? s?.employees.trend_6m : s?.employees.trend_ytd` used only here.

- [ ] **Step 1: Render the card**

`<Card className="border-border/70">` spanning `xl:col-span-2`, inside `<CardContent className="p-4 sm:p-5">`.

Header row: `h2` `font-display text-base font-bold` text `"Workforce"`, plus the toggle:

```tsx
<div role="group" aria-label="Trend period" className="inline-flex rounded-lg border border-border/70 p-0.5">
  {/* two buttons, text-xs font-semibold px-2.5 py-1 rounded-md */}
  {/* aria-pressed={range === "6m"} / aria-pressed={range === "ytd"} */}
  {/* active: bg-primary text-primary-foreground; inactive: text-muted-foreground hover:text-foreground */}
</div>
```

Labels `6M` and `YTD`. No `role="tablist"`.

- [ ] **Step 2: Chart**

Height `h-64` (`mt-4`). `ResponsiveContainer` + `ComposedChart data={trend ?? []}`:

- `CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false}`
- `XAxis dataKey="month" fontSize={12} stroke="var(--color-muted-foreground)" tickLine={false}`
- `YAxis allowDecimals={false} fontSize={12} stroke="var(--color-muted-foreground)" tickLine={false} width={32}`
- `Tooltip contentStyle={{ background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 }}`
- `Bar dataKey="hires" name="Hires" fill="var(--color-gold)" radius={[3, 3, 0, 0]} maxBarSize={18}`
- `Bar dataKey="exits" name="Exits" fill="var(--color-destructive)" radius={[3, 3, 0, 0]} maxBarSize={18}`
- `Line type="monotone" dataKey="headcount" name="Headcount" stroke="var(--color-primary)" strokeWidth={2} dot={false}`

Wrap the chart div with `role="img"` and `aria-label` of the form `` `Headcount, hires and exits over the last ${range === "6m" ? 6 : 12} months` ``.

- [ ] **Step 3: Inline legend and footer**

Legend as text, not recharts `Legend`: three `<span>` items with an `h-2 w-2 rounded-full` swatch and the series name, `text-[11px] text-muted-foreground`.

Footer under the chart: sum `hires` and `exits` across `trend`, render `{hires} hires · {exits} exits this period` at `text-xs text-muted-foreground`, with the numbers in `font-semibold text-foreground`.

- [ ] **Step 4: Loading and empty**

Loading: `<Skeleton className="mt-4 h-64 rounded-xl" />`. Empty (`trend.length === 0`): `text-sm text-muted-foreground` line `"No workforce history yet."` instead of the chart.

- [ ] **Step 5: Verify**

Run `npm run lint`, `npx tsc --noEmit`, `npm run build`. In dev, toggle 6M/YTD and confirm the x-axis changes from 6 to 12 labels.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/routes/superadmin/index.tsx
git commit -m "feat(superadmin): add workforce trend chart with 6M/YTD toggle"
```

---

### Task 3: Access panel

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx`

**Interfaces:**
- Consumes: `s.system_users.{total, by_role, by_status}` from Task 1.
- Produces: nothing later tasks use.

- [ ] **Step 1: Render the card**

`<Card className="border-border/70">`, one column in the xl grid (`xl:col-span-1`). Header `h2` `"System access"` plus a `Link` to `/superadmin/users` styled `text-xs font-medium text-primary hover:underline` with text `"Manage users"`.

- [ ] **Step 2: Summary line**

Two stacked values side by side:

- Total: `system_users.total`, label `"Users"`.
- Not active: `notActiveUsers` (same derivation as Task 1), label `"Not active"`, value class `text-caution`.

Both `font-display text-2xl font-bold tabular-nums` with `text-[11px] text-muted-foreground` labels.

- [ ] **Step 3: Role mix list**

`Object.entries(s.system_users.by_role)` mapped to `{ name, count }`, sorted by count descending, rendered inside `<DashboardList rowHeight={46} visibleRows={6}>`. Each row:

```tsx
<li key={name}>
  <div className="flex items-center justify-between gap-2 text-sm">
    <span className="truncate" title={name}>{name}</span>
    <span className="shrink-0 tabular-nums text-muted-foreground">{count}</span>
  </div>
  <Progress value={pct} className="mt-1.5 h-1.5" />
</li>
```

`pct = total > 0 ? Math.round((count / total) * 100) : 0`, where `total` is the sum of role counts (guard with `|| 1` only for the divisor, never for the displayed total).

- [ ] **Step 4: Empty state**

If there are no roles, one `text-sm text-muted-foreground` line: `"No system accounts yet."`

- [ ] **Step 5: Verify**

Run `npm run lint`, `npx tsc --noEmit`, `npm run build`. In dev, check that every role row shows a percentage and that a role with count 0 renders an empty bar.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/routes/superadmin/index.tsx
git commit -m "feat(superadmin): add system access panel"
```

---

### Task 4: Audit activity feed

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx`

**Interfaces:**
- Consumes: `s.audit.{total, recent}`, where each entry is `{ id, action, severity, user, timestamp }`.
- Produces: nothing later tasks use.

- [ ] **Step 1: Render the card**

`<Card className="border-border/70">` spanning `xl:col-span-2`. Header: `h2` `"Audit activity"`, subtitle `{audit.total.toLocaleString()} events recorded` at `text-xs text-muted-foreground`, and a `Link` to `/superadmin/audit` labelled `"Open audit log"`.

- [ ] **Step 2: Rows**

`<DashboardList rowHeight={56} visibleRows={6}>` over `s.audit.recent`. Row:

- Left: severity dot `h-2 w-2 rounded-full` — `destructive` for `Critical`, `warning` for `Warning`, `muted-foreground/50` otherwise.
- Middle: `action` (`text-sm font-medium truncate`, `title={action}`), then `user` (`text-xs text-muted-foreground truncate`).
- Right: relative time, `text-xs text-muted-foreground whitespace-nowrap`, `title` = `new Date(timestamp).toLocaleString()`.

Relative time helper at module scope:

```tsx
function relativeTime(iso: string | null): string {
  if (!iso) return "—";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "—";
  return formatDistanceToNow(then, { addSuffix: true });
}
```

Import `formatDistanceToNow` from `date-fns`.

- [ ] **Step 3: Severity badge**

Reuse the treatment already in `frontend/src/components/modules/AuditLogs.tsx:518-529` (outline `Badge`, `border-destructive/30 bg-destructive/15 text-destructive`, `border-warning/40 bg-warning/20 text-warning-foreground`, otherwise `border-border text-muted-foreground`, all `text-[10px]`). Render it next to the action, not instead of the dot.

- [ ] **Step 4: Empty and null states**

Empty: one line `"No audit activity recorded yet."` A `null` timestamp renders `—`, never "Invalid Date".

- [ ] **Step 5: Verify**

Run `npm run lint`, `npx tsc --noEmit`, `npm run build`. In dev, hover a timestamp and confirm the absolute time tooltip.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/routes/superadmin/index.tsx
git commit -m "feat(superadmin): add audit activity feed"
```

---

### Task 5: Departments list

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx`

**Interfaces:**
- Consumes: `s.departments`, each `{ name, staff, open }`.
- Produces: nothing later tasks use.

- [ ] **Step 1: Render the card**

`<Card className="border-border/70">`, one column (`xl:col-span-1`). Header `h2` `"Departments"` plus `Link` to `/superadmin/dept-pos` labelled `"Manage"`.

- [ ] **Step 2: Rows**

Sort by `staff` descending. Render inside `<DashboardList rowHeight={52} visibleRows={5}>` as a list, not a table:

```tsx
<li key={name} className="flex items-center justify-between gap-3">
  <div className="min-w-0 flex-1">
    <p className="truncate text-sm font-medium" title={name}>{name}</p>
    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div className="h-full bg-primary/70" style={{ width: `${pct}%` }} />
    </div>
  </div>
  <div className="shrink-0 text-right">
    <p className="text-sm font-semibold tabular-nums">{staff}</p>
    <p className="text-[11px] text-muted-foreground">{open} open</p>
  </div>
</li>
```

`pct = maxStaff > 0 ? Math.round((staff / maxStaff) * 100) : 0`, where `maxStaff` is the largest `staff` in the list (bar is relative to the biggest department, not the total).

- [ ] **Step 3: Empty state**

If `departments.length === 0`: `"No departments yet."`

- [ ] **Step 4: Verify**

Run `npm run lint`, `npx tsc --noEmit`, `npm run build`. In dev at 375 px, confirm no horizontal scroll and that names truncate.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/routes/superadmin/index.tsx
git commit -m "feat(superadmin): add department staffing list"
```

---

### Task 6: Announcements, grid, and final pass

**Files:**
- Modify: `frontend/src/routes/superadmin/index.tsx`

**Interfaces:**
- Consumes: everything from Tasks 1-5.
- Produces: finished page.

- [ ] **Step 1: Announcements card**

Render `<AnnouncementsCard role="superadmin" />` below the last grid row, full width, `mt-4`. Remove the old toggle branch entirely; confirm no `activeView`, `DashboardView`, `Megaphone`, `LayoutDashboard`, or `cn` import remains unused.

- [ ] **Step 2: Grid**

Wrap Tasks 2-5 in two rows:

```tsx
<div className="mt-4 grid gap-4 xl:grid-cols-3">
  {/* trend: xl:col-span-2, access: xl:col-span-1 */}
</div>
<div className="mt-4 grid gap-4 xl:grid-cols-3">
  {/* audit: xl:col-span-2, departments: xl:col-span-1 */}
</div>
```

At `< xl` everything stacks in one column in DOM order: trend, access, audit, departments.

- [ ] **Step 3: Empty-data pass**

Force the zero case by temporarily passing `data: {} as ApiDashboardStats` into the setter, or by reading the components with an empty object. Confirm: KPI values show `0`, share bars are 0% wide, chart shows the empty line, no `NaN` or `Infinity` renders. Revert the temporary change.

- [ ] **Step 4: Full verification**

In `frontend/`:

```bash
npm run lint
npx tsc --noEmit
npm run build
```

Expected: all exit 0.

Manual: `/superadmin` at 375, 768, 1024, 1440 px; light and dark; keyboard-tab the KPI tiles, the 6M/YTD toggle, and every footer link. No horizontal scroll, focus rings visible, chart labels legible in dark mode.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/routes/superadmin/index.tsx
git commit -m "feat(superadmin): finish dashboard layout and states"
```
