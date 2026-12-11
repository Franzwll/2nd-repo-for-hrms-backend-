import { Fragment, useEffect, useState } from "react";
import {
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Applicant, Interview } from "@/data/applicants";
import { cn } from "@/lib/utils";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];

const pad2 = (n: number) => String(n).padStart(2, "0");

export type WeekGridItem = {
  iv: Interview;
  top: number;
  height: number;
  lane: number;
  laneCount: number;
};

export type WeekGridData = {
  startHour: number;
  endHour: number;
  hourHeight: number;
  days: Array<{ iso: string; items: WeekGridItem[] }>;
};

export type MonthCell = {
  iso: string;
  date: Date;
  inMonth: boolean;
};

interface InterviewCalendarViewProps {
  scheduleView: "month" | "week";
  setScheduleView: (v: "month" | "week") => void;
  interviewWeekAnchor: string;
  setInterviewWeekAnchor: (iso: string) => void;
  todayIso: string;
  scheduleMonthCells: MonthCell[];
  interviewWeek: Array<{ iso: string; date: Date }>;
  interviewWeekGrid: WeekGridData;
  interviews: Interview[];
  rows: Applicant[];
  interviewOutcomes: Map<string, string>;
  weekScrollRef: React.RefObject<HTMLDivElement | null>;
  focusedInterviewId?: string | null;
  onClearFocus?: () => void;
  onOpenScheduleDialog: () => void;
  onClickInterviewBlock: (iv: Interview, applicant?: Applicant) => void;
}

