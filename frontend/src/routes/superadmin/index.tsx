import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Briefcase,
  Building2,
  ChevronDown,
  Inbox,
  LayoutDashboard,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnnouncementsCard } from "@/components/portal/AnnouncementsCard";
import { DashboardList } from "@/components/portal/DashboardList";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListSkeleton, Skeleton, StatCardsSkeleton } from "@/components/ui/loading-skeletons";
import { Progress } from "@/components/ui/progress";
import { dashboardApi } from "@/lib/api";
import type { ApiDashboardStats } from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/superadmin/")({
  head: () => ({
    meta: [
      { title: "System Overview — Oxford Suites Makati HRMS" },
      {
        name: "description",
        content: "Workforce health, system access, and audit activity for the Super Admin.",
      },
      { property: "og:title", content: "System Overview — Oxford Suites Makati HRMS" },
      {
        property: "og:description",
        content: "Workforce health, system access, and audit activity for the Super Admin.",
      },
    ],
  }),
  component: SuperAdminDashboard,
});

type TrendRange = "6m" | "ytd";
type DashboardView = "dashboard" | "announcement";
type SeriesKey = "headcount" | "hires" | "exits";

function EmptyNote({
  icon: Icon,
  title,
  hint,
}: {
  icon: typeof Users;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 py-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="h-4.5 w-4.5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-foreground">{title}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
      </span>
    </div>
  );
}

function AuditChips({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label="Filter audit by severity"
    >
      {["All", ...options].map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={
            value === option
              ? "cursor-pointer rounded-full bg-primary-strong px-2.5 py-1 text-[11px] font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              : "cursor-pointer rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          }
        >
          {option}
        </button>
      ))}
    </div>
  );
}

function relativeTime(iso: string | null): string {
  if (!iso) return "—";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "—";
  return formatDistanceToNow(then, { addSuffix: true });
}

function absoluteTime(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const then = new Date(iso);
  return Number.isNaN(then.getTime()) ? undefined : then.toLocaleString();
}

function severityDotClass(severity: string): string {
  if (severity === "Critical") return "bg-destructive";
  if (severity === "Warning") return "bg-warning";
  return "bg-muted-foreground/50";
}

function severityBadgeClass(severity: string): string {
  if (severity === "Critical")
    return "border-destructive/30 bg-destructive/15 text-destructive text-[10px]";
  if (severity === "Warning")
    return "border-warning/40 bg-warning/20 text-warning-foreground text-[10px] dark:text-warning";
  return "border-border text-muted-foreground text-[10px]";
}

