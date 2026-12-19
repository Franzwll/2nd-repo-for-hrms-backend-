// Static contract checks for responsive primitives. Exit 1 on any failure.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const read = (p) => readFileSync(resolve(root, p), "utf8");
let failures = 0;
function has(file, needle, label) {
  const ok = read(file).includes(needle);
  console.log(`${ok ? "PASS" : "FAIL"} ${label} — ${file} contains "${needle}"`);
  if (!ok) failures++;
}

has("components/ui/dialog.tsx", "w-[calc(100vw-2rem)]", "DialogContent viewport width");
has("components/ui/dialog.tsx", "max-h-[90dvh]", "DialogContent max height");
has("components/ui/dialog.tsx", "overflow-y-auto", "DialogContent internal scroll");
has("components/ui/dialog.tsx", "overflow-hidden", "DialogContent non-scroll shell (close stays fixed)");
has("components/ui/dialog.tsx", "min-h-0 flex-1 flex-col gap-4 overflow-y-auto", "DialogContent inner scroll wrapper");
has("components/ui/alert-dialog.tsx", "max-h-[90dvh]", "AlertDialogContent max height");
has("components/ui/sheet.tsx", "max-h-[90dvh]", "Sheet top/bottom max height");
has("components/ui/drawer.tsx", "max-h-[90dvh]", "DrawerContent max height");

// Task 6: org chart fits narrow containers on mount
has("components/modules/CoreHCM.tsx", "orgChartRef", "Org chart container ref");
has("components/modules/CoreHCM.tsx", "clientWidth", "Org chart fit-to-width scale");
has("components/modules/CoreHCM.tsx", "}, [hcmLoading]);", "Org chart fit runs after loading (canvas mounted)");

// Task 5: recruitment vacancy list only forces 1240px at xl, stacked cards below
has("components/modules/RecruitmentManagement.tsx", "xl:min-w-[1240px]", "Vacancy list xl min-width");
{
  const src = read("components/modules/RecruitmentManagement.tsx");
  const bad = src.includes("md:min-w-[1240px]") || src.includes("md:grid-cols-[minmax(220px,2fr)");
  console.log(`${bad ? "FAIL" : "PASS"} Vacancy list md breakpoint removed`);
  if (bad) failures++;
}

// Task 3 (redefined): phone column-hiding on widest raw tables (head+cell pairs).
// portal/DataTable is unused in modules, so hideBelowMd lives on the real tables.
function countAtLeast(file, needle, min, label) {
  const n = read(file).split(needle).length - 1;
  const ok = n >= min;
  console.log(`${ok ? "PASS" : "FAIL"} ${label} — ${file} has ${n}x "${needle}" (need >=${min})`);
  if (!ok) failures++;
}
countAtLeast("components/modules/UserManagement.tsx", "hidden md:table-cell", 2, "User roster hides Department on phone");
countAtLeast("components/modules/EmployeeRecords.tsx", "hidden md:table-cell", 4, "Employee list hides Type+Date Hired on phone");
countAtLeast("components/modules/AuditLogs.tsx", "hidden md:table-cell", 4, "Audit log hides Device/IP+URL on phone");

// Task 4 (after-state find): at md the fixed-width search overlapped the portal
// title. Fix: narrower search at md + title hidden at md (sidebar brand shows there).
has("components/portal/GlobalSearch.tsx", "hidden w-48 md:block lg:w-80", "GlobalSearch fluid at md");
has("components/portal/PortalShell.tsx", "shrink-0 md:hidden lg:block", "Portal title hidden at md only");
countAtLeast("components/modules/CoreHCM.tsx", "setScale(fitScale())", 2, "Org chart fit used by effect + reset");
countAtLeast("components/modules/UserManagement.tsx", "md:hidden", 1, "User roster department subtext on phone");
{
  const pkg = JSON.parse(readFileSync(resolve(root, "../package.json"), "utf8"));
  const ok = Boolean(pkg.scripts?.["check:responsive"]);
  console.log(`${ok ? "PASS" : "FAIL"} check:responsive npm script wired`);
  if (!ok) failures++;
}

// Task 1: PublicShell inline nav from md, footer padding scale
has("components/public/PublicShell.tsx", "hidden items-center gap-5 md:flex xl:gap-8", "PublicShell inline nav from md");
has("components/public/PublicShell.tsx", "py-12 md:py-16", "PublicShell footer padding scale");