export function InterviewCalendarView({
  scheduleView,
  setScheduleView,
  interviewWeekAnchor,
  setInterviewWeekAnchor,
  todayIso,
  scheduleMonthCells,
  interviewWeek,
  interviewWeekGrid,
  interviews,
  rows,
  interviewOutcomes,
  weekScrollRef,
  focusedInterviewId,
  onClearFocus,
  onOpenScheduleDialog,
  onClickInterviewBlock,
}: InterviewCalendarViewProps) {
  const anchorDate = new Date(`${interviewWeekAnchor}T00:00:00`);
  /** Same-start overflow panel currently open: `${dayIso}|${top}`. */
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [yearView, setYearView] = useState(false);
  const [viewYear, setViewYear] = useState(anchorDate.getFullYear());

  useEffect(() => {
    const parsed = new Date(`${interviewWeekAnchor}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      setViewYear(parsed.getFullYear());
    }
  }, [interviewWeekAnchor]);

  const activeMonthCountByDay = (() => {
    const map = new Map<string, number>();
    interviews.forEach((i) => {
      if (i.status === "Cancelled" || !i.date) return;
      map.set(i.date, (map.get(i.date) ?? 0) + 1);
    });
    return map;
  })();

  const monthYearLabel = anchorDate.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const renderCalendarBar = () => (
    <div className="flex items-center justify-between gap-2 border-b border-border/50 bg-muted/25 px-3 py-2">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setViewYear(anchorDate.getFullYear());
            setYearView(true);
          }}
          aria-expanded={yearView}
          aria-label={`Show all months in ${anchorDate.getFullYear()}`}
          title={`Show all months in ${anchorDate.getFullYear()}`}
          className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-display text-sm font-bold text-foreground transition-colors hover:bg-muted"
        >
          <span>{monthYearLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      </div>
      <div className="flex items-center gap-2">
        {scheduleView === "week" && interviewWeek.length === 7 && (
          <span className="hidden text-[0.68rem] font-medium tabular-nums text-muted-foreground sm:inline">
            {interviewWeek[0]?.date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}{" "}
            –{" "}
            {interviewWeek[6]?.date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}
          </span>
        )}
        {interviewWeekAnchor !== todayIso && (
          <button
            type="button"
            onClick={() => {
              onClearFocus?.();
              setYearView(false);
              setInterviewWeekAnchor(todayIso);
            }}
            className="cursor-pointer rounded-md border border-primary/25 bg-primary/5 px-2 py-0.5 text-[0.65rem] font-semibold text-primary transition-colors hover:bg-primary/10"
          >
            Today
          </button>
        )}
      </div>
    </div>
  );

  const renderYearGrid = () => (
    <div className="overflow-hidden rounded-lg border border-border/50">
      <div className="flex items-center justify-between border-b border-border/50 bg-muted/25 px-3 py-2">
        <button
          type="button"
          onClick={() => setViewYear((y) => y - 1)}
          aria-label="Previous year"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border/60 bg-background text-foreground transition-colors hover:bg-muted"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="font-display text-sm font-bold tabular-nums text-foreground">
          {viewYear}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setYearView(false)}
            className="cursor-pointer rounded-md px-2 py-1 text-[0.68rem] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => setViewYear((y) => y + 1)}
            aria-label="Next year"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border/60 bg-background text-foreground transition-colors hover:bg-muted"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {MONTH_NAMES.map((monthName, monthIndex) => {
          const firstOfMonth = new Date(viewYear, monthIndex, 1);
          const leadingBlanks = (firstOfMonth.getDay() + 6) % 7;
          const daysInMonth = new Date(viewYear, monthIndex + 1, 0).getDate();
          const isCurrentMonth =
            anchorDate.getFullYear() === viewYear && anchorDate.getMonth() === monthIndex;
          const monthPrefix = `${viewYear}-${pad2(monthIndex + 1)}-`;
          const monthCount = interviews.filter(
            (i) => i.status !== "Cancelled" && i.date?.startsWith(monthPrefix),
          ).length;

          return (
            <div
              key={monthName}
              className={cn(
                "rounded-lg border p-2.5 transition-colors",
                isCurrentMonth ? "border-primary/45 bg-primary/[0.03]" : "border-border/50 bg-card",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  onClearFocus?.();
                  setInterviewWeekAnchor(`${viewYear}-${pad2(monthIndex + 1)}-01`);
                  setYearView(false);
                }}
                className="mb-1.5 flex w-full cursor-pointer items-center justify-between rounded px-1 py-0.5 text-left transition-colors hover:bg-muted/60"
              >
                <span className="text-xs font-semibold text-foreground">{monthName}</span>
                {monthCount > 0 && (
                  <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[0.58rem] font-semibold tabular-nums text-primary">
                    {monthCount}
                  </span>
                )}
              </button>

              <div className="mb-1 grid grid-cols-7 text-center text-[0.58rem] font-semibold text-muted-foreground">
                {WEEKDAY_SHORT.map((d, idx) => (
                  <span key={`${d}-${idx}`}>{d}</span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center text-[0.65rem] tabular-nums">
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <span key={`blank-${i}`} className="h-6" />
                ))}
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((dayNum) => {
                  const iso = `${viewYear}-${pad2(monthIndex + 1)}-${pad2(dayNum)}`;
                  const dayCount = activeMonthCountByDay.get(iso) ?? 0;
                  const isToday = iso === todayIso;
                  const isSelected = iso === interviewWeekAnchor;
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => {
                        onClearFocus?.();
                        setInterviewWeekAnchor(iso);
                        setYearView(false);
                      }}
                      className={cn(
                        "relative flex h-6 cursor-pointer items-center justify-center rounded transition-colors",
                        isSelected
                          ? "bg-primary font-bold text-primary-foreground"
                          : isToday
                            ? "bg-primary/15 font-semibold text-primary"
                            : dayCount > 0
                              ? "bg-muted/60 font-semibold text-foreground hover:bg-muted"
                              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                      )}
                      title={
                        dayCount > 0
                          ? `${dayCount} interview${dayCount === 1 ? "" : "s"}`
                          : undefined
                      }
                    >
                      {dayNum}
                      {dayCount > 0 && !isSelected && (
                        <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-primary" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <Card className="border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <CalendarClock className="h-4.5 w-4.5 text-primary" />
            Interview Schedule
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Calendar view"
              className="flex items-center rounded-lg border border-border/70 bg-muted/20 p-0.5"
            >
              {[
                { key: "month" as const, label: "Month", Icon: CalendarDays },
                { key: "week" as const, label: "Week", Icon: LayoutGrid },
              ].map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setYearView(false);
                    setScheduleView(key);
                  }}
                  aria-pressed={scheduleView === key}
                  className={cn(
                    "flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[0.68rem] font-semibold transition-colors",
                    scheduleView === key
                      ? "bg-background text-primary shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </div>

            <Button size="sm" className="h-8 gap-1.5 px-3 text-xs" onClick={onOpenScheduleDialog}>
              <CalendarPlus className="h-3.5 w-3.5" /> Schedule Interview
            </Button>
          </div>
        </div>

        <div className="mt-4">
          {yearView ? (
            renderYearGrid()
          ) : scheduleView === "month" ? (
            <div className="overflow-hidden rounded-lg border border-border/50">
              {renderCalendarBar()}
              <div className="grid grid-cols-7 border-b border-border/50 bg-muted/15">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <span
                    key={d}
                    className="py-1.5 text-center text-[0.6rem] font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    {d}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {scheduleMonthCells.map((cell) => {
                  const selected = cell.iso === interviewWeekAnchor;
                  const today = cell.iso === todayIso;
                  const count = activeMonthCountByDay.get(cell.iso) ?? 0;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        onClearFocus?.();
                        setInterviewWeekAnchor(cell.iso);
                        setScheduleView("week");
                      }}
                      aria-pressed={selected}
                      aria-label={`${cell.date.toLocaleDateString("en-US", {
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}${count > 0 ? ` — ${count} interview${count === 1 ? "" : "s"}` : ""}`}
                      title={count > 0 ? `${count} interview${count === 1 ? "" : "s"}` : undefined}
                      className={cn(
                        "relative flex h-12 cursor-pointer flex-col items-center justify-center gap-0.5 border-b border-r border-border/40 text-[0.72rem] tabular-nums transition-colors last:border-r-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50",
                        selected
                          ? "bg-primary font-semibold text-primary-foreground"
                          : today
                            ? "bg-primary/[0.06] font-semibold text-primary hover:bg-primary/10"
                            : cell.inMonth
                              ? "text-foreground hover:bg-muted/50"
                              : "text-muted-foreground/45 hover:bg-muted/40",
                      )}
                    >
                      <span>{cell.date.getDate()}</span>
                      {count > 0 && (
                        <span
                          className={cn(
                            "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.55rem] font-bold leading-none",
                            selected
                              ? "bg-primary-foreground text-primary"
                              : "bg-primary/10 text-primary",
                          )}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border/50">
              {renderCalendarBar()}
              <div className="overflow-x-auto">
                <div className="min-w-[620px]">
                  <div ref={weekScrollRef} className="max-h-[288px] overflow-y-auto">
                    <div
                      className="sticky top-0 z-20 grid border-b border-border bg-white"
                      style={{ gridTemplateColumns: "56px repeat(7, minmax(0, 1fr))" }}
                    >
                      <div className="flex items-end justify-end px-2 pb-1.5 text-[0.6rem] font-semibold uppercase tracking-wide text-muted-foreground">
                        Time
                      </div>
                      {interviewWeek.map((day) => {
                        const isToday = day.iso === todayIso;
                        const isAnchor = day.iso === interviewWeekAnchor;
                        const hasBooking = interviewWeekGrid.days.find((d) => d.iso === day.iso)
                          ?.items.length;
                        return (
                          <div
                            key={day.iso}
                            className={cn(
                              "flex flex-col items-center gap-0.5 border-l border-border/50 px-1 py-1.5",
                              isToday && "bg-primary/[0.06]",
                            )}
                          >
                            <span
                              className={cn(
                                "text-[0.62rem] font-semibold uppercase tracking-wide",
                                isToday ? "text-primary" : "text-muted-foreground",
                              )}
                            >
                              {day.date.toLocaleDateString("en-US", { weekday: "short" })}
                            </span>
                            <span
                              className={cn(
                                "flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-bold tabular-nums",
                                isToday
                                  ? "bg-primary text-primary-foreground"
                                  : isAnchor
                                    ? "bg-primary/15 text-primary"
                                    : "text-foreground",
                              )}
                            >
                              {day.date.getDate()}
                            </span>
                            <span
                              className={cn(
                                "h-1 w-1 rounded-full",
                                hasBooking ? "bg-primary" : "bg-transparent",
                              )}
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div
                      className="grid"
                      style={{ gridTemplateColumns: "56px repeat(7, minmax(0, 1fr))" }}
                    >
                      <div>
                        {Array.from(
                          {
                            length: interviewWeekGrid.endHour - interviewWeekGrid.startHour,
                          },
                          (_, i) => interviewWeekGrid.startHour + i,
                        ).map((hour) => (
                          <div
                            key={hour}
                            className="flex items-start justify-end border-b border-border/40 pr-2 pt-1 text-[0.68rem] font-medium tabular-nums text-muted-foreground"
                            style={{ height: interviewWeekGrid.hourHeight }}
                          >
                            {hour === 0
                              ? "12 AM"
                              : hour > 12
                                ? `${hour - 12} PM`
                                : hour === 12
                                  ? "12 PM"
                                  : `${hour} AM`}
                          </div>
                        ))}
                      </div>
                      {interviewWeekGrid.days.map((day, dayIndex) => {
                        const isToday = day.iso === todayIso;
                        return (
                          <div
                            key={day.iso}
                            className={cn(
                              "relative border-l border-border/50",
                              isToday && "bg-primary/[0.035]",
                            )}
                            style={{
                              height:
                                (interviewWeekGrid.endHour - interviewWeekGrid.startHour) *
                                interviewWeekGrid.hourHeight,
                            }}
                          >
                            {Array.from(
                              {
                                length: interviewWeekGrid.endHour - interviewWeekGrid.startHour,
                              },
                              (_, i) => (
                                <div
                                  key={i}
                                  className="border-b border-border/40"
                                  style={{ height: interviewWeekGrid.hourHeight }}
                                />
                              ),
                            )}
                            {/* Same-start bookings collapse to one full-width block plus a
                                "+N more" list. Side-by-side lanes for 3+ simultaneous
                                interviews made names illegible — and 30 lanes at one
                                slot produced ~3px blocks spilling over the column. */}
                            {(() => {
                              const groups = new Map<number, WeekGridItem[]>();
                              day.items.forEach((item) => {
                                const g = groups.get(item.top) ?? [];
                                g.push(item);
                                groups.set(item.top, g);
                              });
                              const renderBlock = (item: WeekGridItem, fullWidth: boolean) => {
                                const { iv, top, height, lane, laneCount } = item;
                                const applicant = rows.find((r) => r.name === iv.applicant);
                                const virtual = iv.mode === "Virtual";
                                const verdict = interviewOutcomes.get(iv.id);
                                const isFocused = focusedInterviewId === iv.id;
                                return (
                                  <button
                                    key={iv.id}
                                    type="button"
                                    onClick={() => onClickInterviewBlock(iv, applicant)}
                                    title={`${iv.applicant} · ${iv.time}${iv.endTime ? ` – ${iv.endTime}` : ""} · ${iv.mode}${iv.interviewer ? ` · ${iv.interviewer}` : ""}${verdict ? ` · ${verdict}` : ""}`}
                                    className={cn(
                                      "absolute cursor-pointer overflow-hidden rounded-md border px-1.5 py-1 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                                      isFocused && "ring-2 ring-primary ring-offset-1 shadow-md",
                                      verdict === "Passed"
                                        ? "border-emerald-300/80 bg-emerald-100/80 dark:border-emerald-900 dark:bg-emerald-950/50"
                                        : verdict === "Failed"
                                          ? "border-destructive/40 bg-destructive/10"
                                          : verdict === "Completed"
                                            ? "border-border bg-muted/70"
                                            : virtual
                                              ? "border-primary/30 bg-primary/[0.07]"
                                              : "border-sky-300/80 bg-sky-100/70 dark:border-sky-900 dark:bg-sky-950/40",
                                    )}
                                    style={{
                                      top,
                                      height,
                                      left: fullWidth
                                        ? 2
                                        : `calc(${(lane / laneCount) * 100}% + 2px)`,
                                      width: fullWidth
                                        ? "calc(100% - 4px)"
                                        : `calc(${100 / laneCount}% - 4px)`,
                                    }}
                                  >
                                    <span className="block truncate text-[0.68rem] font-semibold leading-tight text-foreground">
                                      {iv.applicant}
                                    </span>
                                    <span className="block truncate text-[0.62rem] leading-tight text-muted-foreground">
                                      {iv.time}
                                      {iv.endTime ? ` – ${iv.endTime}` : ""}
                                    </span>
                                    {height >= 48 && (
                                      <span
                                        className={cn(
                                          "mt-0.5 block truncate text-[0.6rem] font-medium",
                                          verdict === "Passed"
                                            ? "text-emerald-700 dark:text-emerald-300"
                                            : verdict === "Failed"
                                              ? "text-destructive"
                                              : "text-primary",
                                        )}
                                      >
                                        {verdict === "Passed"
                                          ? "Passed"
                                          : verdict === "Failed"
                                            ? "Failed"
                                            : verdict === "Completed"
                                              ? "Interviewed"
                                              : virtual
                                                ? "Online"
                                                : "On-site"}
                                        {iv.interviewer ? ` · ${iv.interviewer}` : ""}
                                      </span>
                                    )}
                                  </button>
                                );
                              };
                              return [...groups.entries()].map(([top, group]) => {
                                const first = group[0]!;
                                const overflow = group.length > 1;
                                const groupKey = `${day.iso}|${top}`;
                                const isOpen = openGroup === groupKey;
                                return (
                                  <Fragment key={top}>
                                    {renderBlock(first, overflow)}
                                    {overflow && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => setOpenGroup(isOpen ? null : groupKey)}
                                          aria-expanded={isOpen}
                                          aria-label={`${group.length - 1} more interviews at ${first.iv.time} — list all ${group.length}`}
                                          title={`Show all ${group.length} interviews at ${first.iv.time}`}
                                          className="absolute z-30 flex h-5 cursor-pointer items-center justify-center rounded-md border border-dashed border-border bg-card px-1 text-[0.62rem] font-semibold text-primary shadow-sm transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                                          style={{
                                            top: first.top + first.height + 2,
                                            left: 2,
                                            width: "calc(100% - 4px)",
                                          }}
                                        >
                                          +{group.length - 1} more
                                        </button>
                                        {isOpen && (
                                          <div
                                            className="absolute z-40 max-h-48 w-[260px] overflow-hidden rounded-lg border border-border bg-card shadow-lg"
                                            style={{
                                              top,
                                              left: dayIndex >= 5 ? undefined : 0,
                                              right: dayIndex >= 5 ? 0 : undefined,
                                            }}
                                          >
                                            <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-2.5 py-1.5">
                                              <span className="truncate text-[0.65rem] font-semibold">
                                                {group.length} interviews · {first.iv.time}
                                              </span>
                                              <button
                                                type="button"
                                                aria-label="Close interview list"
                                                onClick={() => setOpenGroup(null)}
                                                className="cursor-pointer rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                              >
                                                <X className="h-3.5 w-3.5" />
                                              </button>
                                            </div>
                                            <div className="max-h-40 overflow-y-auto p-1 pr-2">
                                              {group.map((item) => {
                                                const ap = rows.find(
                                                  (r) => r.name === item.iv.applicant,
                                                );
                                                return (
                                                  <button
                                                    key={item.iv.id}
                                                    type="button"
                                                    title={`${item.iv.applicant} · ${item.iv.time}${item.iv.endTime ? ` – ${item.iv.endTime}` : ""} · ${item.iv.mode}${item.iv.interviewer ? ` · ${item.iv.interviewer}` : ""}`}
                                                    onClick={() => {
                                                      setOpenGroup(null);
                                                      onClickInterviewBlock(item.iv, ap);
                                                    }}
                                                    className="flex w-full cursor-pointer flex-col rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/60"
                                                  >
                                                    <span className="w-full break-words text-xs font-semibold leading-tight">
                                                      {item.iv.applicant}
                                                    </span>
                                                    <span className="w-full truncate text-[0.65rem] leading-tight text-muted-foreground">
                                                      {item.iv.time}
                                                      {item.iv.endTime
                                                        ? ` – ${item.iv.endTime}`
                                                        : ""}{" "}
                                                      · {item.iv.mode}
                                                    </span>
                                                    {item.iv.interviewer && (
                                                      <span className="w-full truncate text-[0.65rem] leading-tight text-muted-foreground">
                                                        {item.iv.interviewer}
                                                      </span>
                                                    )}
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </Fragment>
                                );
                              });
                            })()}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t border-border/50 bg-muted/15 px-3 py-2 text-[0.62rem] text-muted-foreground">
                {[
                  { label: "Scheduled", dot: "bg-sky-300 dark:bg-sky-700" },
                  { label: "Interviewed", dot: "bg-muted-foreground/50" },
                  { label: "Passed", dot: "bg-emerald-400" },
                  { label: "Failed", dot: "bg-destructive" },
                ].map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-1.5">
                    <span className={cn("h-2 w-2 rounded-full", item.dot)} />
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
