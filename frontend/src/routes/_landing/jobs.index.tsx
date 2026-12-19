import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from "lucide-react";

import { PublicShell } from "@/components/public/PublicShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { peso, useLandingJobs } from "@/lib/landing";
import { useLightOnly } from "@/lib/theme";

export const Route = createFileRoute("/_landing/jobs/")({
  head: () => ({
    meta: [
      { title: "Find Jobs — Oxford Suites Makati Careers" },
      {
        name: "description",
        content:
          "Browse hotel and restaurant job vacancies at Oxford Suites Makati. Filter by position, employment type, experience, education, and salary range.",
      },
      { property: "og:title", content: "Find Jobs — Oxford Suites Makati Careers" },
      {
        property: "og:description",
        content: "Browse and apply to hotel and restaurant vacancies in Makati City.",
      },
    ],
  }),
  component: FindJobs,
});

const JOBS_PER_PAGE = 5;
const INITIAL_DEPT_COUNT = 5;

function FindJobs() {
  const { jobs, loading } = useLandingJobs();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState<string[]>([]);
  const [type, setType] = useState<string[]>([]);
  const [exp, setExp] = useState<string[]>([]);
  const [edu, setEdu] = useState<string[]>([]);
  const [minSalary, setMinSalary] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [showAllDepts, setShowAllDepts] = useState(false);

  useLightOnly();

  const openJobs = useMemo(
    () => jobs.filter((j) => (j.vacancies ?? 0) - (j.filled ?? 0) > 0),
    [jobs],
  );

  const salaryFloor = useMemo(
    () => (openJobs.length ? Math.min(...openJobs.map((j) => j.salaryMin)) : 14000),
    [openJobs],
  );
  const salaryCeil = useMemo(
    () => Math.max(30000, ...openJobs.map((j) => j.salaryMax || j.salaryMin)),
    [openJobs],
  );
  const effectiveMin = minSalary ?? salaryFloor;

  const departments = useMemo(
    () => [...new Set(openJobs.map((j) => j.department).filter(Boolean))],
    [openJobs],
  );
  const types = useMemo(
    () => [...new Set(openJobs.map((j) => j.employmentType).filter(Boolean))],
    [openJobs],
  );
  const experiences = useMemo(
    () => [...new Set(openJobs.map((j) => j.experience).filter(Boolean))],
    [openJobs],
  );
  const educations = useMemo(
    () => [...new Set(openJobs.map((j) => j.education).filter(Boolean))],
    [openJobs],
  );

  const toggle = (list: string[], set: (v: string[]) => void, value: string) => {
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
    setPage(1);
  };

  const hasFilters =
    Boolean(q) ||
    dept.length > 0 ||
    type.length > 0 ||
    exp.length > 0 ||
    edu.length > 0 ||
    effectiveMin > salaryFloor;

  const resetFilters = () => {
    setQ("");
    setDept([]);
    setType([]);
    setExp([]);
    setEdu([]);
    setMinSalary(null);
    setPage(1);
  };

  const results = useMemo(
    () =>
      openJobs.filter((j) => {
        if (q && !`${j.title} ${j.department} ${j.summary}`.toLowerCase().includes(q.toLowerCase()))
          return false;
        if (dept.length && !dept.includes(j.department)) return false;
        if (type.length && !type.includes(j.employmentType)) return false;
        if (exp.length && !exp.includes(j.experience)) return false;
        if (edu.length && !edu.includes(j.education)) return false;
        if ((j.salaryMax || j.salaryMin) < effectiveMin) return false;
        return true;
      }),
    [openJobs, q, dept, type, exp, edu, effectiveMin],
  );

  const pageCount = Math.max(1, Math.ceil(results.length / JOBS_PER_PAGE));
  const safePage = Math.min(page, pageCount);
  const from = (safePage - 1) * JOBS_PER_PAGE;
  const pageItems = results.slice(from, from + JOBS_PER_PAGE);

  const visibleDepartments = showAllDepts
    ? departments
    : departments.slice(0, INITIAL_DEPT_COUNT);
  const hiddenDeptCount = Math.max(0, departments.length - INITIAL_DEPT_COUNT);

  const FilterGroup = ({
    title,
    options,
    selected,
    onToggle,
    defaultOpen = false,
  }: {
    title: string;
    options: string[];
    selected: string[];
    onToggle: (v: string) => void;
    defaultOpen?: boolean;
  }) => {
    if (!options.length) return null;
    return (
      <details open={defaultOpen || selected.length > 0} className="group py-3.5">
        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-foreground select-none">
          <span>
            {title}
            {selected.length > 0 && (
              <span className="ml-1.5 text-xs font-semibold text-primary">
                ({selected.length})
              </span>
            )}
          </span>
          <span className="text-xs text-muted-foreground transition-transform group-open:rotate-180">
            ▾
          </span>
        </summary>

        <div className="mt-3 space-y-2">
          {options.map((o) => (
            <label
              key={o}
              htmlFor={`${title}-${o}`}
              className="flex cursor-pointer items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <Checkbox
                id={`${title}-${o}`}
                checked={selected.includes(o)}
                onCheckedChange={() => onToggle(o)}
              />
              <span className="truncate">{o}</span>
            </label>
          ))}
        </div>
      </details>
    );
  };

  const FilterControls = () => (
    <div className="divide-y divide-border/50">
      {/* Minimum Salary */}
      <div className="pb-4">
        <div className="mb-2.5 flex items-center justify-between">
          <p className="text-sm font-medium text-foreground">Minimum Salary</p>
          <span className="text-xs font-medium text-primary">
            {effectiveMin <= salaryFloor ? "Any" : `${peso(effectiveMin)}+`}
          </span>
        </div>
        <Slider
          value={[effectiveMin]}
          min={salaryFloor}
          max={salaryCeil}
          step={1000}
          onValueChange={(v) => {
            setMinSalary(v[0] ?? salaryFloor);
            setPage(1);
          }}
        />
      </div>

      {/* Department — compact with scroll cap + Show more toggle */}
      {departments.length > 0 && (
        <details open className="group py-3.5">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-foreground select-none">
            <span>
              Department
              {dept.length > 0 && (
                <span className="ml-1.5 text-xs font-semibold text-primary">
                  ({dept.length})
                </span>
              )}
            </span>
            <span className="text-xs text-muted-foreground transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>

          <div
            className={`mt-3 space-y-2 ${
              showAllDepts ? "max-h-48 overflow-y-auto pr-1" : ""
            }`}
          >
            {visibleDepartments.map((d) => (
              <label
                key={d}
                htmlFor={`Department-${d}`}
                className="flex cursor-pointer items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <Checkbox
                  id={`Department-${d}`}
                  checked={dept.includes(d)}
                  onCheckedChange={() => toggle(dept, setDept, d)}
                />
                <span className="truncate">{d}</span>
              </label>
            ))}
          </div>

          {hiddenDeptCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllDepts((prev) => !prev)}
              className="mt-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              {showAllDepts ? "Show less" : `+${hiddenDeptCount} more departments`}
            </button>
          )}
        </details>
      )}

      {/* Secondary filters — collapsed until needed */}
      <FilterGroup
        title="Employment Type"
        options={types}
        selected={type}
        onToggle={(v) => toggle(type, setType, v)}
      />
      <FilterGroup
        title="Experience"
        options={experiences}
        selected={exp}
        onToggle={(v) => toggle(exp, setExp, v)}
      />
      <FilterGroup
        title="Education"
        options={educations}
        selected={edu}
        onToggle={(v) => toggle(edu, setEdu, v)}
      />

      {hasFilters && (
        <div className="pt-3.5">
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-medium text-primary hover:underline"
          >
            Clear all filters
          </button>
        </div>
      )}
    </div>
  );

  return (
    <PublicShell>
      <div className="mx-auto max-w-7xl px-4 py-10 md:px-8">
        <p className="eyebrow">Careers</p>
        <h1 className="mt-1 font-display text-4xl font-semibold md:text-5xl">List of Jobs</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Explore current roles in Makati and apply directly—no account required.
        </p>

        {/* Mobile Search + Filter Trigger */}
        <div className="mt-6 flex items-center gap-2 lg:hidden">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search jobs…"
              className="bg-white pl-9 shadow-xs"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setMobileFiltersOpen(true)}
            className="shrink-0 gap-2 bg-white shadow-xs"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </Button>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
          {/* Desktop Sidebar — pure white card with soft elevation */}
          <aside className="hidden space-y-5 self-start rounded-xl border border-border/80 bg-white p-5 shadow-xs lg:sticky lg:top-24 lg:block">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="job-search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search jobs…"
                className="pl-9"
              />
            </div>

            <FilterControls />
          </aside>

          {/* Mobile Filter Drawer */}
          {mobileFiltersOpen && (
            <div className="fixed inset-0 z-50 flex justify-end bg-black/40 lg:hidden">
              <div className="flex h-full w-full max-w-xs flex-col bg-white p-5 shadow-lg">
                <div className="mb-5 flex items-center justify-between border-b border-border pb-3">
                  <span className="font-display text-lg font-semibold">Filters</span>
                  <button
                    type="button"
                    onClick={() => setMobileFiltersOpen(false)}
                    aria-label="Close filters"
                    className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto">
                  <FilterControls />
                </div>

                <Button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="mt-4 w-full"
                >
                  View {results.length} {results.length === 1 ? "job" : "jobs"}
                </Button>
              </div>
            </div>
          )}

          {/* Job List */}
          <div className="space-y-5">
            {loading ? (
              [0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="flex flex-col gap-6 rounded-xl border border-border/80 bg-white p-6 shadow-xs sm:flex-row"
                >
                  <div className="h-52 w-full shrink-0 animate-pulse rounded-md bg-muted sm:h-44 sm:w-48" />
                  <div className="flex-1 space-y-3">
                    <div className="h-6 w-1/3 animate-pulse rounded bg-muted" />
                    <div className="h-4 w-1/4 animate-pulse rounded bg-muted" />
                    <div className="h-12 w-full animate-pulse rounded bg-muted" />
                    <div className="h-9 w-28 animate-pulse rounded bg-muted" />
                  </div>
                </div>
              ))
            ) : (
              pageItems.map((job) => {
                const slotsLeft = Math.max(0, job.vacancies - job.filled);
                return (
                  <Card
                    key={job.id}
                    className="group overflow-hidden border-border/80 bg-white shadow-xs transition-all hover:border-primary/40 hover:shadow-sm"
                  >
                    <CardContent className="p-0">
                      <div className="flex flex-col sm:flex-row">
                        {job.picture && (
                          <div className="flex w-full shrink-0 items-center justify-center overflow-hidden bg-white sm:w-48 md:w-52">
                            <img
                              src={job.picture}
                              alt={`${job.title} hiring poster`}
                              className="h-52 sm:h-full w-full object-contain"
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div className="flex-1 p-4 sm:p-6">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h2 className="font-display text-2xl font-semibold transition-colors group-hover:text-primary">
                                <Link to="/jobs/$jobId" params={{ jobId: job.id }}>
                                  {job.title}
                                </Link>
                              </h2>
                              <p className="mt-1 text-sm text-muted-foreground">
                                {job.department} · {job.employmentType} · {job.schedule}
                              </p>
                              <p className="mt-1 text-sm font-medium text-primary">
                                {peso(job.salaryMin)} – {peso(job.salaryMax)} per month
                              </p>
                            </div>

                            <Badge variant="outline" className="border-success/40 text-success">
                              {slotsLeft} {slotsLeft === 1 ? "slot" : "slots"} left
                            </Badge>
                          </div>

                          <p className="mt-4 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                            {job.description || job.summary}
                          </p>

                          {job.skills.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-1.5">
                              {job.skills.slice(0, 3).map((s) => (
                                <span
                                  key={s}
                                  className="rounded border border-border bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          )}

                          <Button asChild className="mt-5 w-full sm:w-auto">
                            <Link to="/jobs/$jobId" params={{ jobId: job.id }}>
                              Apply Now
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}

            {!loading && results.length === 0 && (
              <div className="rounded-xl border border-dashed border-border bg-white p-12 text-center shadow-xs">
                <p className="text-sm text-muted-foreground">
                  No vacancies match your filters.
                </p>
                {hasFilters && (
                  <Button variant="outline" size="sm" onClick={resetFilters} className="mt-4">
                    Reset filters
                  </Button>
                )}
              </div>
            )}

            {!loading && results.length > 0 && (
              <div className="flex flex-col items-center justify-between gap-3 pt-2 sm:flex-row">
                <p className="text-sm text-muted-foreground">
                  Showing {from + 1}–{Math.min(from + JOBS_PER_PAGE, results.length)} of{" "}
                  {results.length} {results.length === 1 ? "vacancy" : "vacancies"}
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8 bg-white shadow-xs"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {Array.from({ length: pageCount }, (_, i) => i + 1).map((p) => (
                    <Button
                      key={p}
                      size="icon"
                      variant={p === safePage ? "default" : "outline"}
                      className={`h-8 w-8 text-xs shadow-xs ${p === safePage ? "" : "bg-white"}`}
                      onClick={() => setPage(p)}
                      aria-label={`Page ${p}`}
                    >
                      {p}
                    </Button>
                  ))}
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8 bg-white shadow-xs"
                    disabled={safePage >= pageCount}
                    onClick={() => setPage((p) => p + 1)}
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}