function SuperAdminDashboard() {
  const [stats, setStats] = useState<ApiDashboardStats | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [range, setRange] = useState<TrendRange>("6m");
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const yearOptions = Array.from(
    { length: Math.max(currentYear - 2015 + 1, 1) },
    (_, i) => currentYear - i,
  );
  const [activeView, setActiveView] = useState<DashboardView>("dashboard");
  const [hiddenSeries, setHiddenSeries] = useState<SeriesKey[]>([]);
  const [auditFilter, setAuditFilter] = useState<string>("All");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (!stats) return;
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, [stats]);

  const toggleSeries = (key: SeriesKey) =>
    setHiddenSeries((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    dashboardApi
      .stats(selectedYear)
      .then((res) => {
        if (!cancelled) setStats(res.data);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYear]);

  const s = stats;
  const activeUsers = s?.system_users.by_status?.["Active"] ?? 0;
  const notActiveUsers = Math.max((s?.system_users.total ?? 0) - activeUsers, 0);
  const probationary = s?.new_hires.by_stage?.["Probationary"] ?? 0;

  const metrics = [
    {
      label: "Active employees",
      value: s?.employees.active ?? 0,
      hint:
        (s?.employees.total ?? 0) === 0
          ? "No employees on record yet"
          : `of ${(s?.employees.total ?? 0).toLocaleString()} on record`,
      icon: Users,
      to: "/superadmin/employees" as const,
    },
    {
      label: "System users",
      value: s?.system_users.total ?? 0,
      hint:
        (s?.system_users.total ?? 0) === 0
          ? "No system accounts yet"
          : `${notActiveUsers} not active`,
      icon: ShieldCheck,
      to: "/superadmin/users" as const,
    },
    {
      label: "Open roles",
      value: s?.job_posts.open ?? 0,
      hint:
        (s?.job_posts.total_applicants ?? 0) === 0
          ? "No applicants in pipeline yet"
          : `${(s?.job_posts.total_applicants ?? 0).toLocaleString()} applicants in pipeline`,
      icon: Briefcase,
      to: "/superadmin/recruitment" as const,
    },
    {
      label: "In onboarding",
      value: s?.new_hires.total ?? 0,
      hint: (s?.new_hires.total ?? 0) === 0 ? "No new hires yet" : `${probationary} probationary`,
      icon: UserPlus,
      to: "/superadmin/onboarding" as const,
    },
  ];

  const loading = stats === null && !loadError;

  const trendRows = (range === "6m" ? s?.employees.trend_6m : s?.employees.trend_ytd) ?? [];
  const periodHires = trendRows.reduce((sum, row) => sum + row.hires, 0);
  const periodExits = trendRows.reduce((sum, row) => sum + row.exits, 0);
  const trendAllZero =
    trendRows.length > 0 &&
    trendRows.every((row) => row.hires === 0 && row.exits === 0 && row.headcount === 0);
  const seriesLegend: { key: SeriesKey; name: string; color: string }[] = [
    { key: "headcount", name: "Headcount", color: "var(--color-primary)" },
    { key: "hires", name: "Hires", color: "var(--color-gold)" },
    { key: "exits", name: "Exits", color: "var(--color-destructive)" },
  ];
  const auditRecent = s?.audit.recent ?? [];
  const auditSeverities = ["Critical", "Warning", "Info"].filter((sev) =>
    auditRecent.some((entry) => entry.severity === sev),
  );
  const filteredAudit =
    auditFilter === "All"
      ? auditRecent
      : auditRecent.filter((entry) => entry.severity === auditFilter);
  const tooltipStyle = {
    background: "var(--color-card)",
    border: "1px solid var(--color-border)",
    borderRadius: 8,
    fontSize: 12,
  };

  const roleRows = Object.entries(s?.system_users.by_role ?? {})
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const roleBase = roleRows.reduce((sum, role) => sum + role.count, 0) || 1;

  const ROLE_COLORS = [
    "var(--color-chart-1)",
    "var(--color-chart-2)",
    "var(--color-chart-3)",
    "var(--color-chart-4)",
    "var(--color-chart-5)",
    "var(--color-gold)",
    "var(--color-caution)",
  ];
  const netHires = periodHires - periodExits;

  const departments = [...(s?.departments ?? [])].sort((a, b) => b.staff - a.staff);
  const maxStaff = departments.reduce((max, dept) => Math.max(max, dept.staff), 0);
  const totalStaff = departments.reduce((sum, dept) => sum + dept.staff, 0);
  const totalOpen = departments.reduce((sum, dept) => sum + dept.open, 0);

  return (
    <div className="space-y-4">
      <div className="-mx-1 mb-2 px-1 pb-1 pt-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center text-primary">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-11 w-11 fill-current">
                <rect x="3" y="3" width="8" height="8" rx="1" />
                <rect x="13" y="3" width="8" height="8" rx="1" />
                <rect x="3" y="13" width="8" height="8" rx="1" />
                <rect x="13" y="13" width="8" height="8" rx="1" />
              </svg>
            </span>
            <div>
              <h1 className="font-display text-[1.8rem] font-bold leading-tight tracking-tight sm:text-[2rem]">
                System Dashboard
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Workforce health, system access, and audit activity.
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="System Dashboard view"
            className="inline-flex shrink-0 items-center gap-1 self-start rounded-xl border border-border/70 bg-card p-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:mt-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "dashboard"}
              onClick={() => setActiveView("dashboard")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                activeView === "dashboard"
                  ? "bg-primary-strong text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "announcement"}
              onClick={() => setActiveView("announcement")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                activeView === "announcement"
                  ? "bg-primary-strong text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <Megaphone className="h-3.5 w-3.5" />
              Announcement
            </button>
          </div>
        </div>
      </div>

      {activeView === "announcement" ? (
        <AnnouncementsCard role="superadmin" />
      ) : (
        <>
          {loading ? (
            <StatCardsSkeleton count={4} />
          ) : loadError ? (
            <p className="text-sm text-muted-foreground">
              Couldn't load dashboard data. Refresh to try again.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {metrics.map((m) => (
                <Link
                  key={m.label}
                  to={m.to}
                  className="group flex w-full items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <m.icon className="h-6 w-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-muted-foreground">
                      {m.label}
                    </span>
                    <span className="mt-1 block font-display text-[1.45rem] font-bold leading-none tabular-nums text-foreground">
                      {m.value.toLocaleString()}
                    </span>
                    <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                      {m.hint}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Card className="border-border/70 xl:col-span-2">
              <CardContent className="flex h-full flex-col p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold">Workforce</h2>
                    {!loading && !loadError && trendRows.length > 0 && (
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {periodHires} hires · {periodExits} exits ·{" "}
                        <span className="font-semibold text-foreground">
                          {netHires >= 0 ? "+" : ""}
                          {netHires} net
                        </span>{" "}
                        this period
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {range === "ytd" && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label="Select chart year"
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-semibold tabular-nums text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                          >
                            {selectedYear}
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="max-h-64 overflow-y-auto">
                          <DropdownMenuRadioGroup
                            value={String(selectedYear)}
                            onValueChange={(value) => setSelectedYear(Number(value))}
                          >
                            {yearOptions.map((year) => (
                              <DropdownMenuRadioItem key={year} value={String(year)}>
                                <span className="tabular-nums">
                                  {year}
                                  {year === currentYear ? " (current)" : ""}
                                </span>
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    <div
                      role="group"
                      aria-label="Trend period"
                      className="inline-flex rounded-lg border border-border/70 p-0.5"
                    >
                      {(
                        [
                          { id: "6m", label: "6M" },
                          { id: "ytd", label: "12M" },
                        ] as const
                      ).map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={range === option.id}
                          onClick={() => setRange(option.id)}
                          className={
                            range === option.id
                              ? "cursor-pointer rounded-md bg-primary-strong px-2.5 py-1 text-xs font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                              : "cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                          }
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {loadError ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Couldn't load workforce data. Refresh to try again.
                  </p>
                ) : loading ? (
                  <Skeleton
                    className="mt-4 h-64 rounded-xl"
                    aria-busy="true"
                    aria-label="Loading workforce chart"
                  />
                ) : trendRows.length === 0 ? (
                  <div className="mt-4">
                    <EmptyNote
                      icon={TrendingUp}
                      title="No workforce history yet"
                      hint="Hires and exits will chart here month by month as your workforce grows."
                    />
                  </div>
                ) : (
                  <>
                    <div
                      className="mt-4 min-h-56 flex-1"
                      role="img"
                      aria-label={`Headcount, hires and exits over the last ${range === "6m" ? 6 : 12} months`}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={trendRows}>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--color-border)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="month"
                            fontSize={12}
                            stroke="var(--color-muted-foreground)"
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            domain={[0, (dataMax: number) => Math.max(dataMax, 1)]}
                            fontSize={12}
                            stroke="var(--color-muted-foreground)"
                            tickLine={false}
                            width={32}
                          />
                          <Tooltip contentStyle={tooltipStyle} />
                          {!hiddenSeries.includes("hires") && (
                            <Bar
                              dataKey="hires"
                              name="Hires"
                              fill="var(--color-gold)"
                              radius={[3, 3, 0, 0]}
                              maxBarSize={18}
                            />
                          )}
                          {!hiddenSeries.includes("exits") && (
                            <Bar
                              dataKey="exits"
                              name="Exits"
                              fill="var(--color-destructive)"
                              radius={[3, 3, 0, 0]}
                              maxBarSize={18}
                            />
                          )}
                          {!hiddenSeries.includes("headcount") && (
                            <Line
                              type="monotone"
                              dataKey="headcount"
                              name="Headcount"
                              stroke="var(--color-primary)"
                              strokeWidth={2}
                              dot={false}
                            />
                          )}
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {seriesLegend.map((item) => {
                        const hidden = hiddenSeries.includes(item.key);
                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-pressed={!hidden}
                            onClick={() => toggleSeries(item.key)}
                            title={hidden ? `Show ${item.name}` : `Hide ${item.name}`}
                            className={cn(
                              "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                              hidden && "opacity-45",
                            )}
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ background: item.color }}
                            />
                            {item.name}
                          </button>
                        );
                      })}
                      <span className="text-[11px] text-muted-foreground/70">
                        Click to show or hide
                      </span>
                    </div>

                    {trendAllZero && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        No hires or exits recorded in this period yet — activity will chart here as
                        it happens.
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/70 xl:col-span-1">
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold">System access</h2>
                  <Link
                    to="/superadmin/users"
                    className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    Manage users
                  </Link>
                </div>

                <div className="mt-3 flex items-end gap-6">
                  <div>
                    <p className="font-display text-2xl font-bold tabular-nums">
                      {(s?.system_users.total ?? 0).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Users</p>
                  </div>
                  <div>
                    <p className="font-display text-2xl font-bold tabular-nums text-caution">
                      {notActiveUsers}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Not active</p>
                  </div>
                </div>

                {loadError ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Couldn't load system accounts. Refresh to try again.
                  </p>
                ) : loading ? (
                  <div style={{ height: 184 }} className="mt-4">
                    <ListSkeleton items={4} />
                  </div>
                ) : roleRows.length === 0 ? (
                  <div className="mt-4">
                    <EmptyNote
                      icon={ShieldCheck}
                      title="No system accounts yet"
                      hint="New user accounts and their roles will appear here."
                    />
                  </div>
                ) : (
                  <>
                    <div
                      className="mt-2 h-28 shrink-0"
                      role="img"
                      aria-label={`System users by role. Total ${roleBase} users.`}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={roleRows}
                            dataKey="count"
                            nameKey="name"
                            innerRadius={34}
                            outerRadius={50}
                            paddingAngle={2}
                            strokeWidth={0}
                          >
                            {roleRows.map((role, index) => (
                              <Cell
                                key={role.name}
                                fill={ROLE_COLORS[index % ROLE_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <DashboardList
                      rowHeight={46}
                      visibleRows={4}
                      className="mt-4 overflow-x-hidden"
                    >
                      <ul className="space-y-3">
                        {roleRows.map((role) => {
                          const pct = Math.round((role.count / roleBase) * 100);
                          return (
                            <li
                              key={role.name}
                              className="-mx-2 rounded-md px-2 py-1 transition-colors hover:bg-muted/50"
                            >
                              <div className="flex items-center justify-between gap-2 text-sm">
                                <span className="truncate" title={role.name}>
                                  {role.name}
                                </span>
                                <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                  {role.count} · {pct}%
                                </span>
                              </div>
                              <Progress
                                value={mounted ? pct : 0}
                                aria-label={`${role.name} share`}
                                className="mt-1.5 h-1.5"
                              />
                            </li>
                          );
                        })}
                      </ul>
                    </DashboardList>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <Card className="border-border/70 xl:col-span-2">
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold">Audit activity</h2>
                    <p className="text-xs text-muted-foreground">
                      {(s?.audit.total ?? 0).toLocaleString()} events recorded
                    </p>
                  </div>
                  <Link
                    to="/superadmin/audit"
                    className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    Open audit log
                  </Link>
                </div>

                {loadError ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Couldn't load audit activity. Refresh to try again.
                  </p>
                ) : loading ? (
                  <div style={{ height: 312 }} className="mt-4">
                    <ListSkeleton items={5} />
                  </div>
                ) : auditRecent.length === 0 ? (
                  <div className="mt-4">
                    <EmptyNote
                      icon={Inbox}
                      title="No audit activity recorded yet"
                      hint="User actions will appear here as they happen, newest first."
                    />
                  </div>
                ) : filteredAudit.length === 0 ? (
                  <>
                    {auditSeverities.length >= 2 && (
                      <AuditChips
                        options={auditSeverities}
                        value={auditFilter}
                        onChange={setAuditFilter}
                      />
                    )}
                    <div className="mt-4">
                      <EmptyNote
                        icon={Inbox}
                        title={`No ${auditFilter} events yet`}
                        hint="Nothing matches this filter right now. Switch back to All to see every event."
                      />
                    </div>
                  </>
                ) : (
                  <>
                    {auditSeverities.length >= 2 && (
                      <AuditChips
                        options={auditSeverities}
                        value={auditFilter}
                        onChange={setAuditFilter}
                      />
                    )}
                    <DashboardList
                      rowHeight={52}
                      visibleRows={6}
                      className="mt-4 overflow-x-hidden"
                    >
                      <ul className="relative space-y-1 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border">
                        {filteredAudit.map((entry) => (
                          <li
                            key={entry.id}
                            className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1 transition-colors hover:bg-muted/50"
                          >
                            <span className="relative z-10 flex shrink-0 justify-center rounded-full bg-card px-1 py-1">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${severityDotClass(entry.severity)}`}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-sm font-medium" title={entry.action}>
                                  {entry.action}
                                </p>
                                <Badge
                                  variant="outline"
                                  className={severityBadgeClass(entry.severity)}
                                >
                                  {entry.severity}
                                </Badge>
                              </div>
                              <p className="truncate text-xs text-muted-foreground">{entry.user}</p>
                            </div>
                            <span
                              className="shrink-0 whitespace-nowrap text-xs text-muted-foreground"
                              title={absoluteTime(entry.timestamp)}
                            >
                              {relativeTime(entry.timestamp)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </DashboardList>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/70 xl:col-span-1">
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold">Departments</h2>
                    {!loading && !loadError && departments.length > 0 && (
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {totalStaff} staff · {totalOpen} open across {departments.length}{" "}
                        {departments.length === 1 ? "department" : "departments"}
                      </p>
                    )}
                  </div>
                  <Link
                    to="/superadmin/dept-pos"
                    search={{ highlight: undefined }}
                    className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    Manage
                  </Link>
                </div>

                {loadError ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Couldn't load departments. Refresh to try again.
                  </p>
                ) : loading ? (
                  <div style={{ height: 300 }} className="mt-4">
                    <ListSkeleton items={4} />
                  </div>
                ) : departments.length === 0 ? (
                  <div className="mt-4">
                    <EmptyNote
                      icon={Building2}
                      title="No departments yet"
                      hint="Add a department to start building your organization. Staff counts will appear here."
                    />
                  </div>
                ) : (
                  <>
                    <DashboardList
                      rowHeight={100}
                      visibleRows={3}
                      className="mt-4 overflow-x-hidden"
                    >
                      <ul className="grid grid-cols-2 gap-2">
                        {departments.map((dept, index) => (
                          <li
                            key={dept.name}
                            className="rounded-xl border border-border/60 bg-muted/20 p-2.5 transition-colors hover:border-primary/40 hover:bg-muted/40"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={cn(
                                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                                  index === 0
                                    ? "bg-gold text-gold-foreground"
                                    : "bg-primary/10 text-primary",
                                )}
                              >
                                {index + 1}
                              </span>
                              {dept.open > 0 ? (
                                <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold tabular-nums text-primary">
                                  {dept.open} open
                                </span>
                              ) : (
                                <span className="shrink-0 text-[10px] text-muted-foreground">
                                  Fully staffed
                                </span>
                              )}
                            </div>
                            <p
                              className="mt-1.5 truncate text-sm font-medium leading-tight"
                              title={dept.name}
                            >
                              {dept.name}
                            </p>
                            <div className="mt-0.5 flex items-baseline gap-1">
                              <span className="text-lg font-bold tabular-nums leading-none">
                                {dept.staff}
                              </span>
                              <span className="text-[11px] text-muted-foreground">staff</span>
                              {totalStaff > 0 && (
                                <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">
                                  {Math.round((dept.staff / totalStaff) * 100)}%
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-primary to-gold transition-[width] duration-700 ease-out motion-reduce:transition-none"
                                style={{
                                  width: `${
                                    mounted && maxStaff > 0
                                      ? Math.round((dept.staff / maxStaff) * 100)
                                      : 0
                                  }%`,
                                }}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </DashboardList>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