// Task 2: Chatbot panel fits short viewports, label hidden on phone
has("components/public/Chatbot.tsx", "h-[min(33rem,calc(100dvh-7rem))]", "Chatbot panel fits short viewports");
has("components/public/Chatbot.tsx", "hidden text-sm font-medium tracking-tight sm:inline", "Chatbot label hidden on phone");

// Task 3: HiringProcess tablet columns, landing section padding scale
has("components/public/landing-sections.tsx", "sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5", "HiringProcess tablet columns");
has("components/public/landing-sections.tsx", "py-14 md:py-20", "Landing section padding scale");

// Task 4: Home marquee responsive columns, touch caption, hero CTA widths
has("routes/_landing/index.tsx", "--row-cols: 2", "Marquee 2 cols on small phones");
has("routes/_landing/index.tsx", "@media (hover: none)", "Marquee touch caption");
has("routes/_landing/index.tsx", "prefers-reduced-motion", "Marquee reduced motion");
has("routes/_landing/index.tsx", "w-full sm:w-auto", "Hero CTAs full width on phone");

// Task 5: Jobs list phone card scale + drawer close target
has("routes/_landing/jobs.index.tsx", "h-52 sm:h-full", "Jobs poster capped on phone");
has("routes/_landing/jobs.index.tsx", "p-4 sm:p-6", "Jobs card padding scale");
has("routes/_landing/jobs.index.tsx", "grid h-9 w-9 place-items-center", "Jobs drawer close 36px target");

// Task 6: Job detail two-column only at lg, apply form ordered after header on mobile
has("routes/_landing/jobs.$jobId.tsx", "lg:grid-cols-[1fr_400px]", "Job detail lg two-column");
{
  const src = read("routes/_landing/jobs.$jobId.tsx");
  const bad = src.includes("md:grid-cols-[1fr_400px]");
  console.log(`${bad ? "FAIL" : "PASS"} Job detail md breakpoint removed`);
  if (bad) failures++;
}
has("routes/_landing/jobs.$jobId.tsx", "order-3 min-w-0 lg:order-none", "Job detail details ordered after form on mobile");

// Task 7: About stats fit phone, FAQ pills single scrollable row
has("routes/_landing/about.tsx", "text-2xl font-semibold tracking-tight text-foreground whitespace-nowrap sm:text-3xl md:text-5xl", "About stat values fit phone");
has("routes/_landing/faq.tsx", "overflow-x-auto border-b border-border pb-4 sm:flex-wrap", "FAQ pills single row on phone");

// Task 8: Login show-password 36px target, form width consistent below lg
has("routes/_login/login.tsx", "grid h-9 w-9 place-items-center", "Login show-password 36px target");
has("routes/_login/login.tsx", "w-full max-w-md lg:max-w-md", "Login form capped below lg");

// Final review fix: touch caption bottom-anchored, no backdrop blur, title wraps 2 lines
has("routes/_landing/index.tsx", "backdrop-filter: none", "Touch caption poster visible");
has("routes/_landing/index.tsx", "justify-content: flex-end", "Touch caption bottom anchored");

// Portal Task 1: Settings preference rows stack on phone (card overflowed at 360px)
countAtLeast("components/modules/Settings.tsx", "flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between", 5, "Settings preference rows stack on phone");
has("components/modules/Settings.tsx", "grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2", "Settings grid track shrinks on phone");

// Portal Task 2: Recruitment toolbar actions wrap on phone (Add applicant overflowed 2px)
has("components/modules/RecruitmentManagement.tsx", "flex flex-wrap w-full items-center gap-2 sm:ml-auto sm:w-auto", "Recruitment toolbar wraps");

// Portal Task 3: Employee dashboard feed/announcements cards shrink and wrap
has("routes/employee/index.tsx", "flex min-w-0 flex-col justify-between border-border/70 shadow-xs", "Employee feed card min-w-0");
has("components/portal/AnnouncementsCard.tsx", "border-border/70 flex flex-col justify-between shadow-xs min-w-0", "AnnouncementsCard min-w-0");
has("components/portal/AnnouncementsCard.tsx", "flex flex-wrap items-center justify-between gap-3", "AnnouncementsCard header wraps");

// Portal Task 4: table first cells keep one-line names/timestamps on phone
has("components/modules/AuditLogs.tsx", "text-xs whitespace-nowrap text-muted-foreground", "Audit timestamp one line");
has("components/modules/NewHireOnboarding.tsx", "min-w-[170px]", "Onboarding name column min width");
has("components/modules/EmployeeRecords.tsx", "min-w-[170px]", "Employee name column min width");

