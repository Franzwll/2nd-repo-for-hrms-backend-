import { useState, Suspense, lazy } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EssHeroBanner } from "@/components/modules/ess/EssHeroBanner";
import { EssBrandMark } from "@/components/modules/ess/shared/EssBrandMark";
import {
  EssPageHeaderIcon,
  type EssPageIconKey,
} from "@/components/modules/ess/shared/essPageIcons";
import { Skeleton } from "@/components/ui/skeleton";
import { QuickClockModal } from "@/components/modules/ess/modals/QuickClockModal";
import { EssAiAssistantModal } from "@/components/modules/ess/modals/EssAiAssistantModal";

// Lazy-loaded tab components — shows skeleton while loading
const EssOverviewTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssOverviewTab").then((m) => ({ default: m.EssOverviewTab }))
);
const EssAttendanceTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssAttendanceTab").then((m) => ({ default: m.EssAttendanceTab }))
);
const EssPayrollTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssPayrollTab").then((m) => ({ default: m.EssPayrollTab }))
);
const EssDocumentsTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssDocumentsTab").then((m) => ({ default: m.EssDocumentsTab }))
);
const EssDocumentsExport = lazy(() =>
  import("@/components/modules/ess/tabs/EssDocumentsExport").then((m) => ({ default: m.EssDocumentsExport }))
);
const EssAllRequestsTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssAllRequestsTab").then((m) => ({ default: m.EssAllRequestsTab }))
);
const EssPromotionTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssPromotionTab").then((m) => ({ default: m.EssPromotionTab }))
);
const EssRecognitionTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssRecognitionTab").then((m) => ({ default: m.EssRecognitionTab }))
);
const EssBenefitsTab = lazy(() =>
  import("@/components/modules/ess/tabs/EssBenefitsTab").then((m) => ({ default: m.EssBenefitsTab }))
);

