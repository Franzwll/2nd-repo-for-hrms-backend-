import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Briefcase, ShieldCheck, UserPlus, Users } from "lucide-react";
import { AnnouncementsCard } from "@/components/portal/AnnouncementsCard";
import { PageHeader } from "@/components/portal/PageHeader";
import { StatCardsSkeleton } from "@/components/ui/loading-skeletons";
import { dashboardApi } from "@/lib/api";
import type { ApiDashboardStats } from "@/lib/api";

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

function SuperAdminDashboard() {
  const [stats, setStats] = useState<ApiDashboardStats | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [range, setRange] = useState<TrendRange>("6m");

  useEffect(() => {
    let cancelled = false;
    dashboardApi
      .stats()
      .then((res) => {
        if (!cancelled) setStats(res.data);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const s = stats;
  const activeUsers = s?.system_users.by_status?.["Active"] ?? 0;
  const notActiveUsers = Math.max((s?.system_users.total ?? 0) - activeUsers, 0);
  const probationary = s?.new_hires.by_stage?.["Probationary"] ?? 0;

  const metrics = [
    {
      label: "Active employees",
      value: s?.employees.active ?? 0,
      hint: `of ${(s?.employees.total ?? 0).toLocaleString()} on record`,
      icon: Users,
      to: "/superadmin/employees" as const,
    },
    {
      label: "System users",
      value: s?.system_users.total ?? 0,
      hint: `${notActiveUsers} not active`,
      icon: ShieldCheck,
      to: "/superadmin/users" as const,
    },
    {
      label: "Open roles",
      value: s?.job_posts.open ?? 0,
      hint: `${(s?.job_posts.total_applicants ?? 0).toLocaleString()} applicants in pipeline`,
      icon: Briefcase,
      to: "/superadmin/recruitment" as const,
    },
    {
      label: "In onboarding",
      value: s?.new_hires.total ?? 0,
      hint: `${probationary} probationary`,
      icon: UserPlus,
      to: "/superadmin/onboarding" as const,
    },
  ];

  const loading = stats === null && !loadError;

  return (
    <div>
      <PageHeader
        eyebrow="Super Admin"
        title="System Overview"
        description="Workforce health, system access, and audit activity."
      />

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
              className="group flex w-full items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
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

      <div className="mt-4">
        <AnnouncementsCard role="superadmin" />
      </div>
    </div>
  );
}
