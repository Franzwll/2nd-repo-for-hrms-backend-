// Static contract checks for responsive primitives. Exit 1 on any failure.
import { readFileSync } from "node:fs";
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

// Task 4 (after-state find): GlobalSearch fixed w-64 at md overlaps portal title at 768px.
has("components/portal/GlobalSearch.tsx", "hidden w-64 lg:block", "GlobalSearch desktop-only (lg+)");

if (failures) { console.log(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll primitive checks passed");