/** Full-page skeleton shown while any ESS tab module is loading. */
function EssPageSkeleton() {
  return (
    <div className="space-y-6 animate-in fade-in duration-200" aria-busy="true" aria-label="Loading ESS module">
      {/* Stat cards skeleton */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-border/60 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-8 w-8 rounded-md" />
            </div>
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-full mt-2" />
          </div>
        ))}
      </div>

      {/* Table skeleton */}
      <div className="rounded-lg border border-border/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-3 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-[160px] rounded-md" />
            <Skeleton className="h-9 w-[140px] rounded-md" />
            <Skeleton className="h-9 w-[130px] rounded-md" />
          </div>
        </div>
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="h-8 flex-[2]" style={{ opacity: 1 - i * 0.15 }} />
            <Skeleton className="h-8 flex-1" style={{ opacity: 1 - i * 0.15 }} />
            <Skeleton className="h-8 flex-1" style={{ opacity: 1 - i * 0.15 }} />
            <Skeleton className="h-8 w-20" style={{ opacity: 1 - i * 0.15 }} />
            <Skeleton className="h-8 w-24" style={{ opacity: 1 - i * 0.15 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmployeeEss() {
  const navigate = useNavigate();
  // Global Quick Action Modals
  const [clockModalOpen, setClockModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  // Sync category query parameter from TanStack Router URL (e.g. ?category=Attendance)
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const params = new URLSearchParams(searchStr || "");
  const categoryParam = params.get("category");

  const getPageTitle = () => {
    switch (categoryParam) {
      case "Schedule":
        return "Weekly Shift Schedule & Roster";
      case "Clocking":
        return "Daily Web Clocking";
      case "Leave":
        return "My Attendance";
      case "Payroll":
      case "Payslip":
        return "My Payroll";
      case "Performance":
      case "Promotion":
        return "My Performance";
      case "Documents":
      case "RequestDoc":
        return "My Documents";
      case "Recognition":
        return "My Feed";
      case "Requests":
      case "COE":
        return "All Requests Tracker";
      case "Benefits":
      case "Statutory":
        return "Statutory Benefits & HMO";
      case "Attendance":
        return "My Attendance";
      default:
        return "Overview";
    }
  };

  const getPageDescription = () => {
    switch (categoryParam) {
      case "Schedule":
        return "7-day weekly shift assignments and station assignments. Arrange shift swaps from My Request → Attendance.";
      case "Clocking":
        return "Live web clocking terminal, real-time punch records, and station geolocation verification.";
      case "Leave":
        return "Live web clocking, weekly roster, and biometric records. File leave from My Request → Attendance.";
      case "Payroll":
      case "Payslip":
        return "Net pay, payslips, loans, benefits, and tax documents.";
      case "Performance":
      case "Promotion":
        return "Review your performance evaluation and learning progress. File career requests from My Request → Promotion.";
      case "Documents":
      case "RequestDoc":
        return "View submitted, missing, and available employment documents. Request official records from My Request → Documents.";
      case "Recognition":
        return "Explore achievements, amplify praise, and celebrate hotel service values on the public Wall of Fame.";
      case "Requests":
      case "COE":
        return "Track all your filed requests, review statuses, and approval history.";
      case "Benefits":
      case "Statutory":
        return "Review SSS, PhilHealth, Pag-IBIG HDMF, and healthcare coverage.";
      case "Attendance":
        return "Live web clocking terminal, weekly shift roster, and biometric time records.";
      default:
        return "Your personal HR hub — attendance, payroll, documents, requests, and career tools at a glance.";
    }
  };

  const attendanceInitialTab = categoryParam === "Schedule" ? "roster" : "clocking";

  const pageIconKey: EssPageIconKey | null = (() => {
    switch (categoryParam) {
      case "Attendance":
      case "Schedule":
      case "Clocking":
      case "Leave":
        return "attendance";
      case "Payroll":
      case "Payslip":
        return "payroll";
      case "Performance":
      case "Promotion":
        return "performance";
      case "Documents":
      case "RequestDoc":
        return "documents";
      case "Recognition":
        return "feed";
      case "Requests":
      case "COE":
        return "request";
      default:
        return null;
    }
  })();

  const isDocumentsPage = categoryParam === "Documents" || categoryParam === "RequestDoc";
  const isPayrollPage = categoryParam === "Payroll" || categoryParam === "Payslip";

  const headerActions = isDocumentsPage ? (
    <Suspense fallback={null}>
      <EssDocumentsExport />
    </Suspense>
  ) : isPayrollPage ? (
    <Button
      variant="outline"
      size="sm"
      className="cursor-pointer gap-1.5 shadow-xs"
      onClick={() =>
        navigate({ to: "/employee/my-requests/$module", params: { module: "payroll" } })
      }
    >
      <FileQuestion className="h-4 w-4 text-primary" /> File inquiry
    </Button>
  ) : undefined;

  return (
    <div className="space-y-6">
      {/* Personalized greeting for Overview; module header for category pages */}
      {!categoryParam ? (
        <EssHeroBanner />
      ) : (
        <div className="-mx-1 mb-4 space-y-3 px-1 pb-1 pt-1">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center text-primary">
                {pageIconKey ? (
                  <EssPageHeaderIcon page={pageIconKey} />
                ) : (
                  <EssBrandMark className="h-11 w-11" />
                )}
              </span>
              <div>
                <h1 className="font-display text-[1.8rem] font-bold leading-tight tracking-tight sm:text-[2rem]">
                  {getPageTitle()}
                </h1>
                <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
                  {getPageDescription()}
                </p>
              </div>
            </div>
            {headerActions && (
              <div className="flex items-center gap-2 self-start">{headerActions}</div>
            )}
          </div>
        </div>
      )}

      {/* ── Module Content with Skeleton Loading ── */}
      <Suspense fallback={<EssPageSkeleton />}>
        {!categoryParam && <EssOverviewTab />}
        {(categoryParam === "Attendance" ||
          categoryParam === "Clocking" ||
          categoryParam === "Schedule" ||
          categoryParam === "Leave") && <EssAttendanceTab initialTab={attendanceInitialTab} />}
        {(categoryParam === "Payroll" || categoryParam === "Payslip") && <EssPayrollTab />}
        {(categoryParam === "Documents" || categoryParam === "RequestDoc") && <EssDocumentsTab />}
        {(categoryParam === "Requests" || categoryParam === "COE") && <EssAllRequestsTab />}
        {categoryParam === "Recognition" && <EssRecognitionTab />}
        {(categoryParam === "Benefits" || categoryParam === "Statutory") && <EssBenefitsTab />}
        {(categoryParam === "Promotion" || categoryParam === "Performance") && <EssPromotionTab />}
      </Suspense>

      {/* ── Global Modals ── */}
      <QuickClockModal open={clockModalOpen} onOpenChange={setClockModalOpen} />
      <EssAiAssistantModal
        open={aiModalOpen}
        onOpenChange={setAiModalOpen}
        onNavigateCategory={(cat) => {
          if (cat.startsWith("MyRequest:")) {
            const module = cat.split(":")[1];
            if (module === "attendance" || module === "documents" || module === "payroll" || module === "promotion") {
              navigate({ to: "/employee/my-requests/$module", params: { module } });
            }
            return;
          }
          if (cat === "Schedule" || cat === "Clocking" || cat === "Attendance" || cat === "Leave") {
            navigate({ to: "/employee/ess", search: { category: cat } });
          } else if (cat === "Payroll") {
            navigate({ to: "/employee/ess", search: { category: "Payroll" } });
          } else if (cat === "Documents") {
            navigate({ to: "/employee/ess", search: { category: "Documents" } });
          } else if (cat === "Recognition") {
            navigate({ to: "/employee/ess", search: { category: "Recognition" } });
          }
        }}
      />
    </div>
  );
}

export default EmployeeEss;