// Dark Task 1: dark primary/destructive tokens bright enough for small text on espresso
has("styles.css", "--primary: oklch(0.66 0.18 22)", "Dark primary token lightness");
has("styles.css", "--destructive: oklch(0.7 0.18 23)", "Dark destructive token lightness");
has("components/portal/PortalShell.tsx", "bg-gold px-1 text-[10px] font-semibold text-gold-foreground", "Gold badge dark text");
countAtLeast("components/portal/PortalShell.tsx", "bg-primary-strong", 2, "Portal badges/avatar on primary-strong");
has("routes/superadmin/index.tsx", "dark:text-warning", "Warning chip dark text");
has("components/modules/ess/EssManagement.tsx", "dark:text-rose-400", "ESS queue Rejected dark pair");
has("components/modules/ess/EssManagement.tsx", "dark:text-sky-400", "ESS queue Under Review dark pair");
has("components/modules/ess/EssManagement.tsx", "dark:text-emerald-400", "ESS queue Completed dark pair");

// Dark Task 2: Announcements unread badge + employee shift badge readable in dark
has("components/portal/AnnouncementsCard.tsx", "dark:text-gold", "Announcements unread badge dark text");
has("routes/employee/index.tsx", "text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-400", "On-shift badge dark pair");

// Dark fix pass: solid fills use primary-strong (white text contrast), text primary raised
has("components/ui/tabs.tsx", "data-[state=active]:bg-primary-strong", "Tabs active fill primary-strong");
has("components/ui/badge.tsx", "bg-primary-strong text-primary-foreground", "Badge default fill primary-strong");
has("components/portal/WorkflowTabs.tsx", "data-[state=active]:bg-primary-strong", "WorkflowTabs active fill primary-strong");
has("components/modules/ess/EssManagement.tsx", "dark:text-amber-400", "ESS queue Pending dark pair");
has("components/modules/ess/EssManagement.tsx", "dark:text-slate-400", "ESS queue Cancelled dark pair");
countAtLeast("components/modules/ess/shared/EssStatusBadge.tsx", "dark:text-sky-400", 8, "EssStatusBadge sky dark pairs");
has("routes/employee/index.tsx", "dark:text-slate-400", "Employee shift slate dark pair");

// Dark fix pass 2: two non-contiguous solid fills the sweep pattern missed
has("routes/superadmin/index.tsx", "bg-primary-strong px-2.5", "Dashboard range toggle solid strong");
has("routes/employee/index.tsx", "w-full bg-primary-strong text-xs", "Employee Wall of Fame CTA solid strong");

// Typography: arbitrary text sizes must be on the standard scale (allowlist, not banned list)
{
  const allowedPx = new Set(["10", "11", "13", "32", "60", "84"]);
  const bannedTracking = ["tracking-[0.12em]", "tracking-[0.14em]", "tracking-[0.16em]", "tracking-[0.2em]", "tracking-[0.22em]"];
  const hits = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = resolve(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx|ts)$/.test(name) && name !== "routeTree.gen.ts") {
        const norm = p.split("\\").join("/");
        if (norm.endsWith("brand/Logo.tsx")) continue;
        const src = readFileSync(p, "utf8");
        for (const m of src.matchAll(/text-\[(\d+(?:\.\d+)?)(px|rem)\]/g)) {
          if (m[2] === "rem" || !allowedPx.has(m[1])) hits.push(`${norm.split("/src/")[1]} :: ${m[0]}`);
        }
        for (const b of bannedTracking) if (src.includes(b)) hits.push(`${norm.split("/src/")[1]} :: ${b}`);
      }
    }
  };
  walk(root);
  console.log(`${hits.length ? "FAIL" : "PASS"} Typography arbitrary-size allowlist (${hits.length} off-scale hits)`);
  if (hits.length) console.log("  " + hits.slice(0, 8).join("\n  "));
  if (hits.length) failures++;
}
has("styles.css", "font-size: 0.6875rem", "Eyebrow utility size standard");
has("components/ui/report-menu.tsx", 'label = "Generate report"', "Report button sentence case");
has("routes/_landing/about.tsx", "tracking-tight md:text-5xl", "About H1 standard scale");
has("routes/_landing/jobs.$jobId.tsx", "max-w-[68ch]", "Job detail measure cap");

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll primitive checks passed");
