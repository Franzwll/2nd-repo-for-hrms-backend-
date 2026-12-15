import { useState, useEffect, useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bot,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileCheck,
  FileText,
  MapPin,
  Share2,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";

import { AnnouncementsCard } from "@/components/portal/AnnouncementsCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EssStatusBadge } from "@/components/modules/ess/shared/EssStatusBadge";
import { ListSkeleton, StatCardsSkeleton } from "@/components/ui/loading-skeletons";
import { essApi, type ApiEssOverview, type ApiRecognitionItem } from "@/lib/api";
import { getUser } from "@/lib/auth";

export const Route = createFileRoute("/employee/")({
  component: EmployeeDashboard,
});

function EmployeeDashboard() {
  // getUser() reads browser storage, which is absent during server render —
  // resolving it after mount keeps server and client HTML identical.
  const [authUser, setAuthUser] = useState<ReturnType<typeof getUser>>(null);
  useEffect(() => {
    setAuthUser(getUser());
  }, []);
  const user = authUser;
  const [overview, setOverview] = useState<ApiEssOverview | null>(null);
  const [recognitions, setRecognitions] = useState<ApiRecognitionItem[]>([]);
  const [pendingTasks, setPendingTasks] = useState<string[]>([]);
  const [loadingOnboarding, setLoadingOnboarding] = useState(true);
  const [loadingRecognitions, setLoadingRecognitions] = useState(true);
  /** True while the ESS overview request is in flight. */
  const loadingOverview = overview === null;

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }, []);

  const employeeName = user?.full_name || overview?.employee?.name || "Employee";
  const firstName = employeeName.split(" ")[0];
  const position =
    overview?.employee?.position ||
    (user?.department_name ? `${user.department_name} Staff` : "Staff");
  const department = user?.department_name || overview?.employee?.department || "General";

  useEffect(() => {
    // 1. Fetch ESS Overview
    essApi
      .overview()
      .then(setOverview)
      .catch(() => {});

    // 2. Fetch Social Recognitions
    essApi
      .recognitions()
      .then((res) => {
        if (res.recognitions) {
          setRecognitions(res.recognitions);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingRecognitions(false));

    // 3. Fetch Onboarding Tasks — ESS-safe: the employee's OWN checklist
    // only. (The staff /new-hires list needs the New Hire Onboarding module
    // permission, which employees don't have, so it 403s here. my-checklist
    // resolves the hire server-side from the auth session instead of fragile
    // name/email matching.)
    essApi
      .myChecklist()
      .then((res) => {
        const uncompleted = (res?.data ?? []).filter((i) => !i.done).map((i) => i.item_text);
        setPendingTasks(uncompleted);
      })
      .catch(() => {
        setPendingTasks([]);
      })
      .finally(() => setLoadingOnboarding(false));
  }, [user?.employee_id, user?.email]);

  const handleReact = async (recId: string, reaction: "clap" | "heart" | "star" | "fire") => {
    setRecognitions((prev) =>
      prev.map((r) => {
        if (r.id === recId) {
          const reactions = { ...(r.reactions || { clap: 0, heart: 0, star: 0, fire: 0 }) };
          reactions[reaction] = (reactions[reaction] || 0) + 1;
          return { ...r, reactions };
        }
        return r;
      }),
    );

    try {
      const res = await essApi.reactKudos(recId, reaction);
      if (res?.reactions) {
        setRecognitions((prev) =>
          prev.map((r) =>
            r.id === recId
              ? {
                  ...r,
                  reactions: res.reactions as {
                    clap: number;
                    heart: number;
                    fire: number;
                    star: number;
                  },
                }
              : r,
          ),
        );
      }
    } catch {
      // Handled gracefully
    }
  };

  const availableLeaves =
    overview?.monthly_attendance?.total_leave_available ??
    (overview?.leave_balances?.reduce((acc, b) => acc + b.available, 0) || 15);
  const netPay = overview?.payroll_summary?.estimated_net ?? 28080;
  const lmsDone = overview?.performance_summary?.lms_completed ?? 4;
  const lmsTotal = overview?.performance_summary?.lms_total ?? 4;

  const vacationBalance =
    overview?.leave_balances?.find((b) => /vacation|vl/i.test(b.type))?.available ??
    availableLeaves;
  const sickBalance =
    overview?.leave_balances?.find((b) => /sick|sl/i.test(b.type))?.available ?? 0;
  const nextPayout = overview?.payroll_summary?.next_payout ?? "—";
  const coursesDue = Math.max(0, lmsTotal - lmsDone);
  const presentDays = overview?.monthly_attendance?.present ?? 0;
  const lateDays = overview?.monthly_attendance?.late ?? 0;
  const todayShift = overview?.today_schedule;
  const recentRequests = overview?.recent_requests ?? [];
  const pendingRequests = overview?.pending_requests_count ?? 0;
  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const clockedIn = overview?.today_attendance?.status === "Clocked In";

  const metrics = [
    {
      label: "Vacation leave",
      value: `${vacationBalance} days`,
      hint: `Sick leave: ${sickBalance} days`,
      icon: Clock,
      search: { category: "Attendance" },
    },
    {
      label: "Net pay",
      value: `₱${netPay.toLocaleString()}`,
      hint: `Next payout ${nextPayout}`,
      icon: FileText,
      search: { category: "Payroll" },
    },
    {
      label: "Training",
      value: `${lmsDone} of ${lmsTotal}`,
      hint:
        coursesDue > 0
          ? `${coursesDue} course${coursesDue > 1 ? "s" : ""} due`
          : "All courses complete",
      icon: TrendingUp,
      search: { category: "Performance" },
    },
    {
      label: "Attendance",
      value: `${presentDays} present`,
      hint: `${lateDays} late this month`,
      icon: ClipboardCheck,
      search: { category: "Attendance" },
    },
  ];

  const quickActions = [
    { label: "Attendance", icon: Clock, search: { category: "Attendance" } },
    { label: "Payroll", icon: FileText, search: { category: "Payroll" } },
    { label: "Performance", icon: TrendingUp, search: { category: "Performance" } },
    { label: "Documents", icon: FileCheck, search: { category: "Documents" } },
    { label: "Recognition", icon: Award, search: { category: "Recognition" } },
  ];

  return (
    <div className="space-y-4">
      <div className="-mx-1 px-1 pb-1 pt-1">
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
                {greeting}, {firstName}
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {position} · {department} · {todayLabel}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 self-start sm:mt-1">
            <span className="text-sm text-muted-foreground">
              {clockedIn
                ? `Clock out · in at ${overview?.today_attendance?.time_in ?? ""}`
                : overview?.today_attendance?.status === "Clocked Out" &&
                    overview?.today_attendance?.time_out
                  ? `Clocked out at ${overview.today_attendance.time_out}`
                  : "Not yet clocked in"}
            </span>
            <span className="hidden text-border sm:inline">·</span>
            <Button asChild size="sm" className="cursor-pointer gap-1.5 shadow-xs">
              <Link to="/employee/my-requests">
                <ClipboardList className="h-4 w-4" /> File request
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Onboarding Checklist Banner (Displays when employee has pending onboarding items) */}
      {!loadingOnboarding && pendingTasks.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 dark:border-amber-400/20 dark:bg-amber-400/10">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-600 dark:bg-amber-400/10 dark:text-amber-400">
                <AlertCircle className="h-5 w-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Onboarding Checklist Pending
                  </h3>
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 bg-amber-500/20 text-[10px] text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-400"
                  >
                    {pendingTasks.length} task{pendingTasks.length > 1 ? "s" : ""} left
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Please complete your required onboarding submissions and document acknowledgments.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {pendingTasks.slice(0, 3).map((task, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background/80 px-2 py-0.5 text-[11px] text-foreground"
                    >
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                      {task}
                    </span>
                  ))}
                  {pendingTasks.length > 3 && (
                    <span className="self-center text-[11px] text-muted-foreground">
                      +{pendingTasks.length - 3} more
                    </span>
                  )}
                </div>
              </div>
            </div>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-8 shrink-0 border-amber-500/40 text-xs text-amber-700 hover:bg-amber-500/20 dark:border-amber-400/20 dark:text-amber-400 dark:hover:bg-amber-400/10"
            >
              <Link to="/employee/onboarding">
                Complete Onboarding <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      )}

      {loadingOverview ? (
        <StatCardsSkeleton count={4} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((m) => (
            <Link
              key={m.label}
              to="/employee/ess"
              search={m.search}
              className="group flex w-full cursor-pointer items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <m.icon className="h-6 w-6" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium text-muted-foreground">
                  {m.label}
                </span>
                <span className="mt-1 block font-display text-[1.45rem] font-bold leading-none tabular-nums text-foreground">
                  {m.value}
                </span>
                <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                  {m.hint}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Quick Actions in a compact single row */}
      <Card className="border-border/70 shadow-xs">
        <CardHeader className="px-4 py-3 sm:px-5">
          <CardTitle className="font-display text-base font-bold">Quick Actions</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 pt-0 sm:px-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-6">
            {quickActions.map((action) => (
              <Link
                key={action.label}
                to="/employee/ess"
                search={action.search}
                className="group flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-primary/20 bg-card px-2 py-2.5 text-center transition-all hover:border-primary hover:bg-primary/5 hover:shadow-2xs"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary transition-transform group-hover:scale-105">
                  <action.icon className="h-4 w-4" />
                </div>
                <span className="max-w-full truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
                  {action.label}
                </span>
              </Link>
            ))}

            <Link
              to="/employee/ai"
              className="group flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-gradient-to-b from-primary/10 to-card px-2 py-2.5 text-center transition-all hover:border-primary hover:bg-primary/15 hover:shadow-2xs"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-strong text-primary-foreground shadow-2xs transition-transform group-hover:scale-105">
                <Bot className="h-4 w-4" />
              </div>
              <span className="max-w-full truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
                AI Concierge
              </span>
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Dashboard widgets: today's shift, requests, upcoming */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="border-border/70 shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <CalendarDays className="h-4 w-4 text-primary" /> Today&apos;s shift
              </h2>
              <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs text-primary">
                <Link to="/employee/ess" search={{ category: "Schedule" }}>
                  View <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
            {loadingOverview ? (
              <ListSkeleton items={2} className="mt-3" />
            ) : todayShift && todayShift.shift_name !== "No schedule assigned" ? (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">{todayShift.shift_name}</p>
                  <Badge
                    variant="outline"
                    className={
                      todayShift.is_rest_day
                        ? "border-slate-500/30 bg-slate-500/10 text-[10px] text-slate-600 dark:border-slate-400/20 dark:bg-slate-400/10 dark:text-slate-400"
                        : "border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-400 dark:border-emerald-400/20"
                    }
                  >
                    {todayShift.is_rest_day ? "Rest day" : "On shift"}
                  </Badge>
                </div>
                <p className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" /> {todayShift.time}
                </p>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" /> {todayShift.location}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">No schedule assigned today.</p>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/70 shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <ClipboardList className="h-4 w-4 text-primary" /> My requests
              </h2>
              <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs text-primary">
                <Link to="/employee/my-requests">
                  View all <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
            {loadingOverview ? (
              <ListSkeleton items={2} className="mt-3" />
            ) : recentRequests.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No recent requests.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {recentRequests
                  .slice(0, 3)
                  .map((req: (typeof recentRequests)[number], idx: number) => (
                    <div
                      key={req.id ?? idx}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{req.type}</p>
                        <p className="text-[11px] text-muted-foreground">{req.filed}</p>
                      </div>
                      <EssStatusBadge status={req.status} />
                    </div>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/70 shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <CalendarClock className="h-4 w-4 text-primary" /> Upcoming
            </h2>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Payday</span>
                <span className="font-semibold text-foreground">{nextPayout}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Pending requests</span>
                <span className="font-semibold text-foreground">{pendingRequests}</span>
              </div>
              {pendingTasks.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Onboarding tasks</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    {pendingTasks.length} left
                  </span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* My Feed & Wall of Fame Card */}
        <Card className="flex min-w-0 flex-col justify-between border-border/70 shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-base font-bold">
                <Award className="h-4 w-4 text-primary" />
                My Feed
              </div>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="text-xs font-semibold text-primary hover:bg-primary/5 hover:text-primary/90"
              >
                <Link to="/employee/ess" search={{ category: "Recognition" }}>
                  Wall of Fame <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>

            <div className="mt-4 space-y-3">
              {loadingRecognitions ? (
                <ListSkeleton items={3} />
              ) : (
                <div className="space-y-2.5">
                  {(recognitions.length > 0
                    ? recognitions.slice(0, 3)
                    : [
                        {
                          id: "rec-1",
                          sender: "Chef Antonio",
                          recipient: "Aldrex M. Cordon",
                          senderAvatar: "CA",
                          recipientAvatar: "AC",
                          badge: "Teamwork & Malasakit",
                          message:
                            "Maintained peak efficiency and spotless kitchen line standards during the Saturday banquet rush.",
                          reactions: { clap: 15, heart: 8, star: 6, fire: 4 },
                          timeAgo: "Today",
                        },
                        {
                          id: "rec-2",
                          sender: "Bullseur Santiago",
                          recipient: "Maria Santos",
                          senderAvatar: "BS",
                          recipientAvatar: "MS",
                          badge: "Guest Delight",
                          message:
                            "Exceeded guest expectations with proactive check-in care and warm Filipino hospitality.",
                          reactions: { clap: 9, heart: 5, star: 12, fire: 3 },
                          timeAgo: "Yesterday",
                        },
                        {
                          id: "rec-3",
                          sender: "Ricardo Villanueva",
                          recipient: "Ana Ramos",
                          senderAvatar: "RV",
                          recipientAvatar: "AR",
                          badge: "Going the Extra Mile",
                          message:
                            "Stepped up to assist guest concierge services seamlessly during peak afternoon check-outs.",
                          reactions: { clap: 11, heart: 6, star: 7, fire: 5 },
                          timeAgo: "2 days ago",
                        },
                      ]
                  ).map((rec) => (
                    <div
                      key={rec.id}
                      className="space-y-2 rounded-xl border border-border/80 bg-card p-3 text-xs transition-all hover:border-primary/40 hover:shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 overflow-hidden">
                          <div className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-border/80 bg-muted text-[10px] font-bold text-foreground">
                            {rec.senderAvatar || rec.sender.slice(0, 2).toUpperCase()}
                          </div>
                          <span className="truncate font-semibold text-foreground">
                            {rec.sender}
                          </span>
                          <span className="text-[10px] text-muted-foreground">recognized</span>
                          <span className="truncate font-semibold text-primary">
                            {rec.recipient}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className="shrink-0 border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
                        >
                          {rec.badge}
                        </Badge>
                      </div>
                      <p className="line-clamp-2 rounded-lg border border-border/40 bg-muted/20 p-2 text-[11px] leading-relaxed text-muted-foreground">
                        "{rec.message}"
                      </p>
                      <div className="flex items-center gap-1.5 pt-0.5 text-[10px] text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => handleReact(rec.id, "clap")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                          title="Send Claps"
                        >
                          👏 {rec.reactions?.clap ?? 0}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReact(rec.id, "heart")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:bg-rose-400/10 dark:hover:border-rose-400/20 dark:hover:text-rose-400"
                          title="Send Heart"
                        >
                          ❤️ {rec.reactions?.heart ?? 0}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReact(rec.id, "star")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 transition-colors hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-600 dark:hover:bg-amber-400/10 dark:hover:border-amber-400/20 dark:hover:text-amber-400"
                          title="Send Star"
                        >
                          ⭐ {rec.reactions?.star ?? 0}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReact(rec.id, "fire")}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 transition-colors hover:border-orange-500/40 hover:bg-orange-500/10 hover:text-orange-600 dark:hover:bg-orange-400/10 dark:hover:border-orange-400/20 dark:hover:text-orange-400"
                          title="Send Fire"
                        >
                          🔥 {rec.reactions?.fire ?? 0}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const citation = `⭐ [${rec.badge}] ${rec.recipient} recognized by ${rec.sender}: "${rec.message}" — Oxford Suites Wall of Fame`;
                            if (navigator?.clipboard?.writeText) {
                              navigator.clipboard
                                .writeText(citation)
                                .then(() => {
                                  toast.success("Praise citation copied to clipboard! 📋");
                                })
                                .catch(() => {
                                  toast.info(citation);
                                });
                            } else {
                              toast.info(citation);
                            }
                          }}
                          className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted hover:text-primary"
                          title="Share praise citation"
                        >
                          <Share2 className="h-3 w-3" />
                          <span>Share</span>
                        </button>
                        <span className="text-[10px] text-muted-foreground">{rec.timeAgo}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Button
              asChild
              size="sm"
              className="mt-4 w-full bg-primary-strong text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary-strong/90 sm:w-auto"
            >
              <Link to="/employee/ess" search={{ category: "Recognition" }}>
                Explore Wall of Fame <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <AnnouncementsCard role="employee" />
      </div>
    </div>
  );
}
