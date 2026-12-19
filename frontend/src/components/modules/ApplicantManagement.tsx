import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  ArrowRightCircle,
  Award,
  Ban,
  BarChart3,
  BookMarked,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Circle,
  ClipboardList,
  Clock,
  GraduationCap,
  HelpCircle,
  Hourglass,
  Info,
  CheckCircle2,
  Check,
  ClipboardCheck,
  Download,
  Eye,
  ExternalLink,
  FileText,
  Flag,
  Lock,
  Link2,
  CalendarPlus,
  History,
  LayoutGrid,
  Loader2,
  Mail,
  MapPin,
  Maximize2,
  Monitor,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Printer,
  Repeat2,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Upload,
  User,
  UserPlus,
  Users,
  MessageSquare,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Copy,
  Phone,
  PhoneOff,
  Volume2,
  VolumeX,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { ListBody } from "@/components/portal/ListBody";
import { InterviewCalendarView } from "@/components/applicants/InterviewCalendarView";
import { ActivityTimelineSection } from "@/components/applicants/ApplicantActivitySections";
import {
  FinalEvaluationFullResultDialog,
  type FullResultTarget,
} from "@/components/applicants/FinalEvaluationFullResultDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { TableRowsSkeleton } from "@/components/ui/loading-skeletons";
import { TablePagination } from "@/components/ui/table-pagination";
import { usePagination } from "@/hooks/usePagination";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_PRACTICAL_CRITERIA,
  FINAL_EVALUATION_WEIGHTS,
  VERIFICATION_DOC_TYPES,
  computeTopCandidateTier,
  facilities,
  getFacilityById,
  requiresAssessment,
  requiresPractical,
  requiresFinalInterview,
  topCandidateTierMeta,
  type AssessmentTestRow,
  type Facility,
  type FacilityStatus,
  type FinalEvaluationRow,
  type FinalRecommendation,
  type FinalScoreBreakdownItem,
  type PassFail,
  type PracticalTestRow,
  type VerificationDocType,
} from "@/data/applicants";
import {
  assessmentCriteria,
  interviewers,
  screeningCriteria,
  statusMeta,
  TODAY_ISO,
  type Applicant,
  type ApplicantStatus,
  type AuditEntry,
  type Interview,
} from "@/data/applicants";
import { departments, positions, type NewHire } from "@/data/hr";
import { reportedEntitiesStore, type ReportedEntityType } from "@/data/reported-entities";
import { DEFAULT_ACCOUNT_PASSWORD, hireStore, useHires } from "@/data/hires";
import { jobs } from "@/data/jobs";
import { useNavigate } from "@tanstack/react-router";
import { cn, downloadTextFile } from "@/lib/utils";
import { useHighlightId, highlightRowClass } from "@/hooks/useHighlight";
import { getUser, roleKeyFor } from "@/lib/auth";
import { SortHead, useSort } from "@/components/portal/sortable";
import {
  applicantDocumentsApi,
  applicantsApi,
  assessmentInvitesApi,
  assessmentQuestionsApi,
  assessmentTestsApi,
  assessmentsApi,
  auditLogApi,
  coreHcmApi,
  finalEvaluationsApi,
  facilitiesApi,
  interviewsApi,
  jobPostsApi,
  onboardingItemsApi,
  practicalTestsApi,
  screeningApi,
  settingsApi,
  type ApiApplicant,
  type ApiApplicantDocument,
  type ApiApplicantHistory,
  type ApiApplicantHistoryRow,
  type ApiAssessmentTest,
  type ApiDocumentVerificationCheck,
  type ApiDepartment,
  type ApiFacility,
  type ApiFinalEvaluation,
  type ApiFinalEvaluationPreview,
  type ApiInterview,
  type ApiJobPost,
  type ApiPosition,
  type ApiPracticalTest,
  type ApiScreeningPreview,
  type ApiScreeningReference,
  type ApiSystemUser,
  type ScreeningReferencePayload,
} from "@/lib/api";
import {
  describeExport,
  exportReport,
  type ReportData,
  type ReportFormat,
} from "@/lib/report-export";
import { SecureExportDialog } from "@/components/ui/secure-export-dialog";
import { ReportMenu, usePasswordGate, useSecuredPrint } from "@/components/ui/report-menu";
import { ScreeningStageStepper } from "@/components/ScreeningStageStepper";
import {
  ZoomEmbeddedMeeting,
  type ZoomChatEntry,
  type ZoomEmbeddedMeetingHandle,
  type ZoomEmbedState,
} from "@/components/applicants/ZoomEmbeddedMeeting";
import { InterviewEvaluationForm } from "@/components/applicants/InterviewEvaluationForm";
import {
  isValidEmail,
  isValidName,
  isValidPhone,
  sanitizeName,
  sanitizePhone,
} from "@/lib/validation";

function transformApiApplicant(raw: ApiApplicant): Applicant {
  const wrapped = (raw as { data?: ApiApplicant } | null | undefined)?.data;
  const a: ApiApplicant = wrapped && wrapped.applicant_id ? wrapped : raw;
  const position = a.job_post?.title || "Front Desk Receptionist";
  return {
    id: a.applicant_code || `APP-${a.applicant_id}`,
    dbId: a.applicant_id,
    name: a.name,
    email: a.email,
    phone: a.phone || "0912 345 6789",
    position,
    jobId: String(a.job_post_id),
    appliedAt: formatUtcToPH24(a.applied_at, "2026-07-25 12:00"),
    createdAt: a.created_at ?? null,
    updatedAt: a.updated_at ?? null,
    screenedAt:
      (a as any).latest_screening?.processed_at ??
      (a as any).latest_screening?.created_at ??
      (a as any).screening_detail?.processed_at ??
      null,
    score: a.fit_score || 0,
    status: a.status,
    stage: a.stage,
    source: (a.source || "Online Portal") as any,
    entities: a.screening_entities?.map((e) => ({ label: e.label, value: e.value })) || [],
    breakdown: a.screening_scores?.map((s) => ({ criterion: s.criterion, score: s.score })) || [],
    flags: a.flags_json || [],
    summary: a.summary || "",
    screening_detail: (a.latest_screening as Applicant["screening_detail"]) ?? null,
    // Stream the resume through the API (same-origin, ?token= auth) instead of
    // the cross-origin /storage URL — browsers refuse to render cross-origin
    // files inside the review dialog's preview <iframe>/<img>, which showed
    // a blank white panel. resume_original_name keeps the file-type branches
    // (.pdf/.docx/.doc/.png) working since this URL has no extension.
    resumeUrl: a.resume_url ? applicantsApi.resumeDocumentUrl(a.applicant_id) : null,
    resumeOriginalName: (a as any).resume_original_name ?? null,
    docCount: typeof a.documents_count === "number" ? a.documents_count : 0,
    // Core HCM position flags (owner) — same rule the API enforces, so a stage
    // is never offered for a position whose save would be rejected. Every
    // applicant for a flagged position (e.g. Front Desk) must undergo it.
    requiresPractical: requiresPractical(position, a.job_post?.requires_practical),
    requiresAssessment: requiresAssessment(position, a.job_post?.requires_assessment),
    requiresFinalInterview: requiresFinalInterview(position, a.job_post?.requires_final_interview),
    // Offer workflow (7-day response window) — drives the Final Evaluation
    // modal's offer banner and the Accept / Decline applicant buttons.
    offerStatus: a.offer_status ?? null,
    offerSalary: a.offer_salary ?? null,
    offerSalaryBand: a.offer_salary_band ?? null,
    offerNegotiations: a.offer_negotiations ?? [],
    offerSentAt: a.offer_sent_at ?? null,
    offerExpiresAt: a.offer_expires_at ?? null,
    offerStartDate: a.offer_start_date ?? null,
    offerDaysLeft: a.offer_days_left ?? null,
    offerResponseChannel: a.offer_response_channel ?? null,
    offerResponseNote: a.offer_response_note ?? null,
    offerRespondedAt: a.offer_responded_at ?? null,
    offerResponseRecordedBy: a.offer_response_recorded_by ?? null,
    rejectedAt: a.rejected_at ?? null,
    cooldownLiftedAt: a.cooldown_lifted_at ?? null,
    address: a.address ?? null,
    archivedAt: a.archived_at ?? null,
    archivedBy: a.archived_by ?? null,
    archivedReason: a.archived_reason ?? null,
    isArchived: a.is_archived ?? Boolean(a.archived_at),
    isBlocked: a.is_blocked ?? false,
    blockedAt: a.blocked_at ?? null,
    blockedBy: a.blocked_by ?? null,
    blockedReason: a.blocked_reason ?? null,
    blockScope: a.block_scope ?? null,
    blockExpiresAt: a.block_expires_at ?? null,
    isActiveBlocked: a.is_active_blocked ?? Boolean(a.is_blocked),
    rejectedAtStage: a.rejected_at_stage ?? null,
    allowedReturnStages: a.allowed_return_stages ?? null,
  };
}

/** How an applicant's offer reply reached HR. There is no applicant portal /
 *  inbound email-SMS integration, so HR records the medium. */
type OfferResponseChannel = "Email" | "SMS" | "Call" | "In person";
const OFFER_RESPONSE_CHANNELS: OfferResponseChannel[] = ["Email", "SMS", "Call", "In person"];

type ReturnTargetStage =
  | "Screened"
  | "Accepted"
  | "Interview Scheduled"
  | "Assessed"
  | "Assessment Test"
  | "Practical Test"
  | "Final Interview"
  | "Final Evaluation"
  | "Offer";

const RETURN_TARGET_STAGES: { value: ReturnTargetStage; label: string }[] = [
  { value: "Screened", label: "Screened — pipeline entry" },
  { value: "Accepted", label: "Accepted — resume verified" },
  { value: "Interview Scheduled", label: "Interview Scheduled" },
  { value: "Assessed", label: "Assessed — interview completed" },
  { value: "Assessment Test", label: "Assessment Test" },
  { value: "Practical Test", label: "Practical Test" },
  { value: "Final Interview", label: "Final Interview" },
  { value: "Final Evaluation", label: "Final Evaluation" },
  { value: "Offer", label: "Offer" },
];

/** Pipeline order used by the stage dialogs to mark a move as rollback or advance. */
const APPLICANT_STAGE_ORDER: Record<string, number> = {
  Screened: 0,
  Accepted: 1,
  "Interview Scheduled": 2,
  Assessed: 3,
  "Assessment Test": 4,
  "Practical Test": 5,
  "Final Interview": 6,
  "Final Evaluation": 7,
  Offer: 8,
  Hired: 9,
};

/** Normalized offer state for the final-evaluation decision (null when no
 *  offer was ever sent). Drives the offer banners + Accept / Decline gates. */
type OfferState = {
  status: "Pending" | "Accepted" | "Declined";
  expired: boolean;
  daysLeft: number | null;
  startDate: string | null;
};

function offerStateOf(
  a: Pick<Applicant, "offerStatus" | "offerExpiresAt" | "offerStartDate" | "offerDaysLeft">,
): OfferState | null {
  if (a.offerStatus !== "Pending" && a.offerStatus !== "Accepted" && a.offerStatus !== "Declined") {
    return null;
  }
  const expiresMs = a.offerExpiresAt ? new Date(a.offerExpiresAt).getTime() : null;
  const expired =
    a.offerStatus === "Pending" &&
    expiresMs != null &&
    !Number.isNaN(expiresMs) &&
    expiresMs < Date.now();
  const daysLeft =
    a.offerDaysLeft ??
    (expiresMs != null && !Number.isNaN(expiresMs)
      ? Math.max(0, Math.ceil((expiresMs - Date.now()) / 86_400_000))
      : null);

  return {
    status: a.offerStatus,
    expired,
    daysLeft: a.offerStatus === "Pending" ? daysLeft : null,
    startDate: a.offerStartDate ?? null,
  };
}

/** Short one-line offer summary shared by the profile, pipeline and the
 *  Final Evaluation modal banners. */
function offerStateLabel(s: OfferState): string {
  if (s.status === "Pending") {
    return s.expired
      ? "No response within the 7-day window — treated as declined"
      : `Awaiting applicant response${s.daysLeft != null ? ` · ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left` : ""}`;
  }
  if (s.status === "Accepted") {
    return s.startDate ? `Offer accepted — starts ${s.startDate}` : "Offer accepted";
  }
  return "Offer declined — Failed";
}

/** Mock resume screening result — used until real screening data exists for an applicant. */
function screeningResultFor(a: Applicant) {
  if (a.entities.length > 0) return { entities: a.entities, score: a.score };
  const keywords = keywordLibrary[a.position] ?? [];
  return {
    entities: keywords.map((k, i) => ({
      label: i === 0 ? "SKILL" : i === 1 ? "EDU" : i % 2 === 0 ? "SKILL" : "ORG",
      value: k,
    })),
    score: 78 + ((a.id.charCodeAt(0) + a.id.length * 7) % 18),
  };
}

/** Converts "HH:MM" from the API into the "HH:MM AM/PM" slot format. */
const formatApiTime = (t: string | null | undefined) => {
  if (!t) return "—";
  if (/AM|PM/i.test(t)) return t;
  const [h, m] = t.split(":").map(Number);
  const hour = h ?? 12;
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h12).padStart(2, "0")}:${String(m ?? 0).padStart(2, "0")} ${suffix}`;
};

/** Converts a UTC ISO datetime from the API into Philippine Time
 *  (Asia/Manila, UTC+8) as "YYYY-MM-DD HH:MM" 24h. The backend stores
 *  `applied_at` as a UTC timestamp, so the raw value must be shifted or
 *  evening UTC applications would show on the wrong day. Kept 24h so
 *  string sorting stays chronological — display goes through
 *  `displayAppliedAt` for the 12h AM/PM form. */
const formatUtcToPH24 = (iso: string | null | undefined, fallback: string): string => {
  if (!iso) return fallback;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return fallback;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(dt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
};

/** Display form of an appliedAt value — "YYYY-MM-DD hh:mm AM/PM".
 *  Pass-through when already 12h; converts legacy "YYYY-MM-DD HH:MM"
 *  24h strings (mock rows) to AM/PM. */
const displayAppliedAt = (v: string | null | undefined): string => {
  if (!v) return "—";
  if (/AM|PM/i.test(v)) return v;
  const m = v.match(/(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/);
  if (!m) return v;
  const hour = Number(m[2]);
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${m[1]} ${String(h12).padStart(2, "0")}:${m[3]} ${suffix}`;
};

/**
 * Splits an applied date into a readable short date (e.g. "Nov 5, 2026") and time ("03:48 PM").
 */
const formatDisplayDate = (v: string | null | undefined): { date: string; time: string } => {
  if (!v) return { date: "—", time: "" };
  const shown = displayAppliedAt(v);
  const parts = shown.split(" ");
  if (parts.length >= 2) {
    const rawDate = parts[0] ?? "";
    const time = parts.slice(1).join(" ");
    const m = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      const monthNames = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ];
      const monthIdx = parseInt(m[2] ?? "", 10) - 1;
      const day = parseInt(m[3] ?? "", 10);
      const year = m[1] ?? "";
      if (monthIdx >= 0 && monthIdx < 12) {
        return { date: `${monthNames[monthIdx]} ${day}, ${year}`, time };
      }
    }
    return { date: rawDate, time };
  }
  return { date: shown, time: "" };
};

/** Status pill for a past application row (API returns lowercase statuses). */
const historyStatusClass = (status: string) =>
  status === "hired"
    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    : status === "rejected"
      ? "border-destructive/40 bg-destructive/10 text-destructive"
      : "border-border bg-muted/60 text-muted-foreground";

/** Re-application state for one history row: an active block wins, then an
 *  audited cooldown lift, then the cooldown counted from the rejection date. */
function historyReapplyState(
  row: ApiApplicantHistoryRow,
  cooldownDays: number,
): { tone: "blocked" | "cooldown" | "eligible"; label: string; detail?: string | undefined } {
  if (row.is_active_blocked || row.is_blocked) {
    return {
      tone: "blocked",
      label: "Blocked from re-applying",
      detail: row.blocked_reason ?? undefined,
    };
  }
  if (row.cooldown_lifted_at) {
    return {
      tone: "eligible",
      label: "Cooldown lifted — may re-apply",
      detail: `Lifted ${formatDisplayDate(row.cooldown_lifted_at).date}`,
    };
  }
  if (row.status?.toLowerCase() === "rejected" && row.rejected_at) {
    const eligible = new Date(row.rejected_at);
    if (!Number.isNaN(eligible.getTime())) {
      eligible.setDate(eligible.getDate() + cooldownDays);
      const label = eligible.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      if (eligible.getTime() > Date.now()) {
        const days = Math.ceil((eligible.getTime() - Date.now()) / 86_400_000);
        return {
          tone: "cooldown",
          label: `Re-apply after ${label}`,
          detail: `${days} day${days === 1 ? "" : "s"} left`,
        };
      }
      return { tone: "eligible", label: "Eligible to re-apply", detail: `Cooldown ended ${label}` };
    }
  }
  return { tone: "eligible", label: "Eligible to re-apply" };
}

/**
 * Application history for the Activity tab: every attempt for this person,
 * including the current record, with fit, status and re-application state.
 * The Profile tab points here instead of repeating the section.
 */
function ApplicationHistorySection({
  history,
  loading,
  onOverrideCooldown,
  overrideBusy,
  isSuperAdmin,
  onUnblock,
}: {
  history?: ApiApplicantHistory | null | undefined;
  loading?: boolean | undefined;
  onOverrideCooldown?: (() => void) | undefined;
  overrideBusy?: boolean | undefined;
  isSuperAdmin?: boolean | undefined;
  onUnblock?: (() => void) | undefined;
}) {
  const attempts = history?.data ?? [];
  const cooldownDays = history?.cooldown_days ?? 30;
  const blocked = Boolean(history?.block?.is_blocked);
  const cooling = Boolean(history?.cooldown);
  return (
    <section aria-label="Application history" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <History className="h-4 w-4 text-primary" /> Application History
        </h4>
        <div className="flex items-center gap-2">
          {!loading && attempts.length > 0 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
              {attempts.length} application{attempts.length === 1 ? "" : "s"}
            </span>
          )}
          {onOverrideCooldown && (cooling || blocked) && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 cursor-pointer gap-1.5 border-amber-500/30 text-xs text-amber-600 hover:bg-amber-500/10"
              disabled={overrideBusy}
              onClick={onOverrideCooldown}
            >
              {overrideBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              Override cooldown
            </Button>
          )}
        </div>
      </div>

      {blocked && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/8 p-3.5">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-destructive">Applicant is blocked</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {history?.block?.reason ||
                "This applicant is restricted from re-applying. Only a super admin can lift it."}
            </p>
          </div>
          {isSuperAdmin && onUnblock && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 shrink-0 cursor-pointer gap-1.5 border-emerald-500/30 text-xs text-emerald-600 hover:bg-emerald-500/10"
              onClick={onUnblock}
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Lift restriction
            </Button>
          )}
        </div>
      )}

      {!loading &&
        history &&
        (cooling ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 p-3.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                Cooling-down period active
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                May re-apply after {history.cooldown?.eligible_after_label} (
                {history.cooldown?.days_left} day
                {history.cooldown?.days_left === 1 ? "" : "s"} left).
              </p>
            </div>
          </div>
        ) : !blocked ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/8 p-3.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                Eligible to re-apply
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                No cooldown or block restriction is active.
              </p>
            </div>
          </div>
        ) : null)}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={`history-skeleton-${i}`}
              className="h-20 animate-pulse rounded-lg border border-border bg-muted/30"
            />
          ))}
        </div>
      ) : attempts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-[11px] text-muted-foreground">
          No applications recorded for this person yet.
        </p>
      ) : (
        <ol className="relative space-y-3 border-l border-border/70 pl-4">
          {attempts.map((row) => {
            const reapply = historyReapplyState(row, cooldownDays);
            const applied = formatDisplayDate(row.applied_at);
            const fit = row.fit_score == null ? null : Math.round(Number(row.fit_score));
            return (
              <li key={row.applicant_id} className="relative">
                <span
                  className={cn(
                    "absolute -left-[21px] top-1 h-2 w-2 rounded-full ring-2 ring-background",
                    row.is_current ? "bg-primary" : "bg-border",
                  )}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-muted-foreground">
                    {row.applicant_code ?? `#${row.applicant_id}`}
                  </span>
                  {row.is_current && (
                    <Badge
                      variant="outline"
                      className="border-primary/40 text-[10px] text-primary"
                    >
                      Current
                    </Badge>
                  )}
                  {row.stage && (
                    <Badge variant="secondary" className="text-[10px]">
                      {row.stage}
                    </Badge>
                  )}
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize",
                      historyStatusClass(row.status),
                    )}
                  >
                    {row.status || "—"}
                  </span>
                  <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                    {fit == null ? "Fit —" : `Fit ${fit}%`}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs font-semibold text-foreground">
                  {row.position || "—"}
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                  Applied {applied.date}
                  {applied.time ? ` · ${applied.time}` : ""}
                </p>
                <p
                  className={cn(
                    "mt-1.5 flex items-start gap-1.5 text-[11px]",
                    reapply.tone === "blocked"
                      ? "text-destructive"
                      : reapply.tone === "cooldown"
                        ? "text-amber-700 dark:text-amber-300"
                        : "text-emerald-700 dark:text-emerald-300",
                  )}
                >
                  {reapply.tone === "blocked" ? (
                    <Ban className="mt-0.5 h-3 w-3 shrink-0" />
                  ) : reapply.tone === "cooldown" ? (
                    <Clock className="mt-0.5 h-3 w-3 shrink-0" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                  )}
                  <span>
                    {reapply.label}
                    {reapply.detail ? (
                      <span className="text-muted-foreground"> · {reapply.detail}</span>
                    ) : null}
                  </span>
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** One labelled linear meter — the drawer's screening bars, reused per stage. */
function ScoreMeter({
  label,
  value,
  max = 100,
  suffix = "%",
  barClass = "bg-primary",
}: {
  label: string;
  value: number;
  max?: number;
  suffix?: string;
  barClass?: string;
}) {
  const width = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[11px]">
        <span className="truncate text-muted-foreground">{label}</span>
        <span className="shrink-0 font-semibold tabular-nums text-foreground">
          {Math.round(value)}
          {suffix}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", barClass)} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

/**
 * Safely parses any date representation (formatted PH string "YYYY-MM-DD HH:mm",
 * ISO 8601 string, or Date) into year, month (1-12), day, and local midnight timestamp.
 */
function parseDatePartsSafe(
  val: string | Date | null | undefined,
): { year: number; month: number; day: number; timestamp: number } | null {
  if (!val) return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    const d = new Date(val.getFullYear(), val.getMonth(), val.getDate());
    return {
      year: val.getFullYear(),
      month: val.getMonth() + 1,
      day: val.getDate(),
      timestamp: d.getTime(),
    };
  }
  const str = String(val).trim();
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(year, month - 1, day);
    return { year, month, day, timestamp: d.getTime() };
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return null;
  const d = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  return {
    year: dt.getFullYear(),
    month: dt.getMonth() + 1,
    day: dt.getDate(),
    timestamp: d.getTime(),
  };
}

/**
 * Checks whether a date value falls within the target range:
 * - "today": same calendar day
 * - "week": current calendar week (Monday to Sunday) OR within the past 7 days
 * - "month": current calendar month (e.g. October) OR within the past 30 days
 * - "all": unrestricted
 */
function checkDateInRange(
  dateVal: string | Date | null | undefined,
  range: "today" | "week" | "month" | "all",
  now = new Date(),
): boolean {
  if (range === "all") return true;
  const parts = parseDatePartsSafe(dateVal);
  if (!parts) return false;

  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  const nowDay = now.getDate();
  const todayMidnight = new Date(nowYear, nowMonth - 1, nowDay).getTime();

  if (range === "today") {
    return parts.year === nowYear && parts.month === nowMonth && parts.day === nowDay;
  }

  if (range === "week") {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
    const startOfWeek = new Date(nowYear, nowMonth - 1, nowDay - dayOfWeek).getTime();
    const endOfWeek = new Date(
      nowYear,
      nowMonth - 1,
      nowDay - dayOfWeek + 6,
      23,
      59,
      59,
      999,
    ).getTime();
    const rolling7Days = todayMidnight - 6 * 24 * 60 * 60 * 1000;

    return (
      (parts.timestamp >= startOfWeek && parts.timestamp <= endOfWeek) ||
      (parts.timestamp >= rolling7Days && parts.timestamp <= todayMidnight + 24 * 60 * 60 * 1000)
    );
  }

  if (range === "month") {
    const isCurrentCalendarMonth = parts.year === nowYear && parts.month === nowMonth;
    const rolling30Days = todayMidnight - 29 * 24 * 60 * 60 * 1000;
    const isWithin30Days =
      parts.timestamp >= rolling30Days && parts.timestamp <= todayMidnight + 24 * 60 * 60 * 1000;

    return isCurrentCalendarMonth || isWithin30Days;
  }

  return true;
}

/**
 * Checks whether an applicant qualifies for the "Perfect for the Job" time range.
 * Considers when the applicant was screened, when their record was updated to fit / referred,
 * when they applied, or when the applicant record was created.
 * Also ensures archived and active-blocked candidates are excluded from active counts.
 */
function isApplicantInPerfectRange(
  a: Applicant,
  range: "today" | "week" | "month" | "all",
  now = new Date(),
): boolean {
  if (range === "all") return true;
  if (a.isArchived || a.isActiveBlocked) return false;

  const candidateDates = [a.screenedAt, a.updatedAt, a.appliedAt, a.createdAt].filter(
    Boolean,
  ) as string[];
  if (candidateDates.length === 0) return false;
  return candidateDates.some((d) => checkDateInRange(d, range, now));
}

function transformApiInterview(i: ApiInterview): Interview {
  return {
    id: i.interview_code || `INT-${i.interview_id}`,
    dbId: i.interview_id,
    applicant: i.applicant?.name ?? `Applicant #${i.applicant_id}`,
    ...(() => {
      const appCode =
        i.applicant?.applicant_code ?? (i.applicant_id ? `APP-${i.applicant_id}` : null);
      const appDbId = i.applicant_id ?? i.applicant?.applicant_id;
      return {
        ...(appCode != null ? { applicantId: appCode } : {}),
        ...(appDbId != null ? { applicantDbId: appDbId } : {}),
      };
    })(),
    position: i.applicant?.position || "Front Desk Receptionist",
    date: i.scheduled_date,
    time: formatApiTime(i.scheduled_time),
    endTime: i.scheduled_end_time ? formatApiTime(i.scheduled_end_time) : null,
    interviewer: i.interviewer_name || "HR Officer",
    mode: i.mode,
    status: i.status,
    round: i.round ?? "Initial",
    // Request facility feature — reserved facility + approval status
    facilityName: i.facility?.name ?? null,
    facilityStatus: (i.facility_status ?? "Not Required") as FacilityStatus,
    // Zoom virtual-interview links (emailed to applicant for Virtual mode)
    zoomMeetingId: (i as unknown as Record<string, string | null>)["zoom_meeting_id"] ?? null,
    zoomJoinUrl: (i as unknown as Record<string, string | null>)["zoom_join_url"] ?? null,
    zoomContinueUrl: (i as unknown as Record<string, string | null>)["zoom_continue_url"] ?? null,
    zoomPassword: (i as unknown as Record<string, string | null>)["zoom_password"] ?? null,
    interview_notes: (i as unknown as Record<string, string | null>)["interview_notes"] ?? null,
  };
}

function matchesInterviewApplicant(
  interview: { applicant?: string; applicantId?: string; applicantDbId?: number },
  applicant: { id?: string; dbId?: number; name?: string },
): boolean {
  if (interview.applicantDbId !== undefined && applicant.dbId !== undefined) {
    return interview.applicantDbId === applicant.dbId;
  }
  if (interview.applicantId && applicant.id) {
    return interview.applicantId === applicant.id;
  }
  return !!interview.applicant && interview.applicant === applicant.name;
}

/** Maps an API assessment test into the local row shape. */
function transformApiAssessmentTest(a: ApiAssessmentTest): AssessmentTestRow {
  const questions = Array.isArray(a.questions_json)
    ? a.questions_json.map((q: any, idx: number) =>
        typeof q === "string"
          ? { question: q, points: 20 }
          : {
              question: q.question ?? `Question ${idx + 1}`,
              points: q.points ?? 20,
              ...(typeof q.title === "string" ? { title: q.title } : {}),
              ...(q.scenario !== undefined ? { scenario: q.scenario } : {}),
              ...(Array.isArray(q.options) ? { options: q.options } : {}),
              ...(typeof q.correct_index === "number" ? { correct_index: q.correct_index } : {}),
            },
      )
    : [];
  return {
    id: a.assessment_test_id ? `AST-${a.assessment_test_id}` : `AST-${Date.now()}`,
    dbId: a.assessment_test_id,
    applicantId: a.applicant?.applicant_code ?? `APP-${a.applicant_id}`,
    name: a.applicant?.name ?? `Applicant #${a.applicant_id}`,
    position: a.applicant?.position ?? "—",
    title: a.test_title,
    questions,
    scores: a.scores_json ?? {},
    total: Math.round(a.total_score ?? 0),
    passing: Math.round(a.passing_score ?? 75),
    result: a.result,
    date: a.test_date,
    remarks: a.remarks ?? "",
  };
}

/** Maps an API practical test into the local row shape. */
function transformApiPracticalTest(a: ApiPracticalTest): PracticalTestRow {
  const criteria = Array.isArray(a.criteria_json)
    ? a.criteria_json.map((c: any) =>
        typeof c === "string"
          ? { criterion: c, maxPoints: 25, comment: null }
          : {
              criterion: c.criterion ?? "Criterion",
              maxPoints: c.max_points ?? 25,
              comment: c.comment ?? null,
            },
      )
    : [];
  return {
    id: a.practical_test_id ? `PRT-${a.practical_test_id}` : `PRT-${Date.now()}`,
    dbId: a.practical_test_id,
    applicantId: a.applicant?.applicant_code ?? `APP-${a.applicant_id}`,
    name: a.applicant?.name ?? `Applicant #${a.applicant_id}`,
    position: a.applicant?.position ?? "—",
    taskTitle: a.task_title,
    criteria,
    scores: a.scores_json ?? {},
    total: Math.round(a.total_score ?? 0),
    result: a.result,
    date: a.test_date,
    remarks: a.remarks ?? "",
    assessor: a.assessor_name ?? null,
  };
}

/** Saved final evaluations persist the score as a wrapper object
 *  (`{ weights, breakdown: [...] }`), while the live preview endpoint returns
 *  the breakdown array directly. Normalize both shapes to the array the UI
 *  renders so neither path calls array methods on an object. */
function normalizeScoreBreakdown(value: unknown): FinalScoreBreakdownItem[] | null {
  if (Array.isArray(value)) return value as FinalScoreBreakdownItem[];
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { breakdown?: unknown }).breakdown)
  ) {
    return (value as { breakdown: FinalScoreBreakdownItem[] }).breakdown;
  }
  return null;
}

/** Maps an API final evaluation into the local row shape. */
function transformApiFinalEvaluation(f: ApiFinalEvaluation): FinalEvaluationRow {
  return {
    id: f.final_evaluation_id ? `FIN-${f.final_evaluation_id}` : `FIN-${Date.now()}`,
    dbId: f.final_evaluation_id,
    applicantId: f.applicant?.applicant_code ?? `APP-${f.applicant_id}`,
    name: f.applicant?.name ?? `Applicant #${f.applicant_id}`,
    position: f.applicant?.position ?? "—",
    screeningScore: f.screening_score,
    screeningStatus: f.screening_status,
    interviewScore: f.interview_score,
    interviewResult: f.interview_result,
    finalInterviewRequired: f.final_interview_required ?? false,
    finalInterviewScore: f.final_interview_score ?? null,
    finalInterviewResult: f.final_interview_result ?? null,
    assessmentTestScore: f.assessment_test_score,
    assessmentTestResult: f.assessment_test_result,
    practicalRequired: f.practical_required,
    practicalTestScore: f.practical_test_score,
    practicalTestResult: f.practical_test_result,
    overallScore: f.overall_score ?? null,
    overallScoreRounded:
      f.overall_score_rounded ??
      (f.overall_score != null ? Math.round(f.overall_score * 10) / 10 : null),
    scoreBreakdown: normalizeScoreBreakdown(f.score_breakdown),
    recommendation: f.recommendation,
    recommendedJobPostId: f.recommended_job_post_id ?? null,
    recommendedPositionTitle: f.recommended_position_title ?? null,
    overallRemarks: f.overall_remarks ?? "",
    date: f.evaluation_date,
    evaluatedBy: f.evaluated_by_name ?? null,
    evaluatedById: f.evaluated_by_user_id ?? null,
  };
}

/** Fetches every page of a paginated list endpoint (`{ data, meta }` shape) so
 *  older records are never cut off by the page size. The interview index orders
 *  newest-first, so past-date bookings used to fall off page 1 and their
 *  Reschedule buttons disappeared from the View profile and the pipeline
 *  Actions menu — this walks all pages instead. */
async function fetchAllPages<T>(
  list: (params?: Record<string, any>) => Promise<{ data: T[]; meta: any }>,
  params?: Record<string, any>,
  perPage = 500,
): Promise<T[]> {
  const all: T[] = [];
  let page = 1;
  for (;;) {
    const res = await list({ ...params, per_page: perPage, page });
    const items = res?.data ?? [];
    all.push(...items);
    const lastPage = (res?.meta as { last_page?: number } | undefined)?.last_page ?? 1;
    if (page >= lastPage || items.length === 0) break;
    page += 1;
    if (page > 50) break; // safety cap: 50 x 500 records
  }
  return all;
}

/** Badge tone per audit action type in the History & Audit log. */
const auditBadgeClass = (action: string) => {
  if (/Accepted|Completed/.test(action)) return "border-success/40 bg-success/10 text-success";
  if (/Rejected|Cancelled|No-Show/.test(action))
    return "border-destructive/40 bg-destructive/10 text-destructive";
  if (/Booked|Scheduled|Started/.test(action))
    return "border-primary/40 bg-primary/10 text-primary";
  if (/Transferred|Status Change/.test(action))
    return "border-warning/40 bg-warning/10 text-warning";
  return "border-border bg-secondary text-secondary-foreground";
};

const statusChartColor: Record<ApplicantStatus, string> = {
  fit: "var(--color-success)",
  "other-role": "var(--color-warning)",
  credential: "var(--color-caution)",
  "not-fit": "var(--color-destructive)",
};

const tooltipStyle = {
  background: "var(--color-card)",
  border: "1px solid var(--color-border)",
  borderRadius: "var(--radius)",
  fontSize: 12,
};

/** Reference-style soft status pills for the stage boards. */
function stagePillMeta(stage: string): { label: string; className: string } {
  if (stage === "Rejected")
    return { label: "Rejected", className: "bg-destructive/10 text-destructive" };
  if (stage === "Hired") return { label: "Hired", className: "bg-success/15 text-success" };
  if (stage === "Offer") return { label: "Offer Sent", className: "bg-gold-soft text-gold" };
  if (stage === "Accepted" || stage === "Screened")
    return {
      label: stage === "Screened" ? "Under Review" : "Shortlisted",
      className: "bg-gold-soft text-gold",
    };
  if (stage === "Interview Scheduled")
    return { label: "Interview", className: "bg-primary/10 text-primary" };
  if (stage === "Assessment Test" || stage === "Practical Test" || stage === "Assessed")
    return { label: "Assessment", className: "bg-primary/10 text-primary" };
  if (stage === "Final Evaluation")
    return { label: "Final Evaluation", className: "bg-primary/10 text-primary" };
  return { label: stage, className: "bg-muted text-muted-foreground" };
}

/** Four-step rail shown in the right-side applicant profile panel. */
const APPLICANT_PROFILE_STEPS: { label: string; icon: typeof Users }[] = [
  { label: "Screening", icon: ScanLine },
  { label: "Interview", icon: Users },
  { label: "Assessment", icon: ClipboardCheck },
  { label: "Final Evaluation", icon: Award },
];

const APPLICANT_PROFILE_STEPS_WITH_FINAL: { label: string; icon: typeof Users }[] = [
  { label: "Screening", icon: ScanLine },
  { label: "Interview", icon: Users },
  { label: "Assessment", icon: ClipboardCheck },
  { label: "Final Interview", icon: Users },
  { label: "Final Evaluation", icon: Award },
];

/** Shared pipeline rail: Screening → Interview → Assessment → [Final Interview] →
 *  Final Evaluation. Completed stages show a green check, the current stage is
 *  maroon, future stages stay outlined. Every stage is clickable. */
function ProfileStageRail({
  stageIndex,
  activeStage,
  onSelect,
  className,
  showFinalInterview = false,
}: {
  stageIndex: number;
  activeStage: number | null;
  onSelect: (index: number) => void;
  className?: string;
  showFinalInterview?: boolean;
}) {
  const steps = showFinalInterview ? APPLICANT_PROFILE_STEPS_WITH_FINAL : APPLICANT_PROFILE_STEPS;
  return (
    <div className={cn("flex w-full items-start", className)}>
      {steps.map((step, index) => {
        const Icon = step.icon;
        const done = index < stageIndex;
        const current = index === stageIndex;
        const selected = index === activeStage;
        return (
          <div key={step.label} className="relative flex min-w-0 flex-1 flex-col items-center">
            {index < steps.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  "absolute left-1/2 top-4 h-[2px] w-full",
                  index < stageIndex ? "bg-emerald-500" : "bg-border",
                )}
              />
            )}
            <button
              type="button"
              onClick={() => onSelect(index)}
              aria-pressed={selected}
              aria-current={current ? "step" : undefined}
              title={step.label}
              className="group relative z-10 flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-lg px-1 pb-1 pt-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all",
                  done
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : current
                      ? "border-primary bg-primary-strong text-primary-foreground ring-4 ring-primary/15"
                      : "border-border bg-card text-muted-foreground group-hover:border-primary/50 group-hover:text-primary",
                  selected && "outline outline-2 outline-offset-2 outline-primary/40",
                )}
              >
                {done ? (
                  <Check className="h-4 w-4" strokeWidth={3} />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </span>
              <span
                className={cn(
                  "block max-w-full text-center text-[10px] font-semibold leading-tight",
                  current
                    ? "border-b-2 border-primary pb-0.5 text-primary"
                    : selected
                      ? "text-foreground"
                      : "text-muted-foreground",
                )}
              >
                {step.label}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function applicantProfileStageIndex(a: Applicant, showFinalInterview?: boolean): number {
  switch (a.stage) {
    case "Screened":
      return 0;
    case "Accepted":
    case "Interview Scheduled":
      return 1;
    case "Assessment Test":
    case "Practical Test":
    case "Assessed":
      return 2;
    case "Final Interview":
      return showFinalInterview ? 3 : 2;
    case "Final Evaluation":
    case "Offer":
    case "Hired":
      return showFinalInterview ? 4 : 3;
    case "Rejected":
      return 0;
    default:
      return 0;
  }
}

/** Stage index for the profile rail. A booked Final interview moves the rail
 *  to that step even when the stored stage has not caught up yet, so the
 *  applicant's process always shows the round that exists. */
function profileStageIndexWithBooking(
  a: Applicant,
  showFinalInterview: boolean | undefined,
  hasFinalInterview: boolean,
): number {
  const index = applicantProfileStageIndex(a, showFinalInterview);
  if (showFinalInterview && hasFinalInterview && index < 3) return 3;
  return index;
}

/** Mirrors the backend Final-interview gates: what still blocks the booking,
 *  or null when it can be created. Prevents a save the API would reject. */
function finalBookingBlocker(p: {
  requiresTest: boolean;
  requiresPractical: boolean;
  stage?: string | undefined;
  initialResult?: string | null | undefined;
  testResult?: string | null | undefined;
  practicalResult?: string | null | undefined;
}): string | null {
  if (
    p.stage !== undefined &&
    !["Assessed", "Assessment Test", "Practical Test", "Final Interview"].includes(p.stage)
  )
    return "Complete the initial interview stage before booking the Final Interview.";
  if (p.initialResult !== "Passed")
    return "Pass the initial interview before booking the Final Interview.";
  if (p.requiresTest && p.testResult !== "Passed")
    return "Pass the assessment test before booking the Final Interview.";
  if (p.requiresPractical && p.practicalResult !== "Passed")
    return "Pass the practical test before booking the Final Interview.";
  return null;
}

function applicantNextStep(a: Applicant, hasInterview: boolean): string {
  switch (a.stage) {
    case "Screened":
      return "Review the screening result and decide whether to move this applicant to interview.";
    case "Accepted":
      return hasInterview
        ? "Confirm the interview schedule and send the candidate the invite."
        : "Schedule the interview to keep the application moving.";
    case "Interview Scheduled":
      return "Prepare the interview panel and confirm the candidate's attendance.";
    case "Assessment Test":
      return a.requiresPractical
        ? "Record the assessment test, then move on to the practical assessment."
        : "Record the assessment test result to complete this stage.";
    case "Practical Test":
      return "Record the practical assessment result to unlock the final evaluation.";
    case "Assessed":
      return "Confirm every assessment result, then complete the final evaluation.";
    case "Final Evaluation":
      return "Review the final evaluation and confirm the hiring decision.";
    case "Offer":
      return "Track the applicant's response to the offer and record it once received.";
    case "Hired":
      return "Coordinate the onboarding start date with New Hire Onboarding.";
    case "Rejected":
      return "No further action — the applicant was rejected at this stage.";
    default:
      return "Review this applicant's record and continue the hiring process.";
  }
}

/* -------------------------------------------------------------------------- */
/* Recruitment pipeline tracker — the always-visible stage rail above the tabs */
/* -------------------------------------------------------------------------- */

type PipelineStageKey = "application" | "screening" | "interview" | "assessment" | "final";

const PIPELINE_STAGE_STEPS: {
  key: PipelineStageKey;
  tab: string;
  label: string;
  hint: string;
  icon: typeof Users;
}[] = [
  {
    key: "application",
    tab: "ranking",
    label: "Application",
    hint: "New applications",
    icon: FileText,
  },
  {
    key: "screening",
    tab: "screening",
    label: "Screening",
    hint: "Resume match",
    icon: ScanLine,
  },
  {
    key: "interview",
    tab: "scheduling",
    label: "Interview",
    hint: "Scheduled & assessed",
    icon: CalendarClock,
  },
  {
    key: "assessment",
    tab: "assessment",
    label: "Assessment",
    hint: "Test & practical",
    icon: ClipboardCheck,
  },
  {
    key: "final",
    tab: "final",
    label: "Final Stage",
    hint: "Interview & decision",
    icon: Award,
  },
];

function RecruitmentPipelineTracker({
  counts,
  active,
  onSelect,
}: {
  counts: Record<PipelineStageKey, number>;
  active: PipelineStageKey;
  onSelect: (tab: string) => void;
}) {
  const activeIndex = PIPELINE_STAGE_STEPS.findIndex((step) => step.key === active);
  return (
    <Card className="mt-3 border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BarChart3 className="h-4 w-4" />
            </span>
            <h2 className="font-display text-base font-bold leading-tight">
              Recruitment Pipeline Tracker
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSelect("history")}
            className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            View history <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="relative mt-4 px-0 sm:px-2">
          <div
            aria-hidden
            className="absolute left-[10%] right-[10%] top-[21px] hidden h-[2px] grid-cols-4 sm:grid"
          >
            {PIPELINE_STAGE_STEPS.slice(0, -1).map((step, index) => (
              <span
                key={step.key}
                className={cn("h-full", index < activeIndex ? "bg-primary/70" : "bg-border")}
              />
            ))}
          </div>
          <ol className="relative grid grid-cols-1 gap-2 sm:grid-cols-5 sm:gap-0">
            {PIPELINE_STAGE_STEPS.map((step, index) => {
              const Icon = step.icon;
              const isActive = step.key === active;
              const reached = index <= activeIndex;
              return (
                <li key={step.key} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelect(step.tab)}
                    aria-current={isActive ? "step" : undefined}
                    className={cn(
                      "group flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors sm:flex-col sm:gap-2 sm:px-1 sm:text-center",
                    )}
                  >
                    <span
                      className={cn(
                        "relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-all",
                        reached
                          ? "border-primary bg-primary-strong text-primary-foreground"
                          : "border-border bg-card text-muted-foreground group-hover:border-primary/60 group-hover:text-primary",
                        isActive && "shadow-md ring-4 ring-primary/15",
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          "block truncate text-xs font-semibold",
                          isActive
                            ? "text-foreground"
                            : reached
                              ? "text-foreground"
                              : "text-muted-foreground",
                        )}
                      >
                        {step.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] tabular-nums text-muted-foreground">
                        ({counts[step.key].toLocaleString()})
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}

/** Keyword library suggested per job position for the screening setup checklist. */
export const keywordLibrary: Record<string, string[]> = {
  "Front Desk Receptionist": [
    "Guest Relations",
    "Opera PMS",
    "Check-in / Check-out",
    "TESDA Front Office NC II",
    "Cash Handling",
    "Reservations",
  ],
  "Guest Relations Officer": [
    "Guest Relations",
    "Complaint Handling",
    "VIP Handling",
    "BS Tourism",
    "Multilingual",
  ],
  "Restaurant Server": [
    "Table Service",
    "POS Systems",
    "Banquet Service",
    "Food Safety",
    "Upselling",
  ],
  Bartender: ["Mixology", "TESDA Bartending NC II", "Inventory", "Cocktail Craft", "Bar Hygiene"],
  "Line Cook": [
    "Hot Kitchen",
    "TESDA Cookery NC II",
    "Food Handler",
    "HACCP",
    "Mise en Place",
    "Plating",
  ],
  "Pastry Chef": ["Pastry", "Baking", "Dessert Plating", "Culinary Arts Diploma", "HACCP"],
  "Housekeeping Attendant": [
    "Room Turnover",
    "Linen Handling",
    "Chemical Safety",
    "Public Area Cleaning",
    "TESDA Housekeeping NC II",
  ],
  "HR Assistant": [
    "Recruitment",
    "201 Files",
    "Payroll Support",
    "BS Psychology",
    "DOLE Compliance",
  ],
};

const suggestedSlots = [
  { date: "2026-08-03", times: ["09:00 AM", "10:30 AM", "02:00 PM"] },
  { date: "2026-08-04", times: ["09:00 AM", "01:30 PM"] },
  { date: "2026-08-05", times: ["10:00 AM", "03:00 PM", "04:30 PM"] },
  { date: "2026-08-06", times: ["09:30 AM", "02:30 PM"] },
];

/** Day-of-week names aligned with Date.prototype.getDay() (0 = Sunday). */
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** All schedulable interview days (SUN, MON, TUE, WED, THU, FRI, SAT are always selected). */
const DEFAULT_SCHEDULABLE_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

type AssessmentResult = {
  applicantId: string;
  applicantDbId?: number;
  dbId?: number;
  name: string;
  position: string;
  scores: Record<string, number>;
  /** Per-criterion comment recorded by the assessor. */
  comments: Record<string, string>;
  total: number;
  /** Assessor's explicit verdict — Passed or Failed. */
  result: PassFail;
  /** The "Overall Evaluation" text (formerly interviewer remarks). */
  remarks: string;
  date: string;
  outcome: "Recommended" | "Hold" | "Not Recommended";
  round?: "Initial" | "Final";
};

const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");

/** Normalizes extracted contact numbers to plain local form:
 *  strips "-" and spaces, converts a leading +63 to 0
 *  ("+63 917-403-8821" -> "09174038821"). Returns null when unusable. */
function normalizePHPhone(raw?: string | null): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) {
    digits = "0" + digits.slice(2);
  }
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

const reportOptions = [
  {
    id: "all",
    title: "All Applicants",
    description: "Complete list of every applicant on record with status and stage.",
  },
  {
    id: "status",
    title: "By Status",
    description: "Breakdown of applicants grouped by screening status.",
  },
  {
    id: "position",
    title: "By Position",
    description: "Applicant counts and pass rates segmented per job position.",
  },
  {
    id: "screening",
    title: "Screening Results",
    description: "Detailed NER screening scores, keywords and flags for each resume.",
  },
  {
    id: "interview",
    title: "Interview Summary",
    description: "Scheduled, completed and upcoming interviews with outcomes.",
  },
];

const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const timeOf = (d: Date) =>
  d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

const CURRENT_ACTOR = {
  name: "Juan Dela Cruz",
  position: "HR Officer",
  department: "Administration / HR",
};

const monthNames = [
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

const yearOptions = Array.from({ length: 11 }, (_, i) => 2021 + i);

/** Default interview slot configuration — 14 interviewers / rooms, 48 half-hour slots across the full day, on-site. */
const DEFAULT_SLOT_SETTINGS = {
  capacityPerSlot: 14,
  interviewersAvailable: 14,
  roomsAvailable: 14,
  slotCount: 48,
  startTime: "00:00",
  intervalMinutes: 30,
  allowWalkIn: true,
  defaultMode: "On-site" as "On-site" | "Virtual",
  breakEnabled: true,
  breakStart: "12:00",
  breakEnd: "13:00",
};

/** Booking form opens on a working hour; the slot list still covers the full day. */
const DEFAULT_BOOKING_START = "08:00";

/** Parses "HH:MM" into minutes-from-midnight. */
const parseTimeToMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Start-window state of one interview booking against the wall clock. */
export type InterviewWindowState = "future-day" | "upcoming" | "live" | "ended" | "past-day";

/** Parses an interview time label ("10:30 AM", "10:30", "10:30:00") into
 *  minutes-from-midnight. Null when the label is unparseable. */
const parseInterviewTimeToMinutes = (t: string): number | null => {
  const m = String(t ?? "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const mins = Number(m[2]);
  const mer = m[4]?.replace(/\./g, "").toUpperCase();
  if (mer) {
    if (mer === "PM" && h < 12) h += 12;
    if (mer === "AM" && h === 12) h = 0;
  }
  if (h > 23 || mins > 59) return null;
  return h * 60 + mins;
};

/** Which part of its slot an interview is in right now.
 *  The meeting is startable only while "live": today and now inside
 *  [start, start + durationMinutes) — e.g. 10:30 + 30 min stays open
 *  10:30–11:00. Unparseable times on today's date fall back to "live"
 *  (the previous date-only behaviour) so nothing gets stuck. */
const getInterviewWindow = (
  dateISO: string,
  timeLabel: string,
  durationMinutes: number,
  now: Date,
): InterviewWindowState => {
  const todayISO = isoOf(now);
  if (dateISO > todayISO) return "future-day";
  if (dateISO < todayISO) return "past-day";
  const start = parseInterviewTimeToMinutes(timeLabel);
  if (start === null) return "live";
  const duration = Math.max(1, Math.floor(durationMinutes) || 30);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  if (nowMins < start) return "upcoming";
  return nowMins < start + duration ? "live" : "ended";
};

/** Interview length in minutes — an explicit end time wins, otherwise the
 *  configured slot interval applies. */
const interviewDurationMinutes = (
  timeLabel: string,
  endLabel: string | null | undefined,
  fallbackMinutes: number,
): number => {
  if (endLabel) {
    const start = parseInterviewTimeToMinutes(timeLabel);
    const end = parseInterviewTimeToMinutes(endLabel);
    // An end before the start means the interview runs past midnight.
    if (start !== null && end !== null && end !== start) {
      return (end - start + 24 * 60) % (24 * 60);
    }
  }
  return fallbackMinutes;
};

/** Formats minutes-from-midnight into a 12-hour "hh:mm AM/PM" label. */
const formatMinutesAsTime = (mins: number) => {
  const total = ((mins % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
};

/** "HH:MM" (24-hour) — the value an <input type="time"> expects for these minutes. */
const minutesToInputTime = (mins: number) =>
  `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/** Builds the day's time slots from a start time, interval and slot count. */
const buildTimeSlots = (startTime: string, intervalMinutes: number, count: number) => {
  const [h, m] = startTime.split(":").map(Number);
  const base = (h ?? 8) * 60 + (m ?? 0);
  return Array.from({ length: Math.max(1, count) }, (_, i) => {
    const total = (base + i * Math.max(5, intervalMinutes)) % (24 * 60);
    const hour24 = Math.floor(total / 60);
    const minute = total % 60;
    const suffix = hour24 >= 12 ? "PM" : "AM";
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return `${String(hour12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${suffix}`;
  });
};

/** Builds the full daily schedule (start/end minutes + labels), flagging any slot that overlaps the break window. */
const buildSlotSchedule = (
  startTime: string,
  intervalMinutes: number,
  count: number,
  breakEnabled: boolean,
  breakStart: string,
  breakEnd: string,
) => {
  const [h, m] = startTime.split(":").map(Number);
  const base = (h ?? 8) * 60 + (m ?? 0);
  const step = Math.max(5, intervalMinutes);
  const breakStartMin = parseTimeToMinutes(breakStart);
  const breakEndMin = parseTimeToMinutes(breakEnd);
  return Array.from({ length: Math.max(1, count) }, (_, i) => {
    const startMin = base + i * step;
    const endMin = startMin + step;
    const isBreak = breakEnabled && startMin < breakEndMin && endMin > breakStartMin;
    return {
      startMin,
      endMin,
      label: formatMinutesAsTime(startMin),
      endLabel: formatMinutesAsTime(endMin),
      isBreak,
    };
  });
};

/** Minimal structural shape shared by ApiScreening and ScreeningDetail. */
type ScreeningAnalysisDetail = {
  missing_information?: string[];
  validation?: {
    job_role_analysis?: { recognized?: string[]; unrecognized?: string[] };
    credential_issues?: { type: string; detail: string; note?: string }[];
    credential_verification?: {
      flags?: { check: string; severity: "WARNING" | "INFO"; detail: string; evidence?: any }[];
      warning_count?: number;
      info_count?: number;
      risk_level?: "LOW" | "MEDIUM" | "HIGH";
      score_penalty?: number;
      escalate_invalid?: boolean;
      summary?: string;
    };
  };
} | null;

function ScreeningAnalysisRow({
  label,
  children,
  labelClassName,
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  labelClassName?: string | undefined;
}) {
  return (
    <div className="flex items-start justify-between gap-3 p-3">
      <p className={cn("w-36 shrink-0 text-xs font-medium text-muted-foreground", labelClassName)}>
        {label}
      </p>
      <div className="flex-1 text-sm">{children}</div>
    </div>
  );
}

/**
 * SOP-2 screening analysis surfaces (missing essential information, job-role
 * recognition, credential analysis) — intentionally hidden. The detailed
 * breakdown bars and "Why this result" reasons in the Screening Details
 * accordion remain the single explanation surface.
 */
export function ScreeningAnalysisSections({
  detail,
  className,
}: {
  detail: ScreeningAnalysisDetail | null | undefined;
  className?: string;
}) {
  void detail;
  void className;
  return null;
}

/* ------------------------------------------------------------------ */
/* Resume Screening redesign — shared presentational building blocks   */
/* used by View profile → Resume & Documents and the Review dialog.    */
/* Layout follows the approved mockups; colors/fonts use the design    */
/* system tokens only (success / destructive / primary / gold-soft).   */
/* ------------------------------------------------------------------ */

export type ScreeningRequirementState = "found" | "meets" | "missing";

export type ScreeningRequirementRow = {
  label: string;
  state: ScreeningRequirementState;
  group: "skills" | "experience" | "education" | "certifications";
  hint?: string;
};

function screeningDonutTone(score: number): string {
  if (score >= 75) return "text-success";
  if (score >= 55) return "text-caution";
  return "text-destructive";
}

/** Circular match-score ring from the mockups (donut + % + "Match"). */
export function ScreeningScoreDonut({ score, size = 132 }: { score: number; size?: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(score))) / 100;
  const r = 54;
  const c = 2 * Math.PI * r;
  return (
    <div
      className={cn("relative shrink-0", screeningDonutTone(score))}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${Math.round(score)} percent match`}
    >
      <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="66" cy="66" r={r} fill="none" stroke="var(--color-muted)" strokeWidth="12" />
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-2xl font-bold leading-none text-foreground">
          {Math.round(score)}%
        </span>
        <span className="mt-1 text-[11px] font-semibold text-muted-foreground">Match</span>
      </div>
    </div>
  );
}

function screeningVerdictCopy(
  status: ApplicantStatus,
  score: number,
): { title: string; subtitle: string } {
  if (status === "fit" && score >= 95)
    return {
      title: "Perfect for the job!",
      subtitle: "All key requirements matched.",
    };
  if (status === "fit")
    return {
      title: "Strong match with the requirements",
      subtitle: "",
    };
  if (status === "other-role")
    return {
      title: "Better fit for another role",
      subtitle: "Profile aligns more strongly elsewhere.",
    };
  if (status === "credential")
    return {
      title: "Needs credential review",
      subtitle: "A required credential could not be verified automatically.",
    };
  return {
    title: "Below the role requirements",
    subtitle: "Key requirements are missing.",
  };
}

function screeningVerdictTone(
  status: ApplicantStatus,
  score: number,
): {
  bar: string;
  iconWrap: string;
  title: string;
} {
  if (status === "fit" || (status !== "not-fit" && score >= 75))
    return {
      bar: "border-success/20 bg-success/5",
      iconWrap: "bg-success text-success-foreground",
      title: "text-success",
    };
  if (status === "other-role")
    return {
      bar: "border-warning/30 bg-warning/10",
      iconWrap: "bg-warning text-warning-foreground",
      title: "text-warning-foreground",
    };
  if (status === "credential")
    return {
      bar: "border-caution/25 bg-caution/5",
      iconWrap: "bg-caution text-caution-foreground",
      title: "text-caution",
    };
  return {
    bar: "border-destructive/20 bg-destructive/5",
    iconWrap: "bg-destructive text-destructive-foreground",
    title: "text-destructive",
  };
}

type ScreeningTone = "success" | "destructive" | "primary" | "gold";

const screeningToneClass: Record<ScreeningTone, { card: string; value: string; label: string }> = {
  success: {
    card: "border-success/20 bg-success/5",
    value: "text-success",
    label: "text-success/80",
  },
  destructive: {
    card: "border-destructive/20 bg-destructive/5",
    value: "text-destructive",
    label: "text-destructive/80",
  },
  primary: {
    card: "border-primary/20 bg-primary/5",
    value: "text-primary",
    label: "text-primary/80",
  },
  gold: {
    card: "border-gold/30 bg-gold-soft dark:bg-gold/15",
    value: "text-gold-foreground dark:text-gold",
    label: "text-gold-foreground/70 dark:text-gold/70",
  },
};

/** Single stat tile (value + label) — composes the profile grid and modal strip. */
function ScreeningStatTile({
  icon,
  value,
  valueTitle,
  label,
  tone,
  small,
  className,
}: {
  icon?: React.ReactNode;
  value: React.ReactNode;
  valueTitle?: string;
  label: string;
  tone: ScreeningTone;
  small?: boolean;
  className?: string;
}) {
  const t = screeningToneClass[tone];
  return (
    <div className={cn("h-full rounded-lg border p-3", t.card, className)}>
      <div
        className={cn(
          "flex items-start gap-1.5 font-bold",
          small ? "text-xs leading-snug" : "text-lg leading-none items-center",
          t.value,
        )}
      >
        {icon && <span className="shrink-0">{icon}</span>}
        <span className={small ? "line-clamp-2 break-words" : "truncate"} title={valueTitle}>
          {value}
        </span>
      </div>
      <p className={cn("mt-1.5 text-[11px] font-medium leading-tight", t.label)}>{label}</p>
    </div>
  );
}

/** Compact verdict card for the single-row modal strip (latest mockup). */
function ScreeningVerdictMini({
  status,
  score,
  className,
}: {
  status: ApplicantStatus;
  score: number;
  className?: string;
}) {
  const copy = screeningVerdictCopy(status, score);
  const tone = screeningVerdictTone(status, score);
  return (
    <div className={cn("h-full rounded-lg border p-3", tone.bar, className)}>
      <p className={cn("flex items-center gap-1.5 text-sm font-bold leading-tight", tone.title)}>
        <span
          className={cn(
            "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
            tone.iconWrap,
          )}
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
        <span>{copy.title}</span>
      </p>
      <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{copy.subtitle}</p>
    </div>
  );
}

/**
 * Renders the NLP experience estimate the way HR reads it: whole years plus the
 * remaining months ("10 years 4 months") instead of a rounded decimal such as
 * "10.3 years". The total already counts every employment period inclusively
 * (see entity_extraction._estimate_experience).
 */
export function formatExperienceYears(years: number | null | undefined): string {
  if (years === null || years === undefined || Number.isNaN(years)) return "—";
  const totalMonths = Math.round(years * 12);
  if (totalMonths <= 0) return "—";
  const yrs = Math.floor(totalMonths / 12);
  const mos = totalMonths % 12;
  const yLabel = `${yrs} year${yrs === 1 ? "" : "s"}`;
  const mLabel = `${mos} month${mos === 1 ? "" : "s"}`;
  if (yrs === 0) return mLabel;
  return mos === 0 ? yLabel : `${yLabel} ${mLabel}`;
}

/** Four stat tiles under the banner: matched / missing / experience / education. */
export function ScreeningStatTiles({
  matchedCount,
  missingCount,
  yearsExperience,
  educationLabel,
  matchedLabel = "Matched Requirements",
  missingLabel = "Missing Requirements",
  showIcons = true,
}: {
  matchedCount: number;
  missingCount: number;
  yearsExperience: number | null;
  educationLabel: string;
  matchedLabel?: string;
  missingLabel?: string;
  showIcons?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <ScreeningStatTile
        icon={showIcons ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : undefined}
        value={matchedCount}
        label={matchedLabel}
        tone="success"
      />
      <ScreeningStatTile
        icon={showIcons ? <XCircle className="h-4 w-4 shrink-0" /> : undefined}
        value={missingCount}
        label={missingLabel}
        tone="destructive"
      />
      <ScreeningStatTile
        icon={showIcons ? <CalendarDays className="h-4 w-4 shrink-0" /> : undefined}
        value={yearsExperience !== null ? formatExperienceYears(yearsExperience) : "—"}
        label="Experience"
        tone="primary"
      />
      <ScreeningStatTile
        icon={showIcons ? <GraduationCap className="h-4 w-4 shrink-0" /> : undefined}
        value={educationLabel}
        valueTitle={educationLabel}
        label="Education"
        tone="gold"
        small
      />
    </div>
  );
}

/** Full-profile screening summary: score ring, verdict and the four facts HR
 *  scans first, in one calm card instead of a stack of tiles. */
export function ScreeningResultHero({
  status,
  score,
  matchedCount,
  missingCount,
  yearsExperience,
  educationLabel,
}: {
  status: ApplicantStatus;
  score: number;
  matchedCount: number;
  missingCount: number;
  yearsExperience: number | null;
  educationLabel: string;
}) {
  const copy = screeningVerdictCopy(status, score);
  const tone = screeningVerdictTone(status, score);
  const facts = [
    {
      icon: CheckCircle2,
      label: "Matched",
      value: String(matchedCount),
      className: "text-success",
    },
    {
      icon: XCircle,
      label: "Missing",
      value: String(missingCount),
      className: "text-destructive",
    },
    {
      icon: CalendarDays,
      label: "Experience",
      value: yearsExperience !== null ? formatExperienceYears(yearsExperience) : "—",
      className: "text-primary",
    },
    {
      icon: GraduationCap,
      label: "Education",
      value: educationLabel,
      className: "text-gold-foreground dark:text-gold",
    },
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-col items-center gap-5 p-5 sm:flex-row">
        <ScreeningScoreDonut score={score} size={112} />
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className={cn("font-display text-lg font-bold leading-tight", tone.title)}>
            {copy.title}
          </p>
          {copy.subtitle && (
            <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
              {copy.subtitle}
            </p>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-border/60 bg-border/60 sm:grid-cols-4">
        {facts.map((fact) => {
          const FactIcon = fact.icon;
          return (
            <div key={fact.label} className="flex items-center gap-2.5 bg-card px-4 py-3">
              <FactIcon className={cn("h-4 w-4 shrink-0", fact.className)} />
              <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {fact.label}
                </dt>
                <dd
                  className={cn("truncate text-sm font-semibold leading-tight", fact.className)}
                  title={fact.value}
                >
                  {fact.value}
                </dd>
              </div>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** Review / preview summary — same card as the full profile, so the screening
 *  result looks the same wherever HR opens it. */
export function ScreeningModalSummary({
  status,
  score,
  matchedCount,
  missingCount,
  yearsExperience,
  educationLabel,
}: {
  status: ApplicantStatus;
  score: number;
  matchedCount: number;
  missingCount: number;
  yearsExperience: number | null;
  educationLabel: string;
}) {
  return (
    <ScreeningResultHero
      status={status}
      score={score}
      matchedCount={matchedCount}
      missingCount={missingCount}
      yearsExperience={yearsExperience}
      educationLabel={educationLabel}
    />
  );
}

/** How supporting documents changed the ranking percentage.
 *
 *  The percentage HR ranks by is a RANKING score: the NLP service blends the
 *  resume match score with the supporting-document verification evidence
 *  (VERIFIED = 100, UNABLE_TO_VERIFY = 50, DISCREPANCY_FOUND = 0 at a 15%
 *  weighting). This strip keeps that arithmetic visible instead of hiding it
 *  behind one number: resume score → documents score → ranking score. */
export function ScreeningVerificationImpact({
  verification,
  resumeScore,
  score,
  onRecompute,
  recomputing = false,
}: {
  verification: ScreeningEvidence | null;
  resumeScore: number;
  score: number;
  onRecompute?: (() => void) | undefined;
  recomputing?: boolean | undefined;
}) {
  const status = (verification?.status ?? "NOT_PROVIDED").toUpperCase();
  const decisive = ["VERIFIED", "PARTIAL", "DISCREPANCY"].includes(status);
  const documentsScore =
    verification?.documents_score !== null && verification?.documents_score !== undefined
      ? Math.round(verification.documents_score)
      : null;
  const tone: { wrap: string; chip: string; label: string } =
    status === "VERIFIED"
      ? {
          wrap: "border-success/25 bg-success/5",
          chip: "border-success/25 bg-success/10 text-success",
          label: "Documents verified",
        }
      : status === "DISCREPANCY"
        ? {
            wrap: "border-destructive/25 bg-destructive/5",
            chip: "border-destructive/25 bg-destructive/10 text-destructive",
            label: "Discrepancy found",
          }
        : status === "PARTIAL"
          ? {
              wrap: "border-warning/30 bg-warning/5",
              chip: "border-warning/30 bg-warning/10 text-warning-foreground",
              label: "Partially verified",
            }
          : {
              wrap: "border-border bg-muted/20",
              chip: "border-border bg-secondary text-secondary-foreground",
              label: status === "PENDING" ? "Verification pending" : "No documents",
            };

  return (
    <div className={cn("rounded-xl border px-4 py-3", tone.wrap)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-primary" /> Ranking score
        </p>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            tone.chip,
          )}
        >
          {tone.label}
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">
            Resume{" "}
            <b className="font-semibold tabular-nums text-foreground">{Math.round(resumeScore)}%</b>
          </span>
          <ArrowRight className="h-3 w-3 text-muted-foreground/70" />
          <span className="text-muted-foreground">
            Documents{" "}
            <b className="font-semibold tabular-nums text-foreground">
              {documentsScore !== null ? `${documentsScore}%` : "—"}
            </b>
          </span>
          <ArrowRight className="h-3 w-3 text-muted-foreground/70" />
          <span className="text-muted-foreground">
            Final{" "}
            <b className="font-display text-sm font-bold tabular-nums text-primary">
              {Math.round(score)}%
            </b>
          </span>
          {onRecompute && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px]"
              disabled={recomputing}
              onClick={onRecompute}
            >
              {recomputing ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1 h-3 w-3" />
              )}
              Recompute
            </Button>
          )}
        </div>
      </div>

      {decisive && (verification?.flags ?? []).length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(verification?.flags ?? []).slice(0, 4).map((flag) => (
            <span
              key={flag}
              className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-card px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" /> {flag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function RequirementResultPill({ state }: { state: ScreeningRequirementState }) {
  if (state === "found")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
        <Check className="h-3 w-3" strokeWidth={3} /> Found
      </span>
    );
  if (state === "meets")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
        <Check className="h-3 w-3" strokeWidth={3} /> Meets
      </span>
    );
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
      <AlertTriangle className="h-3 w-3" /> Not Found
    </span>
  );
}

/** Tinted status square leading each requirement row. */
function RequirementStatusSquare({ state }: { state: ScreeningRequirementState }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
        state === "found" && "border-success/25 bg-success/10 text-success",
        state === "meets" && "border-success/25 bg-success/10 text-success",
        state === "missing" && "border-destructive/25 bg-destructive/10 text-destructive",
      )}
    >
      {state === "missing" ? (
        <AlertTriangle className="h-4 w-4" />
      ) : (
        <Check className="h-4 w-4" strokeWidth={3} />
      )}
    </span>
  );
}

const REQUIREMENT_GROUPS = [
  { key: "skills", title: "Required Skills" },
  { key: "experience", title: "Work Experience" },
  { key: "education", title: "Education" },
  { key: "certifications", title: "Certifications" },
] as const;

/** Requirement Match panel — grouped, structured result table with a progress header. */
export function RequirementMatchPanel({
  rows,
  experienceMinYears = null,
}: {
  rows: ScreeningRequirementRow[];
  experienceMinYears?: number | null;
}) {
  const found = rows.filter((r) => r.state !== "missing").length;
  const pct = rows.length > 0 ? Math.round((found / rows.length) * 100) : 0;
  const expSuffix =
    experienceMinYears !== null && experienceMinYears > 0
      ? ` (${experienceMinYears}+ yrs required)`
      : "";
  const groupsWithItems = REQUIREMENT_GROUPS.map((g) => ({
    ...g,
    items: rows.filter((r) => r.group === g.key),
  })).filter((g) => g.items.length > 0);
  const groupTitle = (key: string) => {
    const base = REQUIREMENT_GROUPS.find((g) => g.key === key)?.title ?? key;
    return key === "experience" ? `${base}${expSuffix}` : base;
  };
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold">
          <Target className="h-4.5 w-4.5 text-primary" /> Position Requirements
        </h3>
        <span className="rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
          {found}/{rows.length} Matched
        </span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
        </div>
      </div>
      {groupsWithItems.length === 0 ? (
        <p className="mt-3 rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
          No requirements configured for this position.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {groupsWithItems.map((g) => (
            <RequirementGroupSection key={g.key} title={groupTitle(g.key)} items={g.items} />
          ))}
        </div>
      )}
    </div>
  );
}

/** One requirement group (skills / experience / education / certifications). */
function RequirementGroupSection({
  title,
  items,
}: {
  title: string;
  items: ScreeningRequirementRow[];
}) {
  const met = items.filter((r) => r.state !== "missing").length;
  return (
    <section>
      <p className="eyebrow flex items-center justify-between">
        <span>{title}</span>
        <span>
          {met}/{items.length}
        </span>
      </p>
      <ul className="mt-2 divide-y divide-border/60 overflow-hidden rounded-lg border border-border/70">
        {items.map((r) => (
          <li key={r.label} className="flex items-center gap-3 px-3 py-2.5">
            <RequirementStatusSquare state={r.state} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold" title={r.label}>
                {r.label}
              </span>
              {r.hint && (
                <span
                  className="mt-0.5 block truncate text-[11px] text-muted-foreground"
                  title={r.hint}
                >
                  {r.hint}
                </span>
              )}
            </span>
            <RequirementResultPill state={r.state} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Short degree label for the Education stat tile ("Bachelor's Degree", …). */
export function shortEducationLabel(education: string[]): string {
  const joined = education.join(" ").toLowerCase();
  if (/master|mba|ms |ma /.test(joined)) return "Master's Degree";
  if (/bachelor|bs |b\.s|bs\.|college|university|bachelor'|undergrad/.test(joined))
    return "Bachelor's Degree";
  if (/tesda|nc\s?ii|vocational|diploma|certificate/.test(joined)) return "Vocational / TESDA";
  if (/high\s?school|secondary/.test(joined)) return "High School";
  if (education.length > 0) {
    const first = education[0] ?? "";
    return first.length > 22 ? `${first.slice(0, 22)}…` : first;
  }
  return "Not specified";
}

/** Derives everything the redesign needs from an applicant + screening payload. */
/** Supporting-document evidence shape behind the ranking score. */
type ScreeningEvidence = NonNullable<
  NonNullable<Applicant["screening_detail"]>["document_verification"]
>;

function screeningViewModel(a: Applicant): {
  score: number;
  detail: Applicant["screening_detail"];
  /** Resume-only screening score before the supporting-document evidence. */
  resumeScore: number;
  /** Supporting-document evidence blended into the ranking score. */
  verification: ScreeningEvidence | null;
  matched: string[];
  missing: string[];
  rows: ScreeningRequirementRow[];
  skills: string[];
  skillsRecognized: boolean;
  unrecognizedCertifications: string[];
  recognizedRoles: string[];
  unrecognizedRoles: string[];
  workExperience: { job_title?: string; period?: string | null }[];
  education: string[];
  certifications: string[];
  personalInfo: { name: string | null; email: string | null; phone: string | null };
  yearsExperience: number | null;
  experienceMinYears: number | null;
  educationLabel: string;
} {
  const { entities, score } = screeningResultFor(a);
  const detail = a.screening_detail;
  const verification = detail?.document_verification ?? null;
  const resumeScore = detail?.resume_match_score ?? score;
  const breakdown = detail?.score_breakdown;
  const personal = detail?.profile?.personal_information;
  const personalInfo = {
    name: personal?.name ?? null,
    email: personal?.email ?? null,
    phone: personal?.phone ?? null,
  };
  const lib = keywordLibrary[a.position] ?? [];
  const matched =
    breakdown?.["skills"]?.matched_required ??
    breakdown?.["skills"]?.matched ??
    lib.filter((k) =>
      entities.some((e) => e.value.toLowerCase().includes(k.toLowerCase().split(" ")[0]!)),
    );
  const missing =
    breakdown?.["skills"]?.missing_required ??
    breakdown?.["skills"]?.missing ??
    lib.filter((k) => !matched.includes(k));

  const fuzzySkillMap: Record<string, string> = breakdown?.["skills"]?.fuzzy_matched_required ?? {};
  const recognizedPool: string[] = [
    ...(detail?.profile?.skills ?? []),
    ...(detail?.validation?.skill_analysis?.recognized ?? []),
    ...entities.filter((e) => e.label === "SKILL").map((e) => e.value),
  ];
  /** Applicant's own phrasing behind a matched required skill (fuzzy credit,
   *  exact recognized entry, then first-word evidence) for the row hint. */
  const applicantSkillFor = (requiredLabel: string): string | null => {
    const fuzzyHit = fuzzySkillMap[requiredLabel];
    if (fuzzyHit) return fuzzyHit;
    const norm = requiredLabel.toLowerCase();
    const exact = recognizedPool.find((s) => s.toLowerCase() === norm);
    if (exact) return exact;
    const first = norm.split(" ")[0];
    if (!first) return null;
    return recognizedPool.find((s) => s.toLowerCase().includes(first)) ?? null;
  };
  const rows: ScreeningRequirementRow[] = [
    ...matched.map((label) => {
      const mine = applicantSkillFor(label);
      return {
        label,
        state: "found" as const,
        group: "skills" as const,
        hint: mine ? `Applicant: ${mine}` : "Detected in resume",
      };
    }),
    ...missing.map((label) => ({
      label,
      state: "missing" as const,
      group: "skills" as const,
      hint: "Not detected in resume",
    })),
  ];
  const expBreak = breakdown?.["experience"];
  let experienceMinYears: number | null = expBreak?.min_years_required ?? null;
  const expYearsEstimate =
    detail?.profile?.estimated_years_experience ?? expBreak?.estimated_years ?? null;
  if (expBreak) {
    const minYears = expBreak.min_years_required ?? null;
    const met = !!expBreak.requirement_met;
    rows.push({
      label: minYears ? `${minYears}+ Years Experience` : "Work Experience",
      state: met ? "meets" : "missing",
      group: "experience",
      hint:
        expYearsEstimate !== null
          ? `Applicant ${expYearsEstimate} yrs`
          : met
            ? "Requirement satisfied"
            : "Below requirement",
    });
  }
  const eduBreak = breakdown?.["education"];
  if (eduBreak && !eduBreak.no_requirements) {
    const reqLevel = eduBreak.required_level || eduBreak.matched?.[0] || "Bachelor's Degree";
    const eduMissing = eduBreak.missing_required ?? eduBreak.missing ?? [];
    const eduFound = eduMissing.length === 0;
    const applicantTop =
      eduBreak.applicant_highest_level?.[0] ?? detail?.profile?.education?.[0] ?? null;
    rows.push({
      label: reqLevel,
      state: eduFound ? "found" : "missing",
      group: "education",
      hint: eduFound
        ? applicantTop
          ? `Applicant: ${applicantTop}`
          : "Requirement satisfied"
        : `Required: ${reqLevel}`,
    });
  }
  const certBreak = breakdown?.["certifications"];
  if (certBreak && !certBreak.no_requirements) {
    const certMatched = certBreak.matched ?? [];
    const certMissing = certBreak.missing ?? [];
    certMatched.forEach((label) =>
      rows.push({
        label,
        state: "found",
        group: "certifications",
        hint: "Detected in resume",
      }),
    );
    certMissing.forEach((label) =>
      rows.push({
        label,
        state: "missing",
        group: "certifications",
        hint: "Not detected in resume",
      }),
    );
  }
  if (!expBreak) {
    const years = detail?.profile?.estimated_years_experience ?? null;
    if (years !== null && years !== undefined) {
      rows.push({
        label: "2+ Years Experience",
        state: years >= 2 ? "meets" : "missing",
        group: "experience",
        hint: `Applicant ${years} yrs`,
      });
      experienceMinYears = 2;
    }
  }
  if (!eduBreak) {
    const eduList = detail?.profile?.education ?? [];
    if (eduList.length > 0) {
      const short = shortEducationLabel(eduList);
      rows.push({
        label: short === "Not specified" ? "Bachelor's Degree" : short,
        state: "found",
        group: "education",
        hint: `Applicant: ${eduList[0] ?? short}`,
      });
    }
  }

  const profileSkills = detail?.profile?.skills ?? [];
  const entitySkills = entities.filter((e) => e.label === "SKILL").map((e) => e.value);
  const skills = (profileSkills.length > 0 ? profileSkills : entitySkills).slice(0, 12);
  const recognizedRoles =
    detail?.profile?.job_roles?.recognized ??
    detail?.validation?.job_role_analysis?.recognized ??
    [];
  const unrecognizedRoles =
    detail?.profile?.job_roles?.unrecognized ??
    detail?.validation?.job_role_analysis?.unrecognized ??
    [];
  const workExperience = detail?.profile?.work_experience ?? [];
  const education = detail?.profile?.education ?? [];
  const certifications = detail?.profile?.certifications ?? [];
  const yearsExperience =
    detail?.profile?.estimated_years_experience ?? expBreak?.estimated_years ?? null;

  return {
    score,
    detail,
    /* The displayed percentage is the RANKING score: it blends the resume match
       score with the supporting-document verification evidence (15% weighting,
       see the NLP service's verification_scoring.py). `resumeScore` keeps the
       resume-only component visible for HR. */
    resumeScore,
    verification,
    matched,
    missing,
    rows,
    skills,
    skillsRecognized: (detail?.profile?.skills ?? []).length > 0,
    recognizedRoles,
    unrecognizedRoles,
    workExperience,
    education,
    certifications,
    unrecognizedCertifications: detail?.profile?.unrecognized_certifications ?? [],
    personalInfo,
    yearsExperience,
    experienceMinYears,
    educationLabel: shortEducationLabel(education),
  };
}

/** Normalizes an entity phrase for comparison (lowercase, punctuation-free). */
function normalizeMatchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9+/#.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Word/token-aware match between a required entity and one candidate entity —
 *  avoids raw-substring false positives ("IT" inside "Hospitality") and the
 *  exact-match false negatives ("Customer Service" vs "Customer Service Skills"). */
function requirementMatches(candidate: string, requirement: string): boolean {
  const c = normalizeMatchText(candidate);
  const r = normalizeMatchText(requirement);
  if (!c || !r) return false;
  if (c === r) return true;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`\\b${esc(r)}\\b`).test(c) || new RegExp(`\\b${esc(c)}\\b`).test(r)) return true;
  const requiredTokens = r.split(" ").filter((t) => t.length > 2);
  if (requiredTokens.length === 0) return false;
  const hits = requiredTokens.filter((t) => c.includes(t)).length;
  return hits / requiredTokens.length >= 0.6;
}

/** Fit of a screened applicant against another vacancy's requirement entities.
 *  Requirements come from the job post's skills first, then the position's
 *  keyword library, and only then the free-text qualifications (so long HR
 *  sentences never inflate or deflate the score). The candidate side comes from
 *  the stored resume screening profile (skills, certifications, job roles,
 *  education and estimated years of experience), with the persisted screening
 *  entities as a fallback for applicants whose screening profile was not saved
 *  — otherwise every vacancy reads 0% and the ranking is meaningless. */
function referralMatch(
  a: Applicant,
  post: ApiJobPost | undefined,
): { score: number; matched: string[]; total: number; notes: string[]; source: string } {
  const profile = a.screening_detail?.profile;
  /* Persisted entities (applicant_screening_entities) hold the same vocabulary
     the screening pipeline extracted — SKILL / CERT / EDU. ORG rows are company
     names and would only create noise, so they are left out. */
  const entityFallback = (a.entities ?? [])
    .filter((e) => ["SKILL", "CERT", "EDU"].includes(String(e.label ?? "").toUpperCase()))
    .map((e) => e.value);
  const candidatePool = Array.from(
    new Set(
      [
        ...(profile?.skills ?? []),
        ...(profile?.certifications ?? []),
        ...(profile?.unrecognized_certifications ?? []),
        ...(profile?.job_roles?.recognized ?? []),
        ...(profile?.job_roles?.unrecognized ?? []),
        ...(profile?.education ?? []),
        ...entityFallback,
      ].filter(Boolean),
    ),
  );

  const postSkills = (post?.skills ?? []).filter(Boolean);
  const template = keywordLibrary[post?.title ?? a.position] ?? [];
  const qualifications = (post?.qualifications ?? []).filter(Boolean);
  const required =
    postSkills.length > 0 ? postSkills : template.length > 0 ? template : qualifications;
  const source =
    postSkills.length > 0
      ? "job post skills"
      : template.length > 0
        ? "position keyword library"
        : "job post qualifications";

  const matched = required.filter((r) => candidatePool.some((c) => requirementMatches(c, r)));
  const score = required.length > 0 ? Math.round((matched.length / required.length) * 100) : 0;

  const notes: string[] = [];
  const years = profile?.estimated_years_experience ?? null;
  const reqYears = /(\d+)/.exec(String(post?.experience_level ?? ""))?.[1];
  if (years !== null) {
    if (reqYears && Number(reqYears) > 0) {
      notes.push(
        years >= Number(reqYears)
          ? `${years} yrs exp — meets ${reqYears}`
          : `${years} yrs exp — needs ${reqYears}`,
      );
    } else {
      notes.push(`${years} yrs experience`);
    }
  }

  return { score, matched, total: required.length, notes, source };
}

/** A vacancy HR can actually transfer an applicant into — a real open job post
 *  with unfilled seats, plus its fit against the applicant's screening data. */
type ReferralOption = {
  post: ApiJobPost;
  fit: ReturnType<typeof referralMatch>;
  openSeats: number;
  department: string;
  salaryBand: string;
};

const formatPeso = (value: number) => `₱${Math.round(value).toLocaleString("en-PH")}`;

/** Salary band of a job post, formatted the way the referral list shows it. */
function salaryBandOf(post: ApiJobPost): string {
  const min = post.salary_min;
  const max = post.salary_max;
  if (min && max) return `${formatPeso(min)} – ${formatPeso(max)}`;
  if (min) return `From ${formatPeso(min)}`;
  if (max) return `Up to ${formatPeso(max)}`;
  return "Salary not set";
}

/** Vacancies offered in "Refer to Other Position".
 *
 *  Only REAL open job posts qualify: the previous implementation listed the
 *  static `positions` demo rows, so HR could refer someone to positions that
 *  had no vacancy behind them (Senior Line Cook, Pastry Chef 1–4, …) while
 *  live posts such as Restaurant Server / Spa Therapist never appeared — and
 *  a referral to a post-less title silently kept the old job_post_id in the
 *  database. The applicant's current post is excluded both by id and title. */
function referralOptions(a: Applicant, jobPosts: ApiJobPost[]): ReferralOption[] {
  const currentTitle = normalizeMatchText(a.position);
  const currentJobPostId = Number(a.jobId);
  const seen = new Set<string>();
  return jobPosts
    .filter((post) => {
      const status = String(post.status ?? "");
      const open = post.active !== false && ["open", "published"].includes(status.toLowerCase());
      const seats = Number(post.vacancies ?? 0) - Number(post.filled_count ?? 0);
      return open && seats > 0;
    })
    .filter((post) => {
      if (Number.isFinite(currentJobPostId) && currentJobPostId > 0) {
        if (Number(post.job_post_id) === currentJobPostId) return false;
      }
      if (normalizeMatchText(post.title) === currentTitle) return false;
      const key = normalizeMatchText(post.title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((post) => ({
      post,
      fit: referralMatch(a, post),
      openSeats: Number(post.vacancies ?? 0) - Number(post.filled_count ?? 0),
      department:
        post.department ||
        positions.find((p) => normalizeMatchText(p.title) === normalizeMatchText(post.title))
          ?.department ||
        "General",
      salaryBand: salaryBandOf(post),
    }))
    .sort((x, y) => y.fit.score - x.fit.score);
}

/** Reports every unrecognized entity of a screening result in ONE click —
 *  de-duplicated, then queued for Recruitment Management → Screening Setup →
 *  Reported Entities where HR promotes them into the screening vocabulary. */
function reportAllUnrecognized(
  entries: { value: string; type: ReportedEntityType }[],
  applicantName?: string,
) {
  const unique = new Map<string, { value: string; type: ReportedEntityType }>();
  entries.forEach((e) => {
    const value = e.value.trim();
    if (value) unique.set(`${e.type}:${value.toLowerCase()}`, { value, type: e.type });
  });
  if (unique.size === 0) {
    toast.info("Nothing unrecognized to report");
    return;
  }
  unique.forEach((e) =>
    reportedEntitiesStore.report({
      value: e.value,
      suggestedType: e.type,
      source: "Resume Screening Result",
      ...(applicantName ? { applicant: applicantName } : {}),
    }),
  );
  toast.success(`${unique.size} unrecognized entr${unique.size === 1 ? "y" : "ies"} reported`, {
    description: "Process them in Recruitment Management → Screening Setup → Reported Entities.",
  });
}

/** Every unrecognized entity of a screening result, ready for the report
 *  checklist (job roles, skills and certifications). */
function unrecognizedEntriesFrom(
  vm: ReturnType<typeof screeningViewModel>,
  detail: Applicant["screening_detail"],
): { value: string; type: ReportedEntityType }[] {
  const validation = (detail?.validation ?? {}) as ScreeningValidationExt;
  return [
    ...vm.unrecognizedRoles.map((v) => ({ value: v, type: "job_role" as const })),
    ...vm.unrecognizedCertifications.map((v) => ({ value: v, type: "certification" as const })),
    ...(validation.skill_analysis?.unrecognized ?? []).map((v) => ({
      value: v,
      type: "skill" as const,
    })),
    ...(validation.job_role_analysis?.unrecognized ?? []).map((v) => ({
      value: v,
      type: "job_role" as const,
    })),
  ];
}

const REPORT_TYPE_LABELS: Record<ReportedEntityType, string> = {
  education: "Education",
  certification: "Certificate",
  skill: "Skill",
  job_role: "Job Role",
  experience: "Experience",
};

/**
 * "Report unrecognized entities" — opens a checklist of every unrecognized
 * entity in the screening result with everything pre-checked; HR unchecks what
 * should not be reported and confirms once.
 */
function ReportUnrecognizedDialog({
  entries,
  applicantName,
  className,
  triggerLabel,
  variant = "outline",
}: {
  entries: { value: string; type: ReportedEntityType }[];
  applicantName?: string;
  className?: string;
  triggerLabel?: string;
  variant?: "outline" | "default" | "ghost";
}) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  // Every entry is checked by default each time the dialog opens.
  useEffect(() => {
    if (open) {
      setChecked(Object.fromEntries(entries.map((e) => [`${e.type}:${e.value}`, true])));
    }
  }, [open, entries]);

  const selected = entries.filter((e) => checked[`${e.type}:${e.value}`] !== false);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={variant}
        className={cn("cursor-pointer", className)}
        disabled={entries.length === 0}
        title={
          entries.length === 0 ? "No unrecognized entities in this screening result" : undefined
        }
        onClick={() => setOpen(true)}
      >
        <Flag className="mr-1.5 h-3.5 w-3.5" />
        {triggerLabel ?? `Report ${entries.length} unrecognized`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              Report unrecognized entities
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {entries.length} unrecognized entr{entries.length === 1 ? "y" : "ies"}
              </span>
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  className="cursor-pointer font-semibold text-primary hover:underline"
                  onClick={() =>
                    setChecked(
                      Object.fromEntries(entries.map((e) => [`${e.type}:${e.value}`, true])),
                    )
                  }
                >
                  Check all
                </button>
                <button
                  type="button"
                  className="cursor-pointer font-semibold text-primary hover:underline"
                  onClick={() =>
                    setChecked(
                      Object.fromEntries(entries.map((e) => [`${e.type}:${e.value}`, false])),
                    )
                  }
                >
                  Uncheck all
                </button>
              </span>
            </div>
            <div className="max-h-72 space-y-0.5 overflow-y-auto rounded-md border border-border p-2">
              {entries.map((e) => {
                const key = `${e.type}:${e.value}`;
                return (
                  <label
                    key={key}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={checked[key] !== false}
                      onCheckedChange={(v) => setChecked((p) => ({ ...p, [key]: v === true }))}
                      className="mt-0.5"
                    />
                    <span className="min-w-0 flex-1 break-words">{e.value}</span>
                    <Badge variant="secondary" className="shrink-0 text-[10px]">
                      {REPORT_TYPE_LABELS[e.type]}
                    </Badge>
                  </label>
                );
              })}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="cursor-pointer" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              className="cursor-pointer"
              disabled={selected.length === 0}
              onClick={() => {
                reportAllUnrecognized(selected, applicantName);
                setOpen(false);
              }}
            >
              <Flag className="mr-1.5 h-3.5 w-3.5" /> Report {selected.length} selected
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Resume Information / Key Information Extracted panel from the mockups.
 *  `variant="profile"` mirrors Image 1 (plain headers, no job-titles section);
 *  `variant="modal"` mirrors Images 2–3 (counts, job titles, experience, other-info box). */
export function ResumeInfoPanel({
  title = "Resume Information",
  variant = "profile",
  skills,
  recognizedRoles,
  unrecognizedRoles,
  workExperience,
  education,
  experienceYears,
  certifications = [],
  personalInfo = null,
  skillsRecognized = false,
  unrecognizedCertifications = [],
  focus = "all",
}: {
  title?: string;
  variant?: "profile" | "modal";
  /** Narrow the panel to one pipeline stage: extracted facts or recognized entities. */
  focus?: "all" | "profile" | "entities";
  skills: string[];
  recognizedRoles: string[];
  unrecognizedRoles: string[];
  workExperience: { job_title?: string; period?: string | null }[];
  education: string[];
  experienceYears?: number | null;
  certifications?: string[];
  personalInfo?: { name: string | null; email: string | null; phone: string | null } | null;
  skillsRecognized?: boolean;
  unrecognizedCertifications?: string[];
}) {
  const modal = variant === "modal";
  const hasJobRoles = recognizedRoles.length > 0 || unrecognizedRoles.length > 0;
  const showEntities = focus !== "profile";
  const showProfile = focus !== "entities";
  const count = (n: number) =>
    modal && n > 0 ? <span className="text-muted-foreground">({n})</span> : null;
  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card p-5">
      <h3 className="flex items-center gap-2 font-display text-base font-semibold">
        <FileText className="h-4.5 w-4.5 text-primary" /> {title}
      </h3>
      <div className="mt-3 flex-1 space-y-4">
        {modal && (
          <section>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Users className="h-3.5 w-3.5 text-primary" /> Essential Information
            </p>
            <dl className="mt-2 space-y-1.5">
              {(
                [
                  ["Name", personalInfo?.name],
                  ["Email", personalInfo?.email],
                  ["Phone", personalInfo?.phone],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-2 text-[11px]">
                  <dt className="shrink-0 text-muted-foreground">{label}</dt>
                  <dd
                    className={cn(
                      "min-w-0 truncate text-right font-semibold",
                      !value && "font-normal text-muted-foreground",
                    )}
                    title={value ?? undefined}
                  >
                    {value || "Not extracted"}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {showEntities && (
          <section className={cn(modal && "border-t border-border/60 pt-3")}>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Users className="h-3.5 w-3.5 text-primary" /> Skills {count(skills.length)}
            </p>
            {skills.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {skills.map((s) => {
                  const recognized = modal && skillsRecognized;
                  return (
                    <span
                      key={s}
                      className={
                        recognized
                          ? "rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[11px] font-medium text-success"
                          : "rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-secondary-foreground"
                      }
                    >
                      {s}
                      {recognized ? " (Recognized)" : ""}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">No skills extracted.</p>
            )}
          </section>
        )}
        {showEntities && modal && hasJobRoles && (
          <section className="border-t border-border/60 pt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Briefcase className="h-3.5 w-3.5 text-primary" /> Job Titles{" "}
              {count(recognizedRoles.length + unrecognizedRoles.length)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {recognizedRoles.map((r) => (
                <span
                  key={`rec-${r}`}
                  className="rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[11px] font-medium text-success"
                >
                  {r} (Recognized)
                </span>
              ))}
              {unrecognizedRoles.map((r) => (
                <span
                  key={`unrec-${r}`}
                  className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
                >
                  {r} (Unrecognized)
                </span>
              ))}
            </div>
          </section>
        )}
        {showProfile && (
          <section className="border-t border-border/60 pt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Briefcase className="h-3.5 w-3.5 text-primary" /> Work Experience{" "}
              {count(workExperience.length)}
            </p>
            {workExperience.length > 0 ? (
              <ul className="mt-2 space-y-2">
                {workExperience.slice(0, 4).map((w, i) => (
                  <li key={i} className="flex items-start justify-between gap-3">
                    <p className="min-w-0 truncate text-xs font-semibold">
                      {w.job_title || "Role"}
                    </p>
                    {w.period && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {w.period}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">No employer history detected.</p>
            )}
          </section>
        )}
        {showProfile && (
          <section className="border-t border-border/60 pt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <GraduationCap className="h-3.5 w-3.5 text-primary" /> Education{" "}
              {count(education.length)}
            </p>
            {education.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {education.slice(0, 3).map((e, i) => (
                  <li key={i} className="text-xs font-medium leading-relaxed">
                    {e}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">Not specified.</p>
            )}
          </section>
        )}
        {showProfile && modal && experienceYears !== null && experienceYears !== undefined && (
          <section className="border-t border-border/60 pt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Briefcase className="h-3.5 w-3.5 text-primary" /> Experience{" "}
              <span className="text-muted-foreground">(1)</span>
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {formatExperienceYears(experienceYears)}
            </p>
          </section>
        )}
        {showEntities && modal && certifications.length > 0 && (
          <section className="border-t border-border/60 pt-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Info className="h-3.5 w-3.5 text-primary" /> Other extracted information{" "}
              {count(certifications.length)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {certifications.slice(0, 8).map((c) => {
                const unrec = unrecognizedCertifications.some(
                  (u) => u.toLowerCase() === c.toLowerCase(),
                );
                return (
                  <span
                    key={c}
                    className={
                      unrec
                        ? "rounded-full bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
                        : "rounded-full border border-success/25 bg-success/10 px-2.5 py-1 text-[11px] font-medium text-success"
                    }
                  >
                    {c} {unrec ? "(Unrecognized)" : "(Recognized)"}
                  </span>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** Validation payload plus the NLP-only skill analysis (present in the stored
 *  screening JSON but absent from the narrow frontend ScreeningDetail type). */
type ScreeningValidationExt = NonNullable<
  NonNullable<Applicant["screening_detail"]>["validation"]
> & {
  skill_analysis?: { recognized?: string[]; unrecognized?: string[] };
};

function TechPanel({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-card p-3.5">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-foreground">
        <span className="text-primary">{icon}</span> {title}
      </p>
      <dl className="mt-2.5 space-y-1.5">{children}</dl>
    </div>
  );
}

function TechRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 text-[11px]">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}

function TechPill({
  tone,
  children,
}: {
  tone: "success" | "warning" | "muted";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[11px] font-semibold",
        tone === "success" && "border-success/25 bg-success/10 text-success",
        tone === "warning" && "border-warning/30 bg-warning/10 text-warning-foreground",
        tone === "muted" && "border-border bg-secondary text-muted-foreground",
      )}
    >
      {tone === "success" && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
      {children}
    </span>
  );
}

/** Expanded Screening Details for the review dialog — the four technical
 *  panels from the latest mockup, all derived from the stored screening payload. */
function ScreeningTechnicalPanels({
  position,
  score,
  detail,
  vm,
}: {
  position: string;
  score: number;
  detail: Applicant["screening_detail"];
  vm: ReturnType<typeof screeningViewModel>;
}) {
  const processed = detail?.processing_status === "PROCESSED";
  const partial = detail?.processing_status === "PARTIALLY_PROCESSED";
  const ran = processed || partial;
  const validation = (detail?.validation ?? {}) as ScreeningValidationExt;
  const credentialIssues = validation.credential_issues ?? [];
  const unrecRoles = validation.job_role_analysis?.unrecognized ?? [];
  const unrecSkills = validation.skill_analysis?.unrecognized ?? [];
  const unrecTerms = [...unrecRoles, ...unrecSkills];
  const found = vm.rows.filter((r) => r.state !== "missing").length;
  const expRow = vm.rows.find((r) => /year/i.test(r.label));
  const eduRow = vm.rows.find((r) =>
    /bachelor|degree|education|tesda|diploma|college|\bnc\b/i.test(r.label),
  );
  const expMet = expRow ? expRow.state !== "missing" : null;
  const eduMet = eduRow ? eduRow.state !== "missing" : null;
  const skillsMet = vm.missing.length === 0;

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <TechPanel icon={<FileText className="h-3.5 w-3.5" />} title="Resume Processing">
        <TechRow label="Text Extraction">
          {ran ? (
            <TechPill tone="success">Completed</TechPill>
          ) : (
            <TechPill tone="muted">Pending</TechPill>
          )}
        </TechRow>
        <TechRow label="OCR Processing">
          {ran ? (
            <TechPill tone="success">Completed</TechPill>
          ) : (
            <TechPill tone="muted">Pending</TechPill>
          )}
        </TechRow>
        <TechRow label="Text Quality">
          {vm.skills.length > 0 || vm.education.length > 0 ? (
            <TechPill tone="success">Successfully extracted</TechPill>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TechRow>
        <TechRow label="Processing Status">
          {processed ? (
            <TechPill tone="success">Completed</TechPill>
          ) : partial ? (
            <TechPill tone="warning">Partial</TechPill>
          ) : (
            <TechPill tone="muted">Pending</TechPill>
          )}
        </TechRow>
      </TechPanel>

      <TechPanel icon={<ScanLine className="h-3.5 w-3.5" />} title="Named Entity Recognition (NER)">
        <TechRow label="Skills">
          <span className="text-success">{vm.skills.length} extracted</span>
        </TechRow>
        <TechRow label="Job Titles">
          <span className="text-success">{vm.recognizedRoles.length} recognized</span>
        </TechRow>
        <TechRow label="Education">
          <span className="text-success">{vm.education.length} extracted</span>
        </TechRow>
        <TechRow label="Experience">
          <span className="text-success">
            {vm.yearsExperience !== null ? formatExperienceYears(vm.yearsExperience) : "—"}
          </span>
        </TechRow>
        <TechRow label="Other Information">
          <span className="font-normal text-muted-foreground">
            Applicant/resume info identified
          </span>
        </TechRow>
        <TechRow label="Recognized Terms">
          <span className="text-success">
            {vm.recognizedRoles.length + vm.skills.length} terms matched to the vocabulary
          </span>
        </TechRow>
        {/* Unrecognized Terms live on the NER panel: they are an entity
            recognition outcome, not a system-validation failure. */}
        {unrecTerms.length > 0 ? (
          <div className="rounded-md border border-destructive/20 bg-destructive/5 p-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-destructive">
                Unrecognized Terms ({unrecTerms.length})
              </p>
              <ReportUnrecognizedDialog
                entries={unrecTerms.map((t) => ({
                  value: t,
                  type: unrecRoles.includes(t) ? ("job_role" as const) : ("skill" as const),
                }))}
                triggerLabel="Report all"
                variant="ghost"
                className="flex h-5 items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0 text-[10px] font-semibold text-warning-foreground transition-colors hover:bg-warning/20"
              />
            </div>
            <ul className="columns-2 list-disc gap-4 pl-4 text-[11px] leading-relaxed text-muted-foreground">
              {unrecTerms.slice(0, 10).map((t) => (
                <li key={t} className="break-inside-avoid">
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Recognized as text, but not yet in the screening vocabulary — add them in Screening
              Reference Data so future resumes match.
            </p>
          </div>
        ) : (
          <TechRow label="Unrecognized Terms">
            <TechPill tone="success">None</TechPill>
          </TechRow>
        )}
      </TechPanel>

      <TechPanel icon={<Target className="h-3.5 w-3.5" />} title="Job Requirement Matching">
        <TechRow label="Target Position">
          <span className="text-primary">{position}</span>
        </TechRow>
        <TechRow label="Match Score">
          <span className="text-success">{Math.round(score)}%</span>
        </TechRow>
        <TechRow label="Matched Requirements">
          <span className="text-success">
            {found} / {vm.rows.length}
          </span>
        </TechRow>
        <TechRow label="Missing Requirements">
          <span className={vm.missing.length > 0 ? "text-destructive" : "text-success"}>
            {vm.missing.length}
          </span>
        </TechRow>
        <TechRow label="Experience Requirement">
          {expMet === null ? (
            <span className="text-muted-foreground">—</span>
          ) : expMet ? (
            <span className="text-success">Met</span>
          ) : (
            <span className="text-destructive">Missing</span>
          )}
        </TechRow>
        <TechRow label="Education Requirement">
          {eduMet === null ? (
            <span className="text-muted-foreground">—</span>
          ) : eduMet ? (
            <span className="text-success">Met</span>
          ) : (
            <span className="text-destructive">Missing</span>
          )}
        </TechRow>
        <TechRow label="Required Skills">
          {skillsMet ? (
            <span className="text-success">Matched (by system rules)</span>
          ) : (
            <span className="text-destructive">Missing (by system rules)</span>
          )}
        </TechRow>
      </TechPanel>

      <TechPanel
        icon={<ShieldCheck className="h-3.5 w-3.5" />}
        title="Validation / System Analysis"
      >
        <TechRow label="Document Analysis">
          {ran ? (
            <TechPill tone="success">Passed</TechPill>
          ) : (
            <TechPill tone="muted">Pending</TechPill>
          )}
        </TechRow>
        <TechRow label="Credential Analysis">
          {credentialIssues.length === 0 ? (
            <TechPill tone="success">Passed</TechPill>
          ) : (
            <TechPill tone="warning">{credentialIssues.length} found</TechPill>
          )}
        </TechRow>
        <TechRow label="Unrecognized Job Roles">
          <span className={unrecRoles.length > 0 ? "text-warning-foreground" : ""}>
            {unrecRoles.length}
          </span>
        </TechRow>
        <TechRow label="Unrecognized Skills">
          <span className={unrecSkills.length > 0 ? "text-warning-foreground" : ""}>
            {unrecSkills.length}
          </span>
        </TechRow>
        <TechRow label="Unrecognized Terms">
          <span className="font-normal text-muted-foreground">
            Listed on the Named Entity Recognition card
          </span>
        </TechRow>
      </TechPanel>
    </div>
  );
}

/** Collapsible technical-details bar.
 *  `variant="profile"` mirrors Image 1 (chart icon, chevron affordance);
 *  `variant="modal"` mirrors Images 2–3 (gear icon, View Details/Collapse pill,
 *  four technical panels when expanded). */
export function ScreeningDetailsAccordion({
  detail,
  variant = "profile",
  position,
  score,
  vm,
}: {
  detail: Applicant["screening_detail"];
  variant?: "profile" | "modal";
  position?: string;
  score?: number;
  vm?: ReturnType<typeof screeningViewModel>;
}) {
  const [open, setOpen] = useState(false);
  const reasons = detail?.reasons ?? [];
  const breakdownEntries = Object.entries(detail?.score_breakdown ?? {});
  const modal = variant === "modal";
  return (
    <div className="overflow-hidden rounded-xl border border-primary/15 bg-primary/5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left"
        aria-expanded={open}
      >
        {modal ? (
          <Settings2 className="h-5 w-5 shrink-0 text-primary" />
        ) : (
          <BarChart3 className="h-5 w-5 shrink-0 text-primary" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Screening Details</span>
        </span>
        {modal ? (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-primary">
            {open ? "Collapse" : "View Details"}
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          </span>
        ) : (
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-primary transition-transform",
              open && "rotate-180",
            )}
          />
        )}
      </button>
      {open && (
        <div className="space-y-3 border-t border-primary/15 bg-card px-5 py-4">
          {modal && vm && position !== undefined && score !== undefined ? (
            <>
              <ScreeningTechnicalPanels position={position} score={score} detail={detail} vm={vm} />
              <ScreeningAnalysisSections detail={detail} className="border-border/70" />
            </>
          ) : (
            <>
              <ScreeningAnalysisSections detail={detail} className="border-border/70" />
              {breakdownEntries.length > 0 && (
                <div className="space-y-2">
                  {breakdownEntries.map(([criterion, b]) => {
                    const pct = b?.max
                      ? Math.min(100, Math.round(((b?.earned ?? 0) / b.max) * 100))
                      : 0;
                    return (
                      <div key={criterion} className="flex items-center gap-3">
                        <span className="w-36 shrink-0 text-xs capitalize text-muted-foreground">
                          {criterion}
                        </span>
                        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                          <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-10 text-right text-xs font-semibold">
                          {b?.earned ?? 0}/{b?.max ?? 0}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {reasons.length > 0 && (
                <div className="rounded-md border border-border p-3">
                  <p className="eyebrow mb-2">Why this result (system explanation)</p>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
              {breakdownEntries.length === 0 && reasons.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Detailed criterion scores will appear here once the NLP screening payload is
                  available.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* NOTE: screening-stage recommendations were removed by design — a
 * "Recommendation" verdict only belongs to the Final Evaluation stage
 * (Passed / Not Passed / Recommend to another Position). Screening ends
 * with scores and evidence; Accept / Reject / Refer actions live in the
 * dialog footer and the pipeline row menus. */

/** Colored file-type glyph for supporting documents (palette tokens only).
 *  The caption mirrors the mockups: RES (resume), PDF (COE), CERT (training),
 *  ID (credential), PDF (others). */
function ScreeningDocIcon({ docType, label }: { docType: string; label?: string }) {
  const t = docType.toLowerCase();
  const cls =
    t === "coe"
      ? "bg-primary/10 text-primary"
      : t === "certificate"
        ? "bg-success/10 text-success"
        : t === "credential"
          ? "bg-gold-soft text-gold-foreground dark:bg-gold/15 dark:text-gold"
          : "bg-destructive/10 text-destructive";
  const caption =
    label ??
    (t === "resume" ? "RES" : t === "certificate" ? "CERT" : t === "credential" ? "ID" : "PDF");
  return (
    <span
      className={cn("flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg", cls)}
    >
      <FileText className="h-4 w-4" />
      <span className="text-[10px] font-bold leading-none">{caption}</span>
    </span>
  );
}

/** Resume plus every uploaded supporting document, each openable on its own.
 *  Shared by the full profile and the right-side profile panel. */
function ApplicantDocumentsCard({
  docs,
  loading,
  resumeUrl,
  resumeOriginalName,
  resumeDate,
}: {
  docs: ApiApplicantDocument[];
  loading?: boolean | undefined;
  resumeUrl?: string | null | undefined;
  resumeOriginalName?: string | null | undefined;
  resumeDate?: string | null | undefined;
}) {
  const resumeDisplayName =
    resumeOriginalName?.trim() ||
    (resumeUrl ? "Applicant_Resume.pdf" : "No resume uploaded");
  return (
    <div className="flex h-full flex-col rounded-xl border border-border/70 bg-card p-4">
      <p className="text-xs font-semibold text-foreground">Documents</p>

      <div className="mt-3 space-y-1.5">
        <p className="text-[11px] font-semibold text-muted-foreground">Resume</p>
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <FileText className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-[11px] font-medium text-foreground"
              title={resumeDisplayName}
            >
              {resumeDisplayName}
            </p>
            <p className="truncate text-[10px] text-muted-foreground">
              Resume · {resumeDate || "On file"}
            </p>
          </div>
          {resumeUrl ? (
            <a
              href={resumeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
              Not uploaded
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 flex-1 space-y-2 border-t border-border/60 pt-3">
        <p className="text-[11px] font-semibold text-muted-foreground">
          Supporting Documents
        </p>
        {loading ? (
          <p className="text-[11px] text-muted-foreground">Loading documents…</p>
        ) : docs.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            No supporting documents uploaded yet.
          </p>
        ) : (
          docs.map((d) => (
            <div key={d.applicant_document_id} className="flex items-center gap-2.5">
              <ScreeningDocIcon docType={d.doc_type} />
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-[11px] font-medium text-foreground"
                  title={d.title ?? d.original_name ?? d.doc_type}
                >
                  {d.title || d.original_name || d.doc_type}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {d.doc_type} ·{" "}
                  {d.uploaded_at ? formatDisplayDate(d.uploaded_at).date : "No upload date"}
                </p>
              </div>
              <a
                href={applicantDocumentsApi.fileUrl(d.applicant_document_id)}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-[11px] font-semibold text-primary hover:underline"
              >
                Open
              </a>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Caption for a verification document's glyph (see ScreeningDocIcon). */
function screeningDocCaption(docType: string): string {
  const t = docType.toLowerCase();
  if (t === "certificate") return "CERT";
  if (t === "credential") return "ID";
  return "PDF";
}

function screeningDocStatusMeta(status?: string | null | undefined): {
  label: string;
  className: string;
  Icon: typeof CheckCircle2;
} {
  const s = (status ?? "PENDING").toUpperCase();
  if (s === "VERIFIED" || s === "SCREENED")
    return {
      label: s === "SCREENED" ? "Screened" : "Verified",
      className: "border-success/25 bg-success/10 text-success",
      Icon: CheckCircle2,
    };
  if (s === "DISCREPANCY_FOUND")
    return {
      label: "Discrepancy Found",
      className: "border-warning/30 bg-warning/10 text-warning-foreground",
      Icon: AlertTriangle,
    };
  if (s === "UNABLE_TO_VERIFY")
    return {
      label: "Unable to Verify",
      className: "border-destructive/25 bg-destructive/10 text-destructive",
      Icon: AlertTriangle,
    };
  if (s === "PROCESSING")
    return {
      label: "Verifying…",
      className: "border-primary/25 bg-primary/10 text-primary",
      Icon: Loader2,
    };
  if (/PENDING|REVIEW/.test(s))
    return {
      label: "Pending Review",
      className: "border-warning/30 bg-warning/10 text-warning-foreground",
      Icon: Clock,
    };
  return {
    label: "Not Yet Reviewed",
    className: "border-border bg-secondary text-secondary-foreground",
    Icon: History,
  };
}

function ScreeningDocStatusPill({ status }: { status?: string | null | undefined }) {
  const meta = screeningDocStatusMeta(status);
  const Icon = meta.Icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        meta.className,
      )}
    >
      <Icon className="h-3 w-3" /> {meta.label}
    </span>
  );
}

/** Card-grid supporting documents (View profile variant of the mockup).
 *  When `onReverify` is provided (Review-dialog usage) each card also shows
 *  a Reverify action plus expandable field-by-field verification details,
 *  while keeping the same horizontal card-grid layout as View profile. */
function ScreeningSupportDocsGrid({
  resumeName,
  resumeSub,
  onOpenResume,
  docs,
  loading,
  onView,
  onDownload,
  reverifyingId = null,
  onReverify,
  onOverride,
  title = "Supporting Documents",
  subtitle = "These documents help verify the applicant's information.",
  showResume = true,
  showResumeStatus = true,
}: {
  resumeName: string;
  resumeSub: string;
  onOpenResume?: (() => void) | undefined;
  docs: ApiApplicantDocument[];
  loading: boolean;
  onView: (d: ApiApplicantDocument) => void;
  onDownload: (d: ApiApplicantDocument) => void;
  reverifyingId?: string | null;
  onReverify?: ((d: ApiApplicantDocument) => void) | undefined;
  onOverride?: ((d: ApiApplicantDocument) => void) | undefined;
  title?: string;
  subtitle?: string;
  showResume?: boolean;
  /** The "SCREENED" pill is screening evidence, so the documents-only view hides it. */
  showResumeStatus?: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const detailed = !!onReverify;
  const docTitleOf = (d: ApiApplicantDocument) =>
    d.title || d.original_name || `Document #${d.applicant_document_id}`;
  const docKindLabel = (d: ApiApplicantDocument) =>
    d.doc_type === "COE"
      ? "Certificate of Employment"
      : d.doc_type === "Certificate"
        ? "Training Certificate"
        : d.doc_type === "Credential"
          ? "ID / Government ID"
          : "Supporting Document";

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-xl border border-border bg-card"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full flex-wrap items-center justify-between gap-2 p-5 text-left cursor-pointer"
        >
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-semibold">
              <ShieldCheck className="h-4.5 w-4.5 text-primary" /> {title}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          </div>
          <span className="flex items-center gap-2">
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground">
              {docs.length} document{docs.length === 1 ? "" : "s"}
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 text-muted-foreground transition-transform",
                open && "rotate-180",
              )}
            />
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-4 px-5 pb-5 [grid-template-columns:repeat(auto-fit,minmax(270px,1fr))]">
          {showResume && (
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm">
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <ScreeningDocIcon docType="resume" />
                  <div className="min-w-0 flex-1">
                    <p
                      className="font-semibold text-sm leading-snug break-words text-foreground"
                      title={resumeName}
                    >
                      Resume / CV
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground truncate" title={resumeSub}>
                      {resumeSub}
                    </p>
                  </div>
                </div>
                {showResumeStatus && (
                  <div className="flex items-center">
                    <ScreeningDocStatusPill status="SCREENED" />
                  </div>
                )}
              </div>
              <div className="mt-4 pt-3 border-t border-border/60 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 flex-1 min-w-[75px] gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                  onClick={onOpenResume}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>View</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  className="h-8 flex-1 min-w-[90px] gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                  onClick={onOpenResume}
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>Download</span>
                </Button>
              </div>
            </div>
          )}
          {loading && (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border p-6 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading documents…
            </div>
          )}
          {!loading &&
            docs.map((d) => {
              const id = String(d.applicant_document_id);
              const expanded = expandedId === id;
              const checks = Object.entries(d.verification_result?.checks ?? {});
              const busy = reverifyingId === id;
              return (
                <div
                  key={d.applicant_document_id}
                  className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div
                        className={cn(
                          "flex items-start gap-3 min-w-0 flex-1",
                          detailed && "cursor-pointer select-none",
                        )}
                        onClick={() => (detailed ? setExpandedId(expanded ? null : id) : undefined)}
                      >
                        <ScreeningDocIcon
                          docType={d.doc_type}
                          label={screeningDocCaption(d.doc_type)}
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className="font-semibold text-sm leading-snug break-words text-foreground"
                            title={docTitleOf(d)}
                          >
                            {docKindLabel(d)}
                          </p>
                          <p
                            className="mt-0.5 text-xs text-muted-foreground truncate"
                            title={docTitleOf(d)}
                          >
                            {d.title ||
                              d.original_name ||
                              `${screeningDocCaption(d.doc_type)} · ${d.doc_type}`}
                          </p>
                        </div>
                      </div>
                      {detailed && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedId(expanded ? null : id)}
                          className="h-7 w-7 p-0 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                          title={expanded ? "Collapse details" : "Expand details"}
                          aria-expanded={expanded}
                        >
                          {expanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ScreeningDocStatusPill status={d.verification_status} />
                      {checks.length > 0 && (
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {
                            checks.filter(
                              ([, c]) =>
                                (c as any).match === true ||
                                (c as any).match === "MATCH" ||
                                (c as any).result === "MATCH",
                            ).length
                          }
                          /{checks.length} verified
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-border/60 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 flex-1 min-w-[75px] gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                      onClick={() => onView(d)}
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0" />
                      <span>View</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={detailed ? "outline" : "default"}
                      className="h-8 flex-1 min-w-[90px] gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                      onClick={() => onDownload(d)}
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      <span>Download</span>
                    </Button>
                    {detailed && onReverify && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 flex-1 min-w-[85px] gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                        disabled={busy}
                        onClick={() => onReverify(d)}
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>Reverify</span>
                      </Button>
                    )}
                  </div>
                  {detailed && expanded && (
                    <div className="mt-3.5 space-y-2.5 border-t border-border/60 pt-3">
                      {d.verification_result?.summary && (
                        <div className="rounded-lg bg-muted/40 p-2.5 text-xs leading-relaxed text-muted-foreground">
                          {d.verification_result.summary}
                        </div>
                      )}
                      {onOverride && d.verification_status === "DISCREPANCY_FOUND" && (
                        <div className="pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="w-full h-8 text-xs font-medium border-primary/40 text-primary hover:bg-primary/10 cursor-pointer"
                            disabled={busy}
                            onClick={() => onOverride(d)}
                          >
                            <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Resolve Discrepancy (HR
                            Override)
                          </Button>
                        </div>
                      )}
                      {checks.length === 0 ? (
                        <p className="text-xs italic text-muted-foreground py-1">
                          No field-by-field comparison available for this document yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {checks.map(([key, check]) => (
                            <DocVerificationCheckRow key={key} labelKey={key} check={check} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          {!loading && docs.length === 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground sm:col-span-1 xl:col-span-3">
              <Info className="h-4 w-4 shrink-0" /> No verification documents uploaded yet.
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Compact verification rows (Review-dialog variant of the mockup). */
function ScreeningSupportDocsList({
  docs,
  loading,
  reverifyingId,
  onView,
  onDownload,
  onReverify,
}: {
  docs: ApiApplicantDocument[];
  loading: boolean;
  reverifyingId: string | null;
  onView: (d: ApiApplicantDocument) => void;
  onDownload: (d: ApiApplicantDocument) => void;
  onReverify: (d: ApiApplicantDocument) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold">
          <ShieldCheck className="h-4.5 w-4.5 text-primary" /> Supporting Document Verification
        </h3>
        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground">
          {docs.length} document{docs.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="mt-3 flex-1 space-y-3">
        {loading && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading supporting documents…
          </p>
        )}
        {!loading && docs.length === 0 && (
          <p className="flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
            <Info className="h-4 w-4 shrink-0" /> No verification documents uploaded yet.
          </p>
        )}
        {!loading &&
          docs.map((d) => {
            const id = String(d.applicant_document_id);
            const expanded = expandedId === id;
            const checks = Object.entries(d.verification_result?.checks ?? {});
            const busy = reverifyingId === id;
            return (
              <div key={id} className="rounded-lg border border-border/70">
                <div className="flex items-center gap-2.5 px-3 pt-2.5">
                  <ScreeningDocIcon docType={d.doc_type} label={screeningDocCaption(d.doc_type)} />
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setExpandedId(expanded ? null : id)}
                    aria-expanded={expanded}
                    title={d.title || d.original_name || undefined}
                  >
                    <span className="block truncate text-xs font-semibold">
                      {d.title || d.original_name || `Document #${d.applicant_document_id}`}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {screeningDocCaption(d.doc_type)} · {d.doc_type}
                    </span>
                  </button>
                  <span
                    className="flex h-7 w-6 shrink-0 items-center justify-center text-muted-foreground"
                    aria-hidden="true"
                  >
                    {expanded ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </span>
                </div>
                <div className="px-3 pt-1.5">
                  <ScreeningDocStatusPill status={d.verification_status} />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 px-3 py-2.5 border-t border-border/60">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1 min-w-[70px] gap-1 px-2 text-xs font-medium cursor-pointer"
                    onClick={() => onView(d)}
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" /> View
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1 min-w-[85px] gap-1 px-2 text-xs font-medium cursor-pointer"
                    onClick={() => onDownload(d)}
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" /> Download
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 flex-1 min-w-[85px] gap-1 px-2 text-xs font-medium cursor-pointer"
                    disabled={busy}
                    onClick={() => onReverify(d)}
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    )}
                    Reverify
                  </Button>
                </div>
                {expanded && (
                  <div className="space-y-2 border-t border-border/60 px-3 py-3">
                    {d.verification_result?.summary && (
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {d.verification_result.summary}
                      </p>
                    )}
                    {checks.length === 0 ? (
                      <p className="text-xs italic text-muted-foreground">
                        No field-by-field comparison available for this document yet.
                      </p>
                    ) : (
                      checks.map(([key, check]) => (
                        <DocVerificationCheckRow key={key} labelKey={key} check={check} />
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}

type ScreeningRefType = ApiScreeningReference["data_type"];

const SCREENING_TYPE_META: Record<ScreeningRefType, { label: string; className: string }> = {
  skill: {
    label: "Skill",
    className:
      "border-primary/30 bg-primary/10 text-primary dark:border-primary/40 dark:bg-primary/20",
  },
  job_role: {
    label: "Job Role",
    className:
      "border-warning/30 bg-warning/10 text-warning dark:border-warning/40 dark:bg-warning/20",
  },
  certification: {
    label: "Certificate",
    className:
      "border-success/30 bg-success/10 text-success dark:border-success/40 dark:bg-success/20",
  },
  education: {
    label: "Education",
    className:
      "border-caution/30 bg-caution/10 text-caution dark:border-caution/40 dark:bg-caution/20",
  },
  experience: {
    label: "Experience",
    className: "border-border bg-muted text-foreground",
  },
};

/** Section order in Reference Data & Aliases — each entity type gets its own
 *  block so Education, Certificates, Skills, Job Roles and Experience are
 *  managed separately. */
const SCREENING_TYPE_ORDER: ScreeningRefType[] = [
  "education",
  "certification",
  "skill",
  "job_role",
  "experience",
];

const SCREENING_TYPE_OPTIONS = SCREENING_TYPE_ORDER.map(
  (value) =>
    [value, SCREENING_TYPE_META[value]] as [ScreeningRefType, { label: string; className: string }],
);

/**
 * Admin CRUD over the DB-managed spaCy screening reference data
 * (`screening_reference_data`). Entries here decide which extracted skills,
 * job roles and certifications are classified RECOGNIZED vs UNRECOGNIZED by
 * the NLP service; changes take effect on the next screening run.
 */
export function ScreeningReferenceManager() {
  const [rows, setRows] = useState<ApiScreeningReference[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ScreeningRefType>("all");

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ApiScreeningReference | null>(null);
  const [form, setForm] = useState<{
    data_type: ScreeningRefType;
    canonical_value: string;
    aliases: string;
  }>({ data_type: "skill", canonical_value: "", aliases: "" });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ApiScreeningReference | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await screeningApi.referenceData.list();
      setRows(res.data ?? []);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load reference data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Entries grouped per entity type — each type renders its own section, so
   *  education, certificates, skills, job roles and experience stay separate. */
  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups: Record<ScreeningRefType, ApiScreeningReference[]> = {
      education: [],
      certification: [],
      skill: [],
      job_role: [],
      experience: [],
    };
    for (const r of rows) {
      if (
        q &&
        !`${r.canonical_value} ${(r.aliases_json ?? []).join(" ")}`.toLowerCase().includes(q)
      ) {
        continue;
      }
      groups[r.data_type] = [...(groups[r.data_type] ?? []), r];
    }
    return groups;
  }, [rows, search]);

  const counts = useMemo(
    () => ({
      skill: rows.filter((r) => r.data_type === "skill").length,
      job_role: rows.filter((r) => r.data_type === "job_role").length,
      certification: rows.filter((r) => r.data_type === "certification").length,
      education: rows.filter((r) => r.data_type === "education").length,
      experience: rows.filter((r) => r.data_type === "experience").length,
      active: rows.filter((r) => r.active).length,
    }),
    [rows],
  );

  const openCreate = () => {
    setEditing(null);
    setForm({ data_type: "skill", canonical_value: "", aliases: "" });
    setEditorOpen(true);
  };

  /** "Add" inside an entity-type section — opens the editor pre-set to it. */
  const openCreateFor = (type: ScreeningRefType) => {
    setEditing(null);
    setForm({ data_type: type, canonical_value: "", aliases: "" });
    setEditorOpen(true);
  };

  const openEdit = (row: ApiScreeningReference) => {
    setEditing(row);
    setForm({
      data_type: row.data_type,
      canonical_value: row.canonical_value,
      aliases: (row.aliases_json ?? []).join(", "),
    });
    setEditorOpen(true);
  };

  const looksLikeEducation = (v: string) =>
    /\b(bachelor|master|doctorate|ph\.?d|mba|college|university|high school|vocational|tesda|associate|diploma|degree|b\.?s\.?|b\.?a\.?|bshm|bsba|tourism|hospitality management)\b/i.test(
      v,
    );

  const save = async () => {
    const value = form.canonical_value.trim();
    if (!value) {
      toast.error("Enter a canonical value.");
      return;
    }
    if (!editing && form.data_type === "skill" && looksLikeEducation(value)) {
      toast.error("That looks like an education entry.", {
        description:
          "Change Type to Education before saving — degrees saved as Skill show under Skills and leave Education empty.",
      });
      setForm((f) => ({ ...f, data_type: "education" }));
      return;
    }
    const payload = {
      data_type: form.data_type,
      canonical_value: value,
      aliases_json: form.aliases
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
    };
    setSaving(true);
    try {
      if (editing) {
        await screeningApi.referenceData.update(editing.ref_id, payload);
        toast.success(`Updated "${value}"`, {
          description: "Future screenings will use this entry immediately.",
        });
      } else {
        await screeningApi.referenceData.create(payload);
        toast.success(`Added "${value}" to the screening vocabulary`);
      }
      setEditorOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the reference entry.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: ApiScreeningReference) => {
    setBusyId(row.ref_id);
    try {
      await screeningApi.referenceData.toggleActive(row.ref_id);
      toast.success(
        row.active
          ? `"${row.canonical_value}" deactivated — excluded from future screenings`
          : `"${row.canonical_value}" activated`,
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update the entry.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.ref_id);
    try {
      await screeningApi.referenceData.remove(deleteTarget.ref_id);
      toast.success(`Deleted "${deleteTarget.canonical_value}"`);
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete the entry.");
    } finally {
      setBusyId(null);
    }
  };

  const [bulkSaving, setBulkSaving] = useState(false);

  /** Downloads a CSV sample showing the expected bulk-upload format. */
  const downloadBulkSample = () => {
    downloadTextFile(
      "screening-reference-sample.csv",
      [
        "# Screening reference bulk upload — one entry per line.",
        "# Format: data_type,canonical_value,alias1|alias2|alias3",
        "# data_type is one of: education, certification, skill, job_role, experience",
        "education,Bachelor of Science in Hospitality Management,BSHM|BS Hospitality Management",
        "certification,TESDA Housekeeping NC II,Housekeeping NC2|HK NC II",
        "skill,Guest Relations,Guest Relation|Guest Services",
        "job_role,Front Desk Receptionist,Front Office Agent|Receptionist",
        "experience,Front Office,5 years front desk|Hotel front desk experience",
      ].join("\n"),
    );
    toast.success("Sample bulk-upload file downloaded");
  };

  /** Parses a CSV / TXT bulk file into reference-entry payloads. Lines starting
   *  with "#" are treated as comments. */
  const parseBulkFile = (text: string): ScreeningReferencePayload[] => {
    const payloads: ScreeningReferencePayload[] = [];
    text.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const [rawType, rawValue, rawAliases] = trimmed.split(",");
      const type = (rawType ?? "").trim().toLowerCase().replace(/\s+/g, "_") as ScreeningRefType;
      const value = (rawValue ?? "").trim();
      if (!value || !SCREENING_TYPE_ORDER.includes(type)) return;
      payloads.push({
        data_type: type,
        canonical_value: value,
        aliases_json: (rawAliases ?? "")
          .split("|")
          .map((a) => a.trim())
          .filter(Boolean),
      });
    });
    return payloads;
  };

  /** Bulk-uploads every parsed row into the screening vocabulary. */
  const handleBulkUpload = async (file: File | null | undefined) => {
    if (!file) return;
    setBulkSaving(true);
    try {
      const payloads = parseBulkFile(await file.text());
      if (payloads.length === 0) {
        toast.error("No valid rows found in the file.", {
          description:
            "Expected per line: data_type,canonical_value,alias1|alias2 — download the sample for the exact format.",
        });
        return;
      }
      let created = 0;
      let skipped = 0;
      for (const payload of payloads) {
        try {
          await screeningApi.referenceData.create(payload);
          created += 1;
        } catch {
          skipped += 1;
        }
      }
      toast.success(
        `${created} entr${created === 1 ? "y" : "ies"} added to the screening vocabulary`,
        skipped > 0
          ? { description: `${skipped} row(s) skipped (duplicate or invalid).` }
          : undefined,
      );
      setEditorOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the bulk file.");
    } finally {
      setBulkSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Words screening recognizes in resumes — grouped by type. Tap a type to filter the list.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search value or alias…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-8"
          />
        </div>
        <Button size="sm" className="h-9 shrink-0 cursor-pointer" onClick={openCreate}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add entry
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { value: "all", label: "All", count: rows.length },
            { value: "education", label: "Education", count: counts.education },
            { value: "certification", label: "Certificates", count: counts.certification },
            { value: "skill", label: "Skills", count: counts.skill },
            { value: "job_role", label: "Job Roles", count: counts.job_role },
            { value: "experience", label: "Experience", count: counts.experience },
          ] as const
        ).map((chip) => (
          <button
            key={chip.value}
            type="button"
            onClick={() => setTypeFilter(chip.value)}
            aria-pressed={typeFilter === chip.value}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              typeFilter === chip.value
                ? "border-primary bg-primary-strong text-primary-foreground"
                : "border-border bg-muted/30 text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {chip.label}: {chip.count}
          </button>
        ))}
        <span className="text-xs text-muted-foreground">{counts.active} active</span>
      </div>
      <details
          className="rounded-xl border border-dashed bg-muted/30 px-4 py-3 transition-colors"
          onDragOver={(e) => {
            e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            void handleBulkUpload(e.dataTransfer.files?.[0]);
          }}
        >
          <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-medium">
            <Upload className="h-3.5 w-3.5" /> Bulk upload entries
            {bulkSaving && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
            )}
          </summary>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input
              type="file"
              accept=".csv,.txt"
              disabled={bulkSaving}
              className="h-9 w-full cursor-pointer text-xs sm:w-52"
              onChange={(e) => {
                void handleBulkUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 cursor-pointer"
              disabled={bulkSaving}
              onClick={downloadBulkSample}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Download sample
            </Button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            One entry per line:{" "}
            <code className="rounded bg-muted px-1">
              data_type,canonical_value,alias1|alias2
            </code>
            . Types: education, certification, skill, job_role, experience.
          </p>
        </details>

      {loadError ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-sm text-destructive">
          {loadError}
          <Button size="sm" variant="outline" className="ml-3" onClick={load}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="max-h-[24rem] overflow-y-auto rounded-xl border border-border">
          <Table className="text-[13px] [&_td]:py-3 [&_th]:py-3">
            <TableHeader className="sticky top-0 bg-card">
              <TableRow>
                <TableHead>Main term</TableHead>
                <TableHead>Also called (aliases)</TableHead>
                <TableHead className="w-16">Active</TableHead>
                <TableHead className="w-24 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRowsSkeleton cols={4} rows={5} />
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    No reference entries yet — add one above.
                  </TableCell>
                </TableRow>
              ) : (
                SCREENING_TYPE_ORDER.flatMap((type) => {
                  if (typeFilter !== "all" && type !== typeFilter) return [];
                  const meta = SCREENING_TYPE_META[type];
                  const entries = grouped[type] ?? [];
                  if (entries.length === 0 && search.trim()) return [];
                  return [
                    <TableRow key={`section-${type}`} className="bg-muted/50 hover:bg-muted/50">
                      <TableCell colSpan={4} className="py-2.5">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-2">
                            <Badge variant="outline" className={meta.className}>
                              {meta.label}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {entries.length} entr{entries.length === 1 ? "y" : "ies"}
                            </span>
                          </span>
                          <button
                            type="button"
                            className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                            onClick={() => openCreateFor(type)}
                          >
                            + Add {meta.label}
                          </button>
                        </span>
                      </TableCell>
                    </TableRow>,
                    ...entries.map((row) => (
                      <TableRow key={row.ref_id}>
                        <TableCell className="text-sm font-medium">{row.canonical_value}</TableCell>
                        <TableCell>
                          <div className="flex max-w-md flex-wrap gap-1">
                            {(row.aliases_json ?? []).length > 0 ? (
                              (row.aliases_json ?? []).map((alias) => (
                                <Badge key={alias} variant="secondary" className="text-[11px]">
                                  {alias}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={row.active}
                            disabled={busyId === row.ref_id}
                            onCheckedChange={() => toggleActive(row)}
                            aria-label={`Toggle ${row.canonical_value}`}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              onClick={() => openEdit(row)}
                              aria-label={`Edit ${row.canonical_value}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-destructive"
                              onClick={() => setDeleteTarget(row)}
                              aria-label={`Delete ${row.canonical_value}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )),
                  ];
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* ADD / EDIT DIALOG */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Reference Entry" : "Add Reference Entry"}</DialogTitle>
            <DialogDescription>
              What screening reads in a resume. Aliases map other spellings to the same entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Type</Label>
                <Select
                  value={form.data_type}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, data_type: v as ScreeningRefType }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SCREENING_TYPE_OPTIONS.map(([value, meta]) => (
                      <SelectItem key={value} value={value}>
                        {meta.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Main term</Label>
                <Input
                  placeholder={
                    form.data_type === "job_role" ? "e.g. Front Desk Officer" : "e.g. POS Systems"
                  }
                  value={form.canonical_value}
                  onChange={(e) => setForm((f) => ({ ...f, canonical_value: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Also called (aliases)</Label>
              <p className="text-[11px] text-muted-foreground">
                Other spellings of the same term, comma separated.
              </p>
              <Textarea
                rows={2}
                placeholder={
                  form.data_type === "skill"
                    ? "e.g. Point of Sale, POS, Cash Register System"
                    : "e.g. Food Server, Server Staff"
                }
                value={form.aliases}
                onChange={(e) => setForm((f) => ({ ...f, aliases: e.target.value }))}
              />
            </div>

          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? "Save changes" : "Add entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DELETE CONFIRMATION */}
      <Dialog open={deleteTarget !== null} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete reference entry?</DialogTitle>
            <DialogDescription>
              "{deleteTarget?.canonical_value}" will be removed from the screening vocabulary.
              Resumes already screened keep their results.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={busyId !== null}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={busyId !== null}>
              {busyId !== null && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export type AssessmentRunnerQuestion = {
  title: string;
  scenario: string;
  options: string[];
  correctIndex: number;
  points: number;
};

/** Countdown budget for the assessment test runner (10 minutes). */
export const ASSESSMENT_TEST_DURATION_SECONDS = 10 * 60;

/* ------------------------------------------------------------------ */
/* Supporting Document Verification — inline section of the applicant  */
/* review dialog. Compares uploaded COE / Certificate / Credential     */
/* files against the applicant's resume claims (additive section; the  */
/* existing screening UI is untouched).                                */
/* ------------------------------------------------------------------ */

const docVerificationCheckLabels: Record<string, string> = {
  company: "Company",
  position: "Position",
  start_date: "Start Date",
  end_date: "End Date",
  degree: "Degree / Program",
  institution: "Institution",
  certification: "Certification",
  issuer: "Issuing Organization",
};

function DocVerificationCheckRow({
  labelKey,
  check,
}: {
  labelKey: string;
  check: ApiDocumentVerificationCheck;
}) {
  return (
    <div className="rounded-md border border-border/60 bg-card p-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {docVerificationCheckLabels[labelKey] ?? labelKey}
      </p>
      <div className="mt-1 space-y-0.5 text-xs">
        <p>
          <span className="text-muted-foreground">Resume: </span>
          {check.resume_value ?? "—"}
        </p>
        <p>
          <span className="text-muted-foreground">Document: </span>
          {check.document_value ?? "—"}
        </p>
        <p
          className={cn(
            "flex items-center gap-1 font-semibold",
            check.result === "MATCH" && "text-emerald-600 dark:text-emerald-400",
            check.result === "MISMATCH" && "text-amber-600 dark:text-amber-400",
            check.result === "UNABLE_TO_EXTRACT" && "text-muted-foreground",
          )}
        >
          {check.result === "MATCH" && <CheckCircle2 className="h-3.5 w-3.5" />}
          {check.result === "MISMATCH" && <AlertTriangle className="h-3.5 w-3.5" />}
          {check.result === "UNABLE_TO_EXTRACT" && <Info className="h-3.5 w-3.5" />}
          {check.result === "MATCH"
            ? `MATCH${
                check.match_method === "canonical_alias"
                  ? " (canonical alias)"
                  : check.match_method === "fuzzy"
                    ? " (fuzzy)"
                    : check.match_method === "date_tolerance"
                      ? " (same period)"
                      : ""
              }`
            : check.result === "MISMATCH"
              ? "MISMATCH"
              : "CAN'T COMPARE"}
        </p>
        {check.note && <p className="text-[11px] italic text-muted-foreground">{check.note}</p>}
        {check.compared_resume_entry && check.compared_resume_entry.total_entries > 1 && (
          <p className="text-[11px] italic text-muted-foreground">
            Compared against work entry {(check.compared_resume_entry.entry_index ?? 0) + 1} of{" "}
            {check.compared_resume_entry.total_entries}
            {check.compared_resume_entry.job_title || check.compared_resume_entry.company
              ? ` (${[check.compared_resume_entry.job_title, check.compared_resume_entry.company].filter(Boolean).join(" · ")})`
              : ""}
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Resume vs Supporting Documents — professional category matching for */
/* the Review dialog top row (3rd column). New method: instead of a    */
/* flat field list, results are grouped into the four sections HR      */
/* actually reviews — Identity, Work experience, Education, and        */
/* Certifications — each with its own verdict. Plain business language */
/* only (Confirmed / Check needed / No paper); the full paper-by-paper */
/* proof grid lives below, before Screening Details.                   */
/* ------------------------------------------------------------------ */

type MatchSectionStatus = "confirmed" | "needs-review" | "not-checked";

interface MatchEvidence {
  label: string;
  resume: string | null;
  papers: string | null;
  status: MatchSectionStatus;
  source?: string | undefined;
}

interface MatchSection {
  key: "identity" | "work" | "education" | "certification";
  title: string;
  hint: string;
  status: MatchSectionStatus;
  fields: MatchEvidence[];
  papersCount: number;
}

function normName(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function namesAgree(resumeName: string | null, docNames: string[]): string | null {
  const resume = normName(resumeName);
  if (!resume) return null;
  const resumeTokens = new Set(resume.split(" ").filter((t) => t.length > 1));
  for (const raw of docNames) {
    const doc = normName(raw);
    if (!doc) continue;
    if (doc === resume) return raw;
    if (doc.includes(resume) || resume.includes(doc)) return raw;
    const docTokens = new Set(doc.split(" ").filter((t) => t.length > 1));
    if (resumeTokens.size === 0 || docTokens.size === 0) continue;
    let overlap = 0;
    resumeTokens.forEach((t) => {
      if (docTokens.has(t)) overlap += 1;
    });
    const ratio = overlap / Math.max(resumeTokens.size, docTokens.size);
    if (ratio >= 0.6) return raw;
  }
  return null;
}

/** Words that never appear in a real person name — company, venue, role and
 *  document vocabulary. Any value containing one is an extraction error
 *  (hotel name, job title, certificate fragment), not someone's name. */
const NON_NAME_WORDS = new Set([
  "hotel",
  "hotels",
  "suite",
  "suites",
  "resort",
  "resorts",
  "inn",
  "lodge",
  "motel",
  "plaza",
  "manor",
  "casino",
  "convention",
  "center",
  "centre",
  "club",
  "resto",
  "restaurant",
  "restaurants",
  "cafe",
  "catering",
  "banquet",
  "banquets",
  "event",
  "events",
  "gala",
  "galas",
  "travel",
  "tours",
  "agency",
  "company",
  "corp",
  "corporation",
  "incorporated",
  "inc",
  "ltd",
  "limited",
  "group",
  "holdings",
  "enterprise",
  "enterprises",
  "services",
  "service",
  "management",
  "operations",
  "hospitality",
  "standards",
  "standard",
  "rating",
  "ratings",
  "development",
  "authority",
  "commission",
  "board",
  "department",
  "institute",
  "academy",
  "school",
  "college",
  "university",
  "tesda",
  "training",
  "adb",
  "beo",
  "execution",
  "timing",
  "certificate",
  "certificates",
  "certification",
  "completion",
  "supervisor",
  "manager",
  "chef",
  "cook",
  "attendant",
  "agent",
  "officer",
  "coordinator",
  "receptionist",
  "receptionists",
  "bartender",
  "barista",
  "housekeeper",
  "housekeeping",
  "waiter",
  "waitress",
  "steward",
  "cashier",
  "clerk",
  "technician",
  "executive",
  "director",
  "assistant",
  "associate",
  "leader",
  "member",
  "staff",
  "crew",
  "team",
]);

/** Name particles that are legitimately part of Filipino / Spanish names. */
const NAME_PARTICLES = new Set([
  "de",
  "la",
  "del",
  "dela",
  "san",
  "santa",
  "sto",
  "st",
  "van",
  "von",
  "di",
  "da",
  "bin",
  "ibn",
]);

/**
 * Rejects strings that cannot be a person name: skill phrases
 * ("BEO Execution & Timing"), hotel fragments ("GRAND CREST ADB"), job
 * titles, certificate boilerplate. Comparing those would produce a scary
 * false "Different" — instead the panel honestly reports "Can't confirm".
 */
function isPlausiblePersonName(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const raw = value.trim();
  if (!raw) return false;
  if (/[0-9@&/|\\<>*#+=$%]/.test(raw)) return false;
  const tokens = raw.split(/\s+/);
  if (tokens.length < 2 || tokens.length > 4) return false;
  for (const token of tokens) {
    const lettersOnly = token.replace(/[.'’`-]/g, "");
    if (!lettersOnly || !/^[A-Za-zÑñÁáÉéÍíÓóÚúÜü]+$/.test(lettersOnly)) return false;
    const low = lettersOnly.toLowerCase();
    if (NAME_PARTICLES.has(low)) continue;
    if (NON_NAME_WORDS.has(low)) return false;
  }
  return true;
}

function checkStatus(result: unknown): MatchSectionStatus {
  if (result === "MATCH") return "confirmed";
  if (result === "MISMATCH") return "needs-review";
  return "not-checked";
}

function worstStatus(statuses: MatchSectionStatus[]): MatchSectionStatus {
  if (statuses.includes("needs-review")) return "needs-review";
  if (statuses.includes("confirmed")) return "confirmed";
  return "not-checked";
}

function pickCheck(
  docs: ApiApplicantDocument[],
  key: string,
  targetDocTypes?: string[],
): { check: ApiDocumentVerificationCheck; doc: ApiApplicantDocument } | null {
  const filteredDocs =
    targetDocTypes && targetDocTypes.length > 0
      ? docs.filter((d) => !d.doc_type || targetDocTypes.includes(d.doc_type))
      : docs;
  const samples: { check: ApiDocumentVerificationCheck; doc: ApiApplicantDocument }[] = [];
  (filteredDocs.length > 0 ? filteredDocs : docs).forEach((doc) => {
    const check = doc.verification_result?.checks?.[key];
    if (check) samples.push({ check, doc });
  });
  if (samples.length === 0) return null;
  // Verification semantics: a genuine discrepancy in ANY paper must surface
  // for HR review — a match elsewhere must never hide it. (E.g. the current-
  // employer COE matches while the previous-employer COE exposes a 3-month
  // start-date gap; showing only the match would certify a false history.)
  // UNABLE_TO_EXTRACT samples rank last: "can't compare" never overrides a
  // real verdict in either direction.
  return (
    samples.find((s) => s.check.result === "MISMATCH") ??
    samples.find((s) => s.check.result === "MATCH") ??
    samples[0]!
  );
}

/** "Compared against work entry 2 of 3" — traces a COE verdict back to the
 *  exact resume stint the paper was measured against. */
function comparedEntrySource(check: ApiDocumentVerificationCheck | undefined): string | undefined {
  const entry = check?.compared_resume_entry;
  if (!entry || entry.total_entries < 1) return undefined;
  const position =
    entry.entry_index !== null && entry.entry_index !== undefined
      ? `entry ${(entry.entry_index ?? 0) + 1} of ${entry.total_entries}`
      : `1 of ${entry.total_entries} ${entry.total_entries === 1 ? "entry" : "entries"}`;
  const what = [entry.job_title, entry.company].filter(Boolean).join(" · ");
  return `Compared against work ${position}${what ? ` (${what})` : ""}`;
}

export function ScreeningResumeDocsMatchDetail({
  docs,
  loading,
  resumeName,
  resumeEducation,
  resumeCertifications,
}: {
  docs: ApiApplicantDocument[];
  loading: boolean;
  resumeName?: string | null;
  resumeEducation?: string[];
  resumeCertifications?: string[];
}) {
  const sections: MatchSection[] = (() => {
    // — Identity: does the name on the papers match the resume name? —
    // Non-name strings on either side (skill phrases, hotel fragments, job
    // titles picked up by the extractor) are refused instead of compared,
    // so extraction noise reports "Can't confirm" rather than "Different".
    const docNames = docs
      .map((d) => (d.extracted_profile as Record<string, unknown> | null)?.["name"])
      .filter((n): n is string => typeof n === "string" && n.trim().length > 0);
    const plausibleDocNames = docNames.filter(isPlausiblePersonName);
    const resumePlausible = isPlausiblePersonName(resumeName);
    const nameHit = resumePlausible ? namesAgree(resumeName ?? null, plausibleDocNames) : null;
    const identityCheckable = resumePlausible && plausibleDocNames.length > 0;
    const identity: MatchSection = {
      key: "identity",
      title: "Identity",
      hint: "Name on papers vs resume",
      papersCount: docNames.length,
      status:
        docs.length === 0 || !identityCheckable
          ? "not-checked"
          : nameHit
            ? "confirmed"
            : "needs-review",
      fields: [
        {
          label: "Full name",
          resume: resumeName ?? null,
          papers: docNames.length > 0 ? (nameHit ?? plausibleDocNames[0] ?? docNames[0]!) : null,
          status:
            docs.length === 0 || !identityCheckable
              ? "not-checked"
              : nameHit
                ? "confirmed"
                : "needs-review",
          source:
            plausibleDocNames.length > 1
              ? `Seen in ${plausibleDocNames.length} papers`
              : plausibleDocNames.length === 1
                ? "Seen in 1 paper"
                : docNames.length > 0
                  ? "Name on papers unclear — check by hand"
                  : undefined,
        },
      ],
    };

    // — Work experience (COE papers): employer + title + dates —
    const company = pickCheck(docs, "company", ["COE"]);
    const position = pickCheck(docs, "position", ["COE"]);
    const start = pickCheck(docs, "start_date", ["COE"]);
    const end = pickCheck(docs, "end_date", ["COE"]);
    const dateStatuses = [start, end]
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map((x) => checkStatus(x.check.result));
    const dateResume = start?.check.resume_value ?? end?.check.resume_value ?? null;
    const datePapers = start?.check.document_value ?? end?.check.document_value ?? null;
    const workFields: MatchEvidence[] = [];
    if (company)
      workFields.push({
        label: "Employer",
        resume: company.check.resume_value,
        papers: company.check.document_value,
        status: checkStatus(company.check.result),
        source: comparedEntrySource(company.check),
      });
    if (position)
      workFields.push({
        label: "Job title",
        resume: position.check.resume_value,
        papers: position.check.document_value,
        status: checkStatus(position.check.result),
        source: comparedEntrySource(position.check),
      });
    if (start || end) {
      const dateNote = start?.check.note ?? end?.check.note ?? undefined;
      const entrySource = comparedEntrySource(start?.check ?? end?.check);
      workFields.push({
        label: "Employment dates",
        resume: dateResume,
        papers: datePapers,
        status: worstStatus(dateStatuses),
        source: [entrySource, dateNote].filter(Boolean).join(" — ") || undefined,
      });
    }
    const workDocs = new Set(
      docs
        .filter((d) => d.doc_type === "COE" || d.verification_result?.checks?.["company"])
        .map((d) => d.applicant_document_id),
    ).size;
    const work: MatchSection = {
      key: "work",
      title: "Work experience",
      hint: "Employer, title and dates",
      papersCount: workDocs,
      status:
        workFields.length === 0 ? "not-checked" : worstStatus(workFields.map((f) => f.status)),
      fields: workFields,
    };

    // — Education (certificate papers): degree + school —
    const degree = pickCheck(docs, "degree", ["Certificate", "Credential"]);
    const institution = pickCheck(docs, "institution", ["Certificate", "Credential"]);
    const eduFields: MatchEvidence[] = [];
    if (degree)
      eduFields.push({
        label: "Degree / program",
        resume: degree.check.resume_value ?? resumeEducation?.[0] ?? null,
        papers: degree.check.document_value,
        status: checkStatus(degree.check.result),
      });
    if (institution)
      eduFields.push({
        label: "School",
        resume: institution.check.resume_value,
        papers: institution.check.document_value,
        status: checkStatus(institution.check.result),
      });
    const eduDocs = new Set(
      docs
        .filter(
          (d) =>
            (d.doc_type === "Certificate" || d.doc_type === "Credential") &&
            d.verification_result?.checks?.["degree"],
        )
        .map((d) => d.applicant_document_id),
    ).size;
    const education: MatchSection = {
      key: "education",
      title: "Education",
      hint: "Degree and school",
      papersCount: eduDocs,
      status: eduFields.length === 0 ? "not-checked" : worstStatus(eduFields.map((f) => f.status)),
      fields: eduFields,
    };

    // — Certifications (credential papers): licence + issuer —
    const cert = pickCheck(docs, "certification", ["Credential", "Certificate"]);
    const issuer = pickCheck(docs, "issuer", ["Credential", "Certificate"]);
    const certFields: MatchEvidence[] = [];
    if (cert)
      certFields.push({
        label: "Certificate / licence",
        resume: cert.check.resume_value ?? resumeCertifications?.[0] ?? null,
        papers: cert.check.document_value,
        status: checkStatus(cert.check.result),
      });
    if (issuer)
      certFields.push({
        label: "Issued by",
        resume: issuer.check.resume_value,
        papers: issuer.check.document_value,
        status: checkStatus(issuer.check.result),
      });
    const certDocs = new Set(
      docs
        .filter(
          (d) =>
            (d.doc_type === "Credential" || d.doc_type === "Certificate") &&
            d.verification_result?.checks?.["certification"],
        )
        .map((d) => d.applicant_document_id),
    ).size;
    const certification: MatchSection = {
      key: "certification",
      title: "Certifications",
      hint: "Licences and issuer",
      papersCount: certDocs,
      status:
        certFields.length === 0 ? "not-checked" : worstStatus(certFields.map((f) => f.status)),
      fields: certFields,
    };

    return [identity, work, education, certification];
  })();

  const confirmed = sections.filter((s) => s.status === "confirmed").length;
  const needsReview = sections.filter((s) => s.status === "needs-review").length;
  const checked = sections.filter((s) => s.status !== "not-checked").length;
  const pct = Math.round((confirmed / sections.length) * 100);

  /** Papers exist but the NLP comparison never ran (e.g. documents uploaded
   *  before the resume was screened). Saying "partially confirmed" here would
   *  imply a verdict that does not exist yet. */
  const allPending =
    docs.length > 0 &&
    docs.every((d) => {
      const status = (d.verification_status ?? "").toUpperCase();
      return status === "" || status === "PENDING" || status === "PROCESSING";
    });

  const overall =
    docs.length === 0
      ? { label: "No papers yet", className: "border-border bg-secondary text-muted-foreground" }
      : allPending
        ? {
            label: "Comparison pending",
            className: "border-border bg-secondary text-muted-foreground",
          }
        : needsReview > 0
          ? {
              label: "Needs your review",
              className: "border-warning/30 bg-warning/10 text-warning-foreground",
            }
          : checked === sections.length && confirmed === sections.length
            ? { label: "All confirmed", className: "border-success/25 bg-success/10 text-success" }
            : {
                label: "Partially confirmed",
                className: "border-primary/25 bg-primary/10 text-primary",
              };

  const sectionMeta: Record<MatchSection["key"], { icon: React.ReactNode; empty: string }> = {
    identity: {
      icon: <User className="h-3.5 w-3.5 text-primary" />,
      empty: "No name could be read from the papers yet.",
    },
    work: {
      icon: <Briefcase className="h-3.5 w-3.5 text-primary" />,
      empty: "No employment paper (COE) uploaded.",
    },
    education: {
      icon: <GraduationCap className="h-3.5 w-3.5 text-primary" />,
      empty: "No education certificate uploaded.",
    },
    certification: {
      icon: <Award className="h-3.5 w-3.5 text-primary" />,
      empty: "No licence / credential uploaded.",
    },
  };

  const statusPill = (status: MatchSectionStatus, hasPapers = false) =>
    status === "confirmed" ? (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/25 bg-success/10 px-1.5 py-px text-[11px] font-semibold text-success">
        <CheckCircle2 className="h-2.5 w-2.5" /> Confirmed
      </span>
    ) : status === "needs-review" ? (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-1.5 py-px text-[11px] font-semibold text-warning-foreground">
        <AlertTriangle className="h-2.5 w-2.5" /> Check needed
      </span>
    ) : (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-1.5 py-px text-[11px] font-semibold text-muted-foreground">
        <Info className="h-2.5 w-2.5" /> {hasPapers ? "Can't confirm" : "No paper"}
      </span>
    );

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-base font-semibold">
          <ShieldCheck className="h-4.5 w-4.5 text-primary" /> Resume vs Documents Match
        </h3>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
            overall.className,
          )}
        >
          {overall.label}
        </span>
      </div>
      {loading ? (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking papers…
        </p>
      ) : docs.length === 0 ? (
        <p className="mt-3 flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
          <Info className="h-4 w-4 shrink-0" /> No proof papers uploaded yet.
        </p>
      ) : allPending ? (
        <p className="mt-3 flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
          <Clock className="h-4 w-4 shrink-0" /> Papers uploaded, not compared yet. Use Re-verify on
          the document.
        </p>
      ) : (
        <>
          <p className="mt-3 text-xs font-semibold">
            {confirmed} of {sections.length} sections confirmed
            {needsReview > 0 && (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {needsReview} need{needsReview === 1 ? "s" : ""} your review
              </span>
            )}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-0.5">
            {sections.map((section) => (
              <section key={section.key} className="rounded-lg border border-border/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    {sectionMeta[section.key].icon} {section.title}
                  </p>
                  {statusPill(section.status, section.papersCount > 0)}
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {section.hint}
                  {section.papersCount > 0 && (
                    <>
                      {" "}
                      · checked in {section.papersCount} paper
                      {section.papersCount === 1 ? "" : "s"}
                    </>
                  )}
                </p>
                {section.fields.length === 0 ? (
                  <p className="mt-2 text-xs italic text-muted-foreground">
                    {sectionMeta[section.key].empty}
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {section.fields.map((field) => (
                      <li
                        key={field.label}
                        className="rounded-md bg-muted/40 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{field.label}</span>
                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold",
                              field.status === "confirmed" && "text-success",
                              field.status === "needs-review" && "text-warning-foreground",
                              field.status === "not-checked" && "text-muted-foreground",
                            )}
                          >
                            {field.status === "confirmed" ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : field.status === "needs-review" ? (
                              <AlertTriangle className="h-3 w-3" />
                            ) : (
                              <Info className="h-3 w-3" />
                            )}
                            {field.status === "confirmed"
                              ? "Same"
                              : field.status === "needs-review"
                                ? "Different"
                                : "Can't confirm"}
                          </span>
                        </div>
                        <p
                          className="mt-0.5 truncate text-[11px] text-muted-foreground"
                          title={field.resume ?? undefined}
                        >
                          Resume: {field.resume ?? "—"}
                        </p>
                        <p
                          className="truncate text-[11px] text-muted-foreground"
                          title={field.papers ?? undefined}
                        >
                          Papers: {field.papers ?? "—"}
                        </p>
                        {field.source && (
                          <p
                            className="truncate text-[11px] italic text-muted-foreground/80"
                            title={field.source}
                          >
                            {field.source}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
          <p className="mt-3 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
            Paper-by-paper proof for each document is shown below.
          </p>
        </>
      )}
    </div>
  );
}

/* ============================================================================
   APPLICANT VIEW SCREEN — home of the moved stage sections (redesign).
   Mirrors SCREEN 2 of docs/mockups/applicant-management-redesign-mockup.html:
   a per-applicant screen with hero, stage stepper and section nav hosting the
   Interview / Assessment Test / Practical Assessment / Final Evaluation panels
   that used to be top-level tabs, alongside the applicant profile (with the
   previous applications history). Activity history has its own tab.
   ============================================================================ */

type ViewPanel =
  | "current"
  | "screening"
  | "interview"
  | "test"
  | "practical"
  | "finalInterview"
  | "final"
  | "activity";

type ViewScreenDoc = {
  docType: VerificationDocType;
  title: string;
  originalCopy: boolean;
  fileName: string;
  uploadedAt: string;
};

type ApplicantViewScreenProps = {
  a: Applicant;
  docs: ViewScreenDoc[];
  interviews: Interview[];
  assessments: AssessmentResult[];
  assessmentTests: AssessmentTestRow[];
  practicalTests: PracticalTestRow[];
  finalEvaluations: FinalEvaluationRow[];
  audit: AuditEntry[];
  passing: number;
  onBack: () => void;
  onReview: () => void;
  /** Re-runs the screening with the current supporting-document evidence. */
  onRecomputeRanking?: () => void;
  /** True while the recompute request is in flight. */
  recomputingRanking?: boolean;
  onSchedule?: () => void;
  onStartInterview: (round?: "Initial" | "Final") => void;
  /** Slot length in minutes driving the interview start window
   *  ([start, start + duration) is startable). Falls back to 30. */
  slotDurationMinutes?: number;
  /** Accept & schedule / Schedule interview — jumps to Interview Scheduling prefilled. */
  onAcceptAndSchedule?: () => void;
  /** Reschedule — jumps to Interview Scheduling prefilling the live booking. */
  onRescheduleInterview?: (i: Interview) => void;
  /** Mirrors the Pipeline Overview flags for the viewed applicant. */
  showAcceptInterview?: boolean;
  showScheduleInterview?: boolean;
  showRescheduleInterview?: boolean;
  onScheduleFinalInterview?: () => void;
  onStartTest: () => void;
  onStartPractical: () => void;
  /** Generates a no-login link the APPLICANT opens to answer the assessment
   *  test on their own device (staff runner stays for supervised sessions). */
  onCopyTestLink?: () => void;
  /** True while the applicant test link is being generated. */
  inviteBusy?: boolean;
  onStartFinal: () => void;
  onViewInterview: (r: AssessmentResult) => void;
  onViewTest: (r: AssessmentTestRow) => void;
  onViewPractical: (t: PracticalTestRow) => void;
  onViewFinal: (f: FinalEvaluationRow) => void;
  /** True once the applicant is Hired / Rejected (decision locked). */
  finalDecided?: boolean;
  /** Same-email past applications + cooldown (HR Previous applications strip). */
  history?: ApiApplicantHistory | null;
  /** True while the history strip is loading. */
  historyLoading?: boolean;
  /** HR lifts the waiting period early (audited). */
  onOverrideCooldown?: () => void;
  /** True while the override request is in flight. */
  overrideBusy?: boolean;
  /** Administrative actions inside View profile */
  isSuperAdmin?: boolean;
  onMoveToStage?: (a: Applicant) => void;
  onReopen?: (a: Applicant) => void;
  onCorrectHiring?: (a: Applicant) => void;
  onArchive?: (a: Applicant) => void;
  onRestore?: (a: Applicant) => void;
  onBlock?: (a: Applicant) => void;
  onUnblock?: (a: Applicant) => void;
};

/** Humanized hiring milestones for the stage stepper (maps internal stages). */
function viewMilestones(requiresFinalInterview: boolean): { key: ViewPanel; label: string }[] {
  const milestones: { key: ViewPanel; label: string }[] = [
    { key: "screening", label: "Screening" },
    { key: "interview", label: "Interview" },
    { key: "test", label: "Assessment Test" },
    { key: "practical", label: "Practical Assessment" },
  ];
  if (requiresFinalInterview) {
    milestones.push({ key: "finalInterview", label: "Final Interview" });
  }
  milestones.push({ key: "final", label: "Final Evaluation" });
  return milestones;
}

const VIEW_MILESTONES: { key: ViewPanel; label: string }[] = viewMilestones(false);

/** Colour state of one node on the applicant progress bar. */
type StageProgressState = "done" | "current" | "pending";

/** Index (0-based) of the milestone the applicant currently sits on. */
const milestoneIndexOf = (a: Applicant, requiresFinalInterview = false) => {
  // The pipeline is behind the applicant (final evaluation recorded, offer,
  // hired or rejected) — every milestone counts as reached.
  // "Accepted" is NOT one of these: it means "accepted for interview", so the
  // screening stage is done and the interview is next.
  if (["Final Evaluation", "Offer", "Hired", "Rejected"].includes(a.stage))
    return viewMilestones(requiresFinalInterview).length;
  if (a.stage === "Final Interview") return requiresFinalInterview ? 4 : 3;
  if (a.stage === "Practical Test") return 3;
  if (["Assessment Test", "Assessed"].includes(a.stage)) return 2;
  if (a.stage === "Interview Scheduled") return 1;
  return 0;
};

/** Module-level department resolver for the View screen (mirrors the
 *  main function's `deptForPosition` but works outside its scope). */
const departmentOf = (position: string) =>
  positions.find((p) => p.title === position)?.department ??
  jobs.find((j) => j.title === position)?.department ??
  "—";

function ApplicantViewScreen({
  a,
  docs,
  interviews,
  assessments,
  assessmentTests,
  practicalTests,
  finalEvaluations,
  audit,
  passing,
  onBack,
  onReview,
  onRecomputeRanking,
  recomputingRanking,
  onSchedule,
  onStartInterview,
  slotDurationMinutes = DEFAULT_SLOT_SETTINGS.intervalMinutes,
  onAcceptAndSchedule,
  onRescheduleInterview,
  showAcceptInterview,
  showScheduleInterview,
  showRescheduleInterview,
  onScheduleFinalInterview,
  onStartTest,
  onStartPractical,
  onCopyTestLink,
  inviteBusy,
  onStartFinal,
  onViewInterview,
  onViewTest,
  onViewPractical,
  onViewFinal,
  finalDecided,
  history,
  historyLoading,
  onOverrideCooldown,
  overrideBusy,
  isSuperAdmin,
  onMoveToStage,
  onReopen,
  onCorrectHiring,
  onArchive,
  onRestore,
  onBlock,
  onUnblock,
}: ApplicantViewScreenProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<ViewPanel>("current");

  /** Reset scroll position to top whenever View Profile is opened or switches applicant. */
  useEffect(() => {
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const mainEl = document.querySelector("main");
      if (mainEl) mainEl.scrollTop = 0;
      rootRef.current?.scrollIntoView({ behavior: "instant", block: "start" });
    };

    scrollToTop();
    const frameId = requestAnimationFrame(scrollToTop);
    const timer = setTimeout(scrollToTop, 50);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(timer);
    };
  }, [a.id]);

  /* Test requirements from the API (Core HCM position flags, owner) with the
     static lists as fallback — must match the API gates. Every applicant for
     a flagged position (e.g. Front Desk) must undergo the required stages. */
  const requiresPrac = requiresPractical(a.position, a.requiresPractical);
  const requiresTest = requiresAssessment(a.position, a.requiresAssessment);
  const requiresFinal = requiresFinalInterview(a.position, a.requiresFinalInterview);

  const initialInterviews = interviews.filter((i) => (i.round ?? "Initial") === "Initial");
  const finalInterviews = interviews.filter((i) => i.round === "Final");
  const initialAssessments = assessments.filter((asm) => (asm.round ?? "Initial") === "Initial");
  const finalAssessments = assessments.filter((asm) => asm.round === "Final");

  const liveInitialInterview = initialInterviews.find((i) => i.status !== "Cancelled");
  const liveFinalInterview = finalInterviews.find((i) => i.status !== "Cancelled");

  const initialInterview = liveInitialInterview ?? initialInterviews[0];
  const finalInterview = liveFinalInterview ?? finalInterviews[0];
  const initialAssessment = initialAssessments[0];
  const finalAssessment = finalAssessments[0];

  const liveInterview = liveInitialInterview;
  const interview = initialInterview;
  const assessment = initialAssessment;
  const test = assessmentTests[0];
  const practical = practicalTests[0];
  const final = finalEvaluations[0];
  /** Ready-checks mirror the removed Interview / Test / Practical / Final tabs. */
  const readyForTest =
    requiresTest &&
    (a.stage === "Assessment Test" || (a.stage === "Assessed" && assessment?.result === "Passed"));
  const readyForPractical =
    requiresPrac &&
    (a.stage === "Practical Test" ||
      (requiresTest
        ? (a.stage === "Assessment Test" || a.stage === "Assessed") && test?.result === "Passed"
        : a.stage === "Assessed" && assessment?.result === "Passed"));
  const finalInterviewPassed = !requiresFinal || finalAssessment?.result === "Passed";
  const readyForFinal =
    finalInterviewPassed &&
    (((requiresTest
      ? (a.stage === "Practical Test" ||
          a.stage === "Assessment Test" ||
          a.stage === "Assessed" ||
          a.stage === "Final Interview" ||
          a.stage === "Final Evaluation") &&
        test?.result === "Passed"
      : (a.stage === "Assessed" ||
          a.stage === "Final Interview" ||
          a.stage === "Final Evaluation") &&
        assessment?.result === "Passed") &&
      (!requiresPrac || practical?.result === "Passed")) ||
      (!requiresTest &&
        (a.stage === "Practical Test" ||
          a.stage === "Assessed" ||
          a.stage === "Final Interview" ||
          a.stage === "Final Evaluation") &&
        (!requiresPrac || practical?.result === "Passed")));

  const tier = computeTopCandidateTier(
    a.status,
    docs.map((d) => ({ docType: d.docType, originalCopy: d.originalCopy })),
  );
  const passedScreening = a.score >= passing;

  /**
   * Per-stage progress behind the stepper, derived from the recorded results
   * (interview assessment / test / practical / final evaluation) plus the
   * applicant's stage — not from the stage string alone — so the bar reacts the
   * moment a process is completed:
   *   done    → green   (that stage is finished, or was skipped)
   *   current → red     (the stage being worked on right now)
   *   pending → gray    (not reached yet)
   * A practical the role does not require turns green once the applicant has
   * advanced past it, and recording the final evaluation turns every applicable
   * stage green.
   */
  const stepStates: StageProgressState[] = (() => {
    /* "Accepted" means accepted *for interview* — the pipeline is not closed,
       so it must not read as finished here. */
    const isOfferOrHired = ["Offer", "Hired"].includes(a.stage);
    const staged = [
      /* 0 Screening */ isOfferOrHired || a.stage === "Rejected" || a.stage !== "Screened",
      /* 1 Interview */ isOfferOrHired || !!assessment,
      /* 2 Test      */ requiresTest ? isOfferOrHired || !!test : false,
      /* 3 Practical */ requiresPrac ? isOfferOrHired || !!practical : false,
    ];
    if (requiresFinal) {
      /* 4 Final Interview */
      staged.push(isOfferOrHired || !!finalAssessment);
    }
    /* Final Evaluation */
    staged.push(isOfferOrHired || !!final || a.stage === "Final Evaluation");

    const states: StageProgressState[] = staged.map((s) => (s ? "done" : "pending"));
    // A stage the role skips is never "worked on": leave it out when locating
    // the current stage, then show it green once the applicant is past it.
    const applicable = (i: number) => {
      if (i === 2 && !requiresTest) return false;
      if (i === 3 && !requiresPrac) return false;
      return true;
    };
    const currentIdx = states.findIndex((s, i) => applicable(i) && s === "pending");
    if (!requiresTest && (currentIdx === -1 || currentIdx > 2)) states[2] = "done";
    if (!requiresPrac && (currentIdx === -1 || currentIdx > 3)) states[3] = "done";
    if (a.stage !== "Rejected" && currentIdx !== -1) states[currentIdx] = "current";
    return states;
  })();

  /**
   * Auto-advance the visible section. When a process is completed while this
   * screen is open (interview recorded, test finished, practical scored, final
   * evaluation saved) the next section opens by itself — the progress of the
   * next step is visible immediately, without refreshing the page.
   */
  const flowKey = [
    a.id,
    a.stage,
    interview ? "interview" : "-",
    assessment?.result ?? "-",
    requiresTest ? (test?.result ?? "-") : "skip",
    requiresPrac ? (practical?.result ?? "-") : "skip",
    requiresFinal ? (finalAssessment?.result ?? "-") : "skip",
    final ? (final.recommendation ?? "final") : "-",
  ].join("|");
  const lastFlowKey = useRef(flowKey);
  useEffect(() => {
    if (lastFlowKey.current === flowKey) return;
    lastFlowKey.current = flowKey;
    // Leave the user alone when they are reading reference material.
    if (panel === "current" || panel === "activity") return;
    // Open the stage being worked on now (the first stage that is not finished).
    const nextIdx = stepStates.findIndex((s) => s === "current");
    const milestones = viewMilestones(requiresFinal);
    // A closed pipeline (offer extended / hired) opens the final evaluation.
    const target = nextIdx === -1 ? "final" : (milestones[nextIdx]?.key ?? "final");
    // Skipped stages never open — jump past them to the final evaluation.
    const resolved =
      (target === "test" && !requiresTest) ||
      (target === "practical" && !requiresPrac) ||
      (target === "finalInterview" && !requiresFinal)
        ? "final"
        : target;
    setPanel(resolved);
    // `stepStates` is rebuilt from the same inputs as `flowKey`, so the flow key
    // is enough to know when the progress changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowKey, a, panel, requiresPrac, requiresTest, requiresFinal]);

  /** Server-side verification documents for this applicant (the source of
   *  truth — the `docs` prop only holds uploads staged in this session).
   *  Loaded so the screening and profile views show every uploaded
   *  supporting document, not just session-staged ones. */
  const [serverDocs, setServerDocs] = useState<Record<string, ApiApplicantDocument>>({});
  const [serverDocsLoading, setServerDocsLoading] = useState(true);
  const [reverifyingServerDocId, setReverifyingServerDocId] = useState<string | null>(null);
  const serverDocList = Object.values(serverDocs);
  useEffect(() => {
    if (!a.dbId) {
      setServerDocs({});
      setServerDocsLoading(false);
      return;
    }
    let cancelled = false;
    setServerDocsLoading(true);
    applicantDocumentsApi
      .list(a.dbId)
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, ApiApplicantDocument> = {};
        (res?.data ?? []).forEach((doc) => {
          map[String(doc.applicant_document_id)] = doc;
        });
        setServerDocs(map);
      })
      .catch((e) => {
        if (!cancelled) console.warn("Could not load verification documents:", e);
      })
      .finally(() => {
        if (!cancelled) setServerDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [a.dbId]);
  /** Re-runs supporting-document verification from the View screen. */
  const reverifyServerDoc = async (doc: ApiApplicantDocument) => {
    const key = String(doc.applicant_document_id);
    setReverifyingServerDocId(key);
    try {
      const updated = await applicantDocumentsApi.verify(doc.applicant_document_id);
      setServerDocs((prev) => ({ ...prev, [key]: updated }));
      toast.success(`Re-verification complete: ${updated.verification_status ?? "PENDING"}`);
    } catch (e) {
      console.warn("Re-verification failed:", e);
      toast.error("Could not re-verify the document. Is the NLP service online?");
    } finally {
      setReverifyingServerDocId(null);
    }
  };

  /** Live new-hire records — used to show the hire's start date in the hero. */
  const hires = useHires();

  /** The onboarding record created for this applicant (falls back to name +
   *  position for rows saved before the applicant link was stored). */
  const linkedHire = useMemo(() => {
    const byApplicant =
      a.dbId != null
        ? hires.find((h) => h.applicantId != null && h.applicantId === a.dbId)
        : undefined;
    if (byApplicant) return byApplicant;
    return hires.find((h) => h.name === a.name && h.position === a.position) ?? null;
  }, [hires, a.dbId, a.name, a.position]);

  /** Stepper click — jumps straight to the clicked milestone's section. Skipped
   *  stages (test/practical not required) jump to the final evaluation. */
  const openMilestone = (key: ViewPanel) => {
    if (
      (key === "test" && !requiresTest) ||
      (key === "practical" && !requiresPrac) ||
      (key === "finalInterview" && !requiresFinal)
    )
      setPanel("final");
    else setPanel(key);
  };

  const emptyNote = (text: string) => (
    <p className="flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
      <Info className="h-4 w-4 shrink-0" /> {text}
    </p>
  );

  /** Which pipeline node the open section belongs to (null for profile/activity). */
  const railActiveIndex =
    panel === "screening"
      ? 0
      : panel === "interview"
        ? 1
        : panel === "test" || panel === "practical"
          ? 2
          : panel === "finalInterview"
            ? requiresFinal
              ? 3
              : 2
            : panel === "final"
              ? requiresFinal
                ? 4
                : 3
              : panel === "current"
                ? Math.min(
                    profileStageIndexWithBooking(a, requiresFinal, !!finalInterview),
                    requiresFinal ? 4 : 3,
                  )
                : null;

  /** Rail click → the section that stage owns. Assessment opens the written
   *  test when required, otherwise the practical (or the final evaluation). */
  const openRailStage = (index: number) => {
    if (index === 0) setPanel("screening");
    else if (index === 1) setPanel("interview");
    else if (index === 2)
      setPanel(
        requiresTest
          ? "test"
          : requiresPrac
            ? "practical"
            : requiresFinal
              ? "finalInterview"
              : "final",
      );
    else if (index === 3) setPanel(requiresFinal ? "finalInterview" : "final");
    else setPanel("final");
  };

  const profilePanels: ViewPanel[] = ["current"];
  const activeViewTab: "stage" | "profile" | "activity" =
    panel === "activity" ? "activity" : profilePanels.includes(panel) ? "profile" : "stage";

  /** Administrative actions are applicant-wide, so the strip lives above the
   *  sections and stays reachable from every tab. */
  const hasAdminActions =
    (!!isSuperAdmin && a.stage !== "Rejected" && !!onMoveToStage) ||
    (!!isSuperAdmin && a.stage === "Rejected" && !!onReopen) ||
    (!!isSuperAdmin &&
      (a.stage === "Hired" || a.stage === "Offer" || (a.status as string) === "hired") &&
      !!onCorrectHiring) ||
    (!a.isArchived && !!onArchive) ||
    (!!a.isArchived && !!onRestore) ||
    (!!isSuperAdmin && ((!a.isActiveBlocked && !!onBlock) || (a.isActiveBlocked && !!onUnblock)));

  return (
    <div ref={rootRef} className="mt-6">
      <Card className="overflow-hidden border-border/70 shadow-xs">
        {/* Maroon title bar — same language as the right-side profile panel. */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-primary-strong px-5 py-4 text-primary-foreground sm:px-6">
          <h2 className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1 font-display text-xl font-bold tracking-tight">
            <span className="truncate">{a.name}</span>
            <span className="truncate text-xs font-medium text-primary-foreground/75">
              {a.position} · {a.id}
            </span>
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={onBack}
            className="shrink-0 cursor-pointer shadow-xs"
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back to Applicants
          </Button>
        </div>

        {/* Identity — avatar, badges, contact and match score. */}
        <div className="flex flex-wrap items-start gap-4 border-b border-border/60 bg-background px-5 py-5 sm:px-6">
          <Avatar className="h-16 w-16 shrink-0 border-2 border-card shadow-sm">
            <AvatarFallback className="bg-secondary font-display text-xl font-semibold text-secondary-foreground">
              {initials(a.name)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1 basis-[280px]">
            <div className="flex flex-wrap items-center gap-2">
              {tier <= 2 && (
                <Badge
                  variant="outline"
                  className={cn(
                    "gap-1 text-[11px] font-semibold",
                    topCandidateTierMeta[tier].className,
                  )}
                >
                  <Trophy className="h-3 w-3" /> {topCandidateTierMeta[tier].label}
                </Badge>
              )}
              {a.isArchived && (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
                >
                  <Archive className="h-3 w-3" /> Archived
                </Badge>
              )}
              {a.isActiveBlocked && (
                <Badge
                  variant="outline"
                  className="gap-1 border-destructive/40 bg-destructive/10 text-[11px] text-destructive"
                >
                  <Ban className="h-3 w-3" /> Blocked
                </Badge>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" /> {departmentOf(a.position)}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" /> Applied {displayAppliedAt(a.appliedAt)}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {a.email && (
                <span className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                  <Mail className="h-3 w-3" /> {a.email}
                </span>
              )}
              {a.phone && (
                <span className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                  <Phone className="h-3 w-3" /> {a.phone}
                </span>
              )}
              <Badge
                variant="outline"
                className={cn("gap-1.5 text-[11px]", statusMeta[a.status].className)}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", statusMeta[a.status].dot)} />
                {statusMeta[a.status].label}
              </Badge>
            </div>

            {linkedHire?.startDate && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-gold-foreground dark:text-gold">
                <CalendarClock className="h-3.5 w-3.5" />
                Start Date as Employee:{" "}
                <span className="font-semibold underline">{linkedHire.startDate}</span>
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-stretch gap-2.5">
            {a.resumeUrl && (
              <div className="flex items-center gap-2.5 rounded-xl border border-border/80 bg-background/80 p-2.5">
                <ScreeningDocIcon docType="resume" label="RES" />
                <div className="min-w-0 max-w-40">
                  <p
                    className="truncate text-[11px] font-semibold text-foreground"
                    title={a.resumeOriginalName || undefined}
                  >
                    {a.resumeOriginalName || "Resume / CV"}
                  </p>
                  <p className="text-[10px] text-muted-foreground">PDF</p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                  title="Download resume"
                  onClick={() => window.open(a.resumeUrl!, "_blank", "noopener")}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            <div className="flex w-[104px] shrink-0 flex-col items-center justify-center rounded-xl border border-gold/30 bg-gold-soft/40 px-3 py-2 text-center">
              <p className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                <Target className="h-3 w-3 text-gold" /> Match
              </p>
              <p
                className={cn(
                  "mt-0.5 font-display text-2xl font-bold leading-none tabular-nums",
                  a.score >= passing
                    ? "text-success"
                    : a.score >= 60
                      ? "text-caution"
                      : "text-destructive",
                )}
              >
                {a.score}%
              </p>
              <p className="mt-1 text-[10px] text-muted-foreground">
                {passedScreening ? "Passed screening" : "For review"}
              </p>
            </div>
          </div>
        </div>

        {/* Administrative actions — applicant-wide, so they sit above the
            sections and stay reachable from every tab. */}
        {hasAdminActions && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-y border-border/60 bg-muted/20 px-5 py-2.5 sm:px-6">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Sliders className="h-3.5 w-3.5 text-primary" /> Administrative Actions
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {isSuperAdmin && a.stage !== "Rejected" && onMoveToStage && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5 cursor-pointer"
                  onClick={() => onMoveToStage(a)}
                >
                  <ArrowRightCircle className="h-3.5 w-3.5 text-primary" /> Move stage
                </Button>
              )}
              {isSuperAdmin && a.stage === "Rejected" && onReopen && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer"
                  onClick={() => onReopen(a)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reopen application
                </Button>
              )}
              {isSuperAdmin &&
                (a.stage === "Hired" || a.stage === "Offer" || (a.status as string) === "hired") &&
                onCorrectHiring && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1.5 text-amber-600 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                    onClick={() => onCorrectHiring(a)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" /> Correct hiring
                  </Button>
                )}
              {!a.isArchived && onArchive ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5 text-muted-foreground cursor-pointer"
                  onClick={() => onArchive(a)}
                >
                  <Archive className="h-3.5 w-3.5" /> Archive
                </Button>
              ) : a.isArchived && onRestore ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer"
                  onClick={() => onRestore(a)}
                >
                  <ArchiveRestore className="h-3.5 w-3.5" /> Restore
                </Button>
              ) : null}
              {isSuperAdmin &&
                (!a.isActiveBlocked && onBlock ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10 cursor-pointer"
                    onClick={() => onBlock(a)}
                  >
                    <Ban className="h-3.5 w-3.5" /> Block
                  </Button>
                ) : a.isActiveBlocked && onUnblock ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1.5 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer"
                    onClick={() => onUnblock(a)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Lift restriction
                  </Button>
                ) : null)}
            </div>
          </div>
        )}

        {/* Shared pipeline rail — every stage opens its record. */}
        <div className="border-b border-border/60 bg-muted/15 px-4 py-4 sm:px-6">
          <ProfileStageRail
            stageIndex={Math.min(
              profileStageIndexWithBooking(a, requiresFinal, !!finalInterview),
              requiresFinal ? 4 : 3,
            )}
            activeStage={railActiveIndex}
            onSelect={openRailStage}
            showFinalInterview={requiresFinal}
          />
        </div>

        {/* Sections — Stage workflow / Profile records / Activity timeline. */}
        <div className="flex flex-wrap items-center gap-1.5 px-5 pt-4 sm:px-6">
          {[
            { key: "stage" as const, label: "Stage", icon: Info },
            { key: "profile" as const, label: "Profile", icon: FileText },
            { key: "activity" as const, label: "Activity", icon: History },
          ].map((t) => {
            const TabIcon = t.icon;
            const active = activeViewTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  if (t.key === "stage") {
                    if (activeViewTab !== "stage")
                      openRailStage(
                        Math.min(
                          profileStageIndexWithBooking(a, requiresFinal, !!finalInterview),
                          requiresFinal ? 4 : 3,
                        ),
                      );
                  } else if (t.key === "profile") setPanel("current");
                  else setPanel("activity");
                }}
                aria-pressed={active}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                  active
                    ? "border-primary bg-primary-strong text-primary-foreground shadow-sm"
                    : "border-border bg-card text-foreground hover:bg-muted/60",
                )}
              >
                <TabIcon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="bg-muted/15 px-4 pb-5 pt-3 sm:px-5">
          {activeViewTab === "stage" &&
            (panel === "test" || panel === "practical") &&
            requiresTest &&
            requiresPrac && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {[
                  { id: "test" as ViewPanel, label: "Written Test" },
                  { id: "practical" as ViewPanel, label: "Practical Test" },
                ].map((step) => {
                  const active = panel === step.id;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setPanel(step.id)}
                      aria-pressed={active}
                      className={cn(
                        "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {step.label}
                    </button>
                  );
                })}
              </div>
            )}

          <div className="min-w-0">
            {(() => {
              switch (panel) {
                case "current":
                  return (
                    <Card className="border-border/70 min-h-full shadow-xs">
                      <CardContent className="p-6 space-y-5">
                        <div className="border-b border-border/60 pb-4">
                          <h3 className="flex items-center gap-2 font-display text-base font-bold tracking-tight">
                            <User className="h-4 w-4 text-primary" /> Applicant Profile
                          </h3>
                        </div>

                        {/* Same cards as the right-side profile drawer. */}
                        <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
                          <div className="h-full rounded-xl border border-border/70 bg-card p-4">
                            <p className="text-xs font-semibold text-foreground">Contact</p>
                            <dl className="mt-2 space-y-2 text-[11px]">
                              {[
                                { icon: User, label: "Full Name", value: a.name },
                                { icon: Mail, label: "Email", value: a.email },
                                { icon: Phone, label: "Phone", value: a.phone },
                                {
                                  icon: MapPin,
                                  label: "Address",
                                  value: a.address ?? "Not provided",
                                },
                                {
                                  icon: CalendarDays,
                                  label: "Applied",
                                  value: formatDisplayDate(a.appliedAt).date,
                                },
                                { icon: Briefcase, label: "Source", value: a.source },
                              ].map((row) => {
                                const RowIcon = row.icon;
                                return (
                                  <div key={row.label} className="flex items-start gap-2.5">
                                    <RowIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                    <dt className="w-16 shrink-0 text-muted-foreground">
                                      {row.label}
                                    </dt>
                                    <dd className="min-w-0 flex-1 break-words font-medium text-foreground">
                                      {row.value}
                                    </dd>
                                  </div>
                                );
                              })}
                            </dl>
                          </div>

                          <ApplicantDocumentsCard
                            docs={serverDocList}
                            loading={serverDocsLoading}
                            resumeUrl={a.resumeUrl}
                            resumeOriginalName={a.resumeOriginalName}
                            resumeDate={formatDisplayDate(a.appliedAt).date}
                          />
                        </div>
                      </CardContent>
                    </Card>
                  );
                case "screening":
                  return (
                    <Card className="border-border/70 min-h-full shadow-xs">
                      <CardContent className="p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-4">
                          <div>
                            <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
                              <ScanLine className="h-4 w-4 text-primary" /> Screening
                            </h3>
                          </div>
                          <Button size="sm" variant="outline" onClick={onReview}>
                            <ScanLine className="mr-1.5 h-3.5 w-3.5" /> Review Screening
                          </Button>
                        </div>

                        {/* Resume screening result — the four pipeline stages
                            double as the tab bar, so the process stays visible. */}
                        {(() => {
                          const vm = screeningViewModel(a);
                          const detail = vm.detail;
                          const verification = vm.verification;
                          const docsChecked =
                            (verification?.verified_count ?? 0) +
                            (verification?.discrepancy_count ?? 0) +
                            (verification?.unable_count ?? 0);
                          const stages = [
                            {
                              value: "extraction",
                              label: "Extraction",
                              result: detail ? "Parsed" : "Not run",
                              ok: Boolean(detail),
                            },
                            {
                              value: "recognition",
                              label: "Recognition",
                              result: `${vm.skills.length} skills · ${vm.recognizedRoles.length} roles`,
                              ok:
                                vm.skills.length > 0 &&
                                vm.unrecognizedRoles.length === 0 &&
                                vm.unrecognizedCertifications.length === 0,
                            },
                            {
                              value: "match",
                              label: "Matching",
                              result: `${vm.matched.length}/${vm.rows.length}`,
                              ok: vm.rows.length > 0 && vm.missing.length === 0,
                            },
                            {
                              value: "documents",
                              label: "Documents",
                              result:
                                docsChecked > 0
                                  ? `${verification?.verified_count ?? 0}/${docsChecked}`
                                  : "None",
                              ok: docsChecked > 0 && (verification?.discrepancy_count ?? 0) === 0,
                            },
                          ];
                          return (
                            <div className="mt-4 space-y-4">
                              <ScreeningResultHero
                                status={a.status}
                                score={vm.score}
                                matchedCount={vm.matched.length}
                                missingCount={vm.missing.length}
                                yearsExperience={vm.yearsExperience}
                                educationLabel={vm.educationLabel}
                              />

                              {/* Same linear breakdown as the right-side drawer,
                                  so the full profile keeps the detail. */}
                              {a.breakdown.length > 0 ? (
                                <div className="rounded-xl border border-border/70 bg-card p-4">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-semibold text-foreground">
                                      Score breakdown
                                    </p>
                                    <span className="text-[11px] text-muted-foreground">
                                      Score to job requirements
                                    </span>
                                  </div>
                                  <div className="mt-3 space-y-2">
                                    {a.breakdown.slice(0, 6).map((b, i) => (
                                      <ScoreMeter
                                        key={`${b.criterion}-${i}`}
                                        label={b.criterion}
                                        value={b.score}
                                      />
                                    ))}
                                  </div>
                                </div>
                              ) : (
                                <p className="rounded-xl border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                                  No criteria breakdown recorded.
                                </p>
                              )}

                              <Tabs defaultValue="extraction" className="w-full space-y-4">
                                <TabsList className="grid h-auto w-full grid-cols-2 gap-2 bg-transparent p-0 sm:grid-cols-4">
                                  {stages.map((stage, i) => (
                                    <TabsTrigger
                                      key={stage.value}
                                      value={stage.value}
                                      className="flex h-auto w-full flex-col items-start justify-start gap-1 whitespace-normal rounded-lg border border-border bg-card px-2.5 py-2 text-left shadow-none data-[state=active]:border-primary/40 data-[state=active]:bg-primary/5 data-[state=active]:shadow-none cursor-pointer"
                                    >
                                      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                        <span
                                          className={cn(
                                            "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                                            stage.ok
                                              ? "bg-success text-success-foreground"
                                              : "bg-muted-foreground/20 text-muted-foreground",
                                          )}
                                        >
                                          {i + 1}
                                        </span>
                                        {stage.label}
                                      </span>
                                      <span
                                        className={cn(
                                          "w-full truncate text-xs font-semibold",
                                          stage.ok ? "text-success" : "text-foreground",
                                        )}
                                        title={stage.result}
                                      >
                                        {stage.result}
                                      </span>
                                    </TabsTrigger>
                                  ))}
                                </TabsList>

                                <TabsContent value="extraction" className="mt-0">
                                  <ResumeInfoPanel
                                    title="Extracted Information"
                                    variant="modal"
                                    focus="profile"
                                    skills={vm.skills}
                                    recognizedRoles={vm.recognizedRoles}
                                    unrecognizedRoles={vm.unrecognizedRoles}
                                    workExperience={vm.workExperience}
                                    education={vm.education}
                                    experienceYears={vm.yearsExperience}
                                    certifications={vm.certifications}
                                    personalInfo={vm.personalInfo}
                                    skillsRecognized={vm.skillsRecognized}
                                    unrecognizedCertifications={vm.unrecognizedCertifications}
                                  />
                                </TabsContent>

                                <TabsContent value="recognition" className="mt-0">
                                  <ResumeInfoPanel
                                    title="Recognized Entities"
                                    variant="modal"
                                    focus="entities"
                                    skills={vm.skills}
                                    recognizedRoles={vm.recognizedRoles}
                                    unrecognizedRoles={vm.unrecognizedRoles}
                                    workExperience={vm.workExperience}
                                    education={vm.education}
                                    experienceYears={vm.yearsExperience}
                                    certifications={vm.certifications}
                                    personalInfo={vm.personalInfo}
                                    skillsRecognized={vm.skillsRecognized}
                                    unrecognizedCertifications={vm.unrecognizedCertifications}
                                  />
                                </TabsContent>

                                <TabsContent value="match" className="mt-0 space-y-4">
                                  <ScreeningVerificationImpact
                                    verification={vm.verification}
                                    resumeScore={vm.resumeScore}
                                    score={vm.score}
                                    onRecompute={onRecomputeRanking}
                                    recomputing={recomputingRanking}
                                  />

                                  <RequirementMatchPanel
                                    rows={vm.rows}
                                    experienceMinYears={vm.experienceMinYears}
                                  />
                                </TabsContent>

                                <TabsContent value="documents" className="mt-0 space-y-4">
                                  <ScreeningSupportDocsGrid
                                    key={a.dbId ?? a.id}
                                    title="Supporting Document Verification"
                                    subtitle="Uploaded documents compared field-by-field against the claims in the applicant's resume."
                                    showResume={false}
                                    resumeName={a.resumeOriginalName || "Resume / CV"}
                                    resumeSub={`PDF · Screened at ${Math.round(vm.score)}%`}
                                    docs={serverDocList}
                                    loading={serverDocsLoading}
                                    reverifyingId={reverifyingServerDocId}
                                    onView={(d) =>
                                      window.open(
                                        applicantDocumentsApi.fileUrl(d.applicant_document_id),
                                        "_blank",
                                        "noopener",
                                      )
                                    }
                                    onDownload={(d) =>
                                      window.open(
                                        applicantDocumentsApi.fileUrl(
                                          d.applicant_document_id,
                                          true,
                                        ),
                                        "_blank",
                                        "noopener",
                                      )
                                    }
                                    onReverify={reverifyServerDoc}
                                  />

                                  <ScreeningResumeDocsMatchDetail
                                    docs={serverDocList}
                                    loading={serverDocsLoading}
                                    resumeName={vm.personalInfo.name ?? a.name}
                                    resumeEducation={vm.education}
                                    resumeCertifications={vm.certifications}
                                  />

                                  {docs.length > 0 && (
                                    <div className="rounded-xl border border-border bg-card p-5">
                                      <h3 className="text-sm font-semibold">Session uploads</h3>
                                      <div className="mt-3 space-y-4">
                                        {VERIFICATION_DOC_TYPES.map((t) => {
                                          const group = docs.filter((d) => d.docType === t.type);
                                          if (group.length === 0) return null;
                                          return (
                                            <div key={t.type}>
                                              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
                                                {t.label}
                                                <Badge
                                                  variant="outline"
                                                  className="border-border bg-muted text-muted-foreground"
                                                >
                                                  {group.length}
                                                </Badge>
                                              </p>
                                              <p className="text-[11px] text-muted-foreground">
                                                {t.verifies}
                                              </p>
                                              <div className="mt-2 overflow-x-auto">
                                                <Table>
                                                  <TableHeader>
                                                    <TableRow>
                                                      <TableHead>Title / File</TableHead>
                                                      <TableHead>Original Copy</TableHead>
                                                      <TableHead>Uploaded</TableHead>
                                                    </TableRow>
                                                  </TableHeader>
                                                  <TableBody>
                                                    {serverDocsLoading && (
                                                      <TableRowsSkeleton cols={3} rows={5} />
                                                    )}
                                                    {!serverDocsLoading &&
                                                      group.map((d) => (
                                                        <TableRow
                                                          key={`${d.docType}-${d.fileName}`}
                                                        >
                                                          <TableCell>
                                                            <p className="text-sm font-medium">
                                                              {d.title}
                                                            </p>
                                                            <p className="text-xs text-muted-foreground">
                                                              {d.fileName}
                                                            </p>
                                                          </TableCell>
                                                          <TableCell>
                                                            {d.originalCopy ? (
                                                              <Badge
                                                                variant="outline"
                                                                className="border-success/30 bg-success/10 text-success"
                                                              >
                                                                Original
                                                              </Badge>
                                                            ) : (
                                                              <Badge
                                                                variant="outline"
                                                                className="border-caution/30 bg-caution/10 text-caution"
                                                              >
                                                                Copy
                                                              </Badge>
                                                            )}
                                                          </TableCell>
                                                          <TableCell className="text-xs text-muted-foreground">
                                                            {d.uploadedAt}
                                                          </TableCell>
                                                        </TableRow>
                                                      ))}
                                                  </TableBody>
                                                </Table>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                  {detail?.alternative_job && (
                                    <div className="rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm">
                                      <p className="font-medium text-warning-foreground">
                                        Recommended alternative: {detail.alternative_job.title} (
                                        {Math.round(
                                          detail.alternative_job.alternative_match_score ?? 0,
                                        )}
                                        %)
                                      </p>
                                      {detail.alternative_job.reason && (
                                        <p className="mt-1 text-xs text-muted-foreground">
                                          {detail.alternative_job.reason}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                </TabsContent>
                              </Tabs>
                            </div>
                          );
                        })()}

                        {/* Report unrecognized entities — full width at the bottom
                          of the Resume Screening Result in Resume & Documents. */}
                        {(() => {
                          const vm = screeningViewModel(a);
                          const entries = unrecognizedEntriesFrom(vm, a.screening_detail);
                          return (
                            <ReportUnrecognizedDialog
                              entries={entries}
                              applicantName={a.name}
                              className="mt-4 w-full justify-center"
                              triggerLabel={
                                entries.length > 0
                                  ? `Report unrecognized entities (${entries.length})`
                                  : "Report unrecognized entities"
                              }
                            />
                          );
                        })()}
                      </CardContent>
                    </Card>
                  );
                case "interview":
                case "finalInterview": {
                  const isFinalRound = panel === "finalInterview";
                  const currentInterview = isFinalRound ? finalInterview : initialInterview;
                  const currentAssessment = isFinalRound ? finalAssessment : initialAssessment;
                  const currentLiveInterview = isFinalRound
                    ? liveFinalInterview
                    : liveInitialInterview;

                  return (
                    <Card className="border-border/70 min-h-full shadow-xs">
                      <CardContent className="p-6 space-y-4">
                        <div className="border-b border-border/60 pb-4">
                          <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
                            <ClipboardCheck className="h-4 w-4 text-primary" />{" "}
                            {isFinalRound ? "Final Interview" : "Interview"}
                          </h3>
                        </div>

                        {isFinalRound && !requiresFinal ? (
                          <div className="mt-2">
                            {emptyNote(
                              "This position does not require a final interview (Core HCM).",
                            )}
                          </div>
                        ) : (
                          <>
                            {!isFinalRound &&
                              (showAcceptInterview ||
                                showScheduleInterview ||
                                showRescheduleInterview) && (
                                <div className="flex flex-wrap gap-2">
                                  {showAcceptInterview && (
                                    <Button size="sm" onClick={onAcceptAndSchedule}>
                                      <CalendarPlus className="mr-1.5 h-3.5 w-3.5" /> Accept &amp;
                                      Schedule
                                    </Button>
                                  )}
                                  {showScheduleInterview && (
                                    <Button size="sm" onClick={onAcceptAndSchedule}>
                                      <CalendarPlus className="mr-1.5 h-3.5 w-3.5" /> Schedule
                                      Interview
                                    </Button>
                                  )}
                                  {showRescheduleInterview && liveInterview && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => onRescheduleInterview?.(liveInterview)}
                                    >
                                      <Repeat2 className="mr-1.5 h-3.5 w-3.5" /> Reschedule
                                      Interview
                                    </Button>
                                  )}
                                </div>
                              )}

                            {isFinalRound && !currentAssessment && (
                              <div className="flex flex-wrap gap-2">
                                {!currentInterview && (
                                  <Button size="sm" onClick={() => onScheduleFinalInterview?.()}>
                                    <CalendarPlus className="mr-1.5 h-3.5 w-3.5" /> Schedule Final
                                    Interview
                                  </Button>
                                )}
                                {currentLiveInterview && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => onRescheduleInterview?.(currentLiveInterview)}
                                  >
                                    <Repeat2 className="mr-1.5 h-3.5 w-3.5" /> Reschedule Final
                                    Interview
                                  </Button>
                                )}
                              </div>
                            )}

                            {currentAssessment ? (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 transition-colors hover:border-border">
                                  <div className="min-w-0">
                                    <p className="text-sm font-semibold text-foreground">
                                      Interview completed {currentAssessment.date}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      {currentAssessment.remarks ||
                                        "No overall evaluation notes recorded."}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-display text-2xl font-bold text-primary">
                                      {currentAssessment.total}%
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        currentAssessment.result === "Passed"
                                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                          : "border-destructive/30 bg-destructive/10 text-destructive",
                                      )}
                                    >
                                      {currentAssessment.result}
                                    </Badge>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        currentAssessment.outcome === "Recommended"
                                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                          : currentAssessment.outcome === "Hold"
                                            ? "border-warning/40 bg-warning/10 text-warning"
                                            : "border-destructive/30 bg-destructive/10 text-destructive",
                                      )}
                                    >
                                      {currentAssessment.outcome}
                                    </Badge>
                                  </div>
                                </div>

                                <div className="rounded-xl border border-border/70 bg-card p-4">
                                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                    Criteria
                                  </p>
                                  <div className="mt-1 divide-y divide-border/60">
                                    {Object.keys(currentAssessment.scores).map((criterion) => (
                                      <div
                                        key={criterion}
                                        className="flex items-start justify-between gap-3 py-2"
                                      >
                                        <div className="min-w-0">
                                          <p className="text-xs font-medium text-foreground">
                                            {criterion}
                                          </p>
                                          {currentAssessment.comments?.[criterion] && (
                                            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                                              {currentAssessment.comments[criterion]}
                                            </p>
                                          )}
                                        </div>
                                        <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                                          {currentAssessment.scores[criterion]} / 5
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            ) : currentInterview ? (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 transition-colors hover:border-border">
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium">
                                      {currentInterview.date} · {currentInterview.time}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      {currentInterview.mode}
                                      {currentInterview.facilityName
                                        ? ` · ${currentInterview.facilityName}`
                                        : ""}
                                      {currentInterview.facilityStatus &&
                                      currentInterview.facilityStatus !== "Not Required"
                                        ? ` · ${currentInterview.facilityStatus}`
                                        : ""}
                                      {currentInterview.interviewer
                                        ? ` · ${currentInterview.interviewer}`
                                        : ""}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Badge
                                      variant="outline"
                                      className="border-gold/40 bg-gold-soft text-gold-foreground dark:bg-gold/15 dark:text-gold"
                                    >
                                      {currentInterview.status}
                                    </Badge>
                                    {(() => {
                                      // Startable only inside the slot window
                                      // ([start, start + duration)) — not the whole day.
                                      const windowState = currentInterview
                                        ? getInterviewWindow(
                                            currentInterview.date,
                                            currentInterview.time,
                                            interviewDurationMinutes(
                                              currentInterview.time,
                                              currentInterview.endTime,
                                              slotDurationMinutes,
                                            ),
                                            new Date(),
                                          )
                                        : "past-day";
                                      if (windowState === "live") {
                                        return currentInterview.mode === "Virtual" ? (
                                          <Button
                                            size="sm"
                                            onClick={() =>
                                              onStartInterview(isFinalRound ? "Final" : "Initial")
                                            }
                                          >
                                            <Video className="mr-1.5 h-3.5 w-3.5" /> Start Zoom
                                            Interview
                                          </Button>
                                        ) : (
                                          <Button
                                            size="sm"
                                            onClick={() =>
                                              onStartInterview(isFinalRound ? "Final" : "Initial")
                                            }
                                          >
                                            <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" /> Start
                                            Interview
                                          </Button>
                                        );
                                      }
                                      if (
                                        !currentAssessment &&
                                        currentInterview.status !== "Cancelled" &&
                                        (windowState === "ended" || windowState === "past-day")
                                      ) {
                                        return (
                                          <Button
                                            size="sm"
                                            onClick={() =>
                                              onStartInterview(isFinalRound ? "Final" : "Initial")
                                            }
                                          >
                                            <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" /> Record
                                            Evaluation
                                          </Button>
                                        );
                                      }
                                      return (
                                        <span className="text-xs text-muted-foreground">
                                          {windowState === "upcoming"
                                            ? `Starts at ${currentInterview.time} (${slotDurationMinutes} min)`
                                            : windowState === "future-day"
                                              ? "Available on interview day"
                                              : "Interview window has passed"}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </div>
                                {currentInterview.mode === "Virtual" &&
                                  (currentInterview.zoomJoinUrl ||
                                    currentInterview.zoomContinueUrl ||
                                    currentInterview.zoomPassword) && (
                                    <div className="mt-3 rounded-md border border-blue-200 bg-blue-50/60 p-3 text-xs dark:border-blue-900/40 dark:bg-blue-950/20">
                                      <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-blue-800 dark:text-blue-200">
                                        <Video className="h-3.5 w-3.5" /> Zoom details emailed to
                                        applicant
                                      </p>
                                      {currentInterview.zoomJoinUrl && (
                                        <p className="mb-1 break-all text-blue-700 dark:text-blue-300">
                                          1st link — Join:{" "}
                                          <a
                                            href={currentInterview.zoomJoinUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="underline"
                                          >
                                            {currentInterview.zoomJoinUrl}
                                          </a>
                                        </p>
                                      )}
                                      {currentInterview.zoomContinueUrl && (
                                        <p className="mb-1 break-all text-blue-700 dark:text-blue-300">
                                          2nd link — Continue:{" "}
                                          <a
                                            href={currentInterview.zoomContinueUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="underline"
                                          >
                                            {currentInterview.zoomContinueUrl}
                                          </a>
                                        </p>
                                      )}
                                      <p className="text-blue-700 dark:text-blue-300">
                                        {currentInterview.zoomPassword
                                          ? `Password: ${currentInterview.zoomPassword} · `
                                          : ""}
                                        Interviewer: {currentInterview.interviewer}
                                      </p>
                                    </div>
                                  )}
                                {currentInterview.interview_notes &&
                                  currentInterview.interview_notes.trim() !== "" && (
                                    <div className="mt-3 rounded-md border border-border bg-muted/30 p-3">
                                      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                        <FileText className="h-3.5 w-3.5 text-primary" />{" "}
                                        Interviewer notes
                                      </p>
                                      <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                                        {currentInterview.interview_notes}
                                      </p>
                                    </div>
                                  )}
                              </div>
                            ) : (
                              <div className="mt-4">
                                {emptyNote(
                                  isFinalRound
                                    ? "No final interview scheduled yet."
                                    : "No interview yet. Book a slot from the Interview Pipeline tab in the main list.",
                                )}
                              </div>
                            )}

                            {!currentAssessment && (
                              <p className="mt-4 flex w-full items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                                <Info className="h-4 w-4 shrink-0" />
                                <span>
                                  {isFinalRound ? (
                                    "Final interview panel round."
                                  ) : (
                                    <>
                                      Booking and rescheduling stay in the{" "}
                                      <b className="font-semibold text-foreground">
                                        Interview Pipeline
                                      </b>{" "}
                                      tab. This section shows this applicant&apos;s interview record
                                      only.
                                    </>
                                  )}
                                </span>
                              </p>
                            )}
                          </>
                        )}
                      </CardContent>
                    </Card>
                  );
                }
                case "test":
                  return (
                    <Card className="border-border/70 min-h-full shadow-xs">
                      <CardContent className="p-6 space-y-4">
                        <div className="border-b border-border/60 pb-4">
                          <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
                            <BookMarked className="h-4 w-4 text-primary" /> Assessment Test
                          </h3>
                        </div>

                        {!requiresTest ? (
                          <div className="mt-2">
                            {emptyNote(
                              "This position does not require an assessment test (Core HCM).",
                            )}
                          </div>
                        ) : test ? (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 transition-colors hover:border-border">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-foreground">
                                  {test.title}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {test.name} · {test.position} · {test.date}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display text-2xl font-bold text-primary">
                                  {test.total}%
                                </span>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    test.result === "Passed"
                                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                      : "border-destructive/30 bg-destructive/10 text-destructive",
                                  )}
                                >
                                  {test.result}
                                </Badge>
                              </div>
                            </div>

                            <div className="rounded-xl border border-border/70 bg-card p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  Test &amp; answers
                                </p>
                                <span className="text-[11px] text-muted-foreground">
                                  {test.questions.length} questions · passing {test.passing}%
                                </span>
                              </div>
                              <div className="mt-1 divide-y divide-border/60">
                                {test.questions.map((q, i) => (
                                  <div
                                    key={`${q.question}-${i}`}
                                    className="flex items-start justify-between gap-3 py-2"
                                  >
                                    <p className="min-w-0 text-xs leading-relaxed text-foreground">
                                      {q.question}
                                    </p>
                                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                                      {test.scores[String(i)] ?? 0} / {q.points}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              {test.remarks && (
                                <p className="mt-2 rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                  {test.remarks}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : readyForTest ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground">
                                Ready for the assessment test
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {a.position} — the interview assessment was passed.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={inviteBusy}
                                onClick={() => onCopyTestLink?.()}
                                title="Email a no-login test link the applicant opens to answer the test themselves (also copies it)"
                              >
                                {inviteBusy ? (
                                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Link2 className="mr-1.5 h-3.5 w-3.5" />
                                )}
                                Email applicant test link
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2">
                            {emptyNote(
                              requiresTest
                                ? "Assessment test unlocks after the interview stage is completed and passed."
                                : "Assessment test is not required for this position (Core HCM) — proceed to the practical (when required) or final evaluation.",
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                case "practical":
                  return (
                    <Card className="border-border/70 min-h-full shadow-xs">
                      <CardContent className="p-6 space-y-4">
                        <div className="border-b border-border/60 pb-4">
                          <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
                            <Wrench className="h-4 w-4 text-primary" /> Practical Assessment
                          </h3>
                        </div>

                        {!requiresPrac ? (
                          <div className="mt-2">
                            {emptyNote("This position does not require a practical assessment.")}
                          </div>
                        ) : practical ? (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/20 p-4 transition-colors hover:border-border">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-foreground">
                                  {practical.taskTitle}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {practical.name} · {practical.position} · {practical.date}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display text-2xl font-bold text-primary">
                                  {practical.total}%
                                </span>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    practical.result === "Passed"
                                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                      : "border-destructive/30 bg-destructive/10 text-destructive",
                                  )}
                                >
                                  {practical.result}
                                </Badge>
                              </div>
                            </div>

                            <div className="rounded-xl border border-border/70 bg-card p-4">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                  Criteria
                                </p>
                                <span className="text-[11px] text-muted-foreground">
                                  {practical.criteria.length} criteria
                                </span>
                              </div>
                              <div className="mt-1 divide-y divide-border/60">
                                {practical.criteria.map((c, i) => (
                                  <div
                                    key={`${c.criterion}-${i}`}
                                    className="flex items-start justify-between gap-3 py-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-xs font-medium text-foreground">
                                        {c.criterion}
                                      </p>
                                      {c.comment && (
                                        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                                          {c.comment}
                                        </p>
                                      )}
                                    </div>
                                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                                      {practical.scores[String(i)] ?? 0} / {c.maxPoints}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              {practical.remarks && (
                                <p className="mt-2 rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                  {practical.remarks}
                                </p>
                              )}
                            </div>
                          </div>
                        ) : readyForPractical ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground">
                                Ready for the practical assessment
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {a.position} — the assessment test was passed.
                              </p>
                            </div>
                            <Button size="sm" onClick={onStartPractical}>
                              <Wrench className="mr-1.5 h-3.5 w-3.5" /> Record Practical Assessment
                            </Button>
                          </div>
                        ) : (
                          <div className="mt-2">
                            {emptyNote(
                              requiresTest
                                ? "Practical assessment unlocks after passing the assessment test."
                                : "Practical assessment unlocks after the interview assessment is passed (assessment test not required for this position).",
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                case "final":
                  return (
                    <Card className="border-border/70 min-h-full shadow-xs">
                      <CardContent className="p-6 space-y-4">
                        <div className="border-b border-border/60 pb-4">
                          <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
                            <CheckCircle2 className="h-4 w-4 text-primary" /> Final Evaluation
                          </h3>
                        </div>

                        {a.stage === "Hired" && (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 p-4">
                            <div className="min-w-0">
                              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                                <CheckCircle2 className="h-4 w-4 text-success" /> Hired
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                This applicant moved to New Hire Onboarding.
                              </p>
                            </div>
                            {linkedHire?.startDate && (
                              <Badge
                                variant="outline"
                                className="border-success/30 bg-background/70 text-success"
                              >
                                Start date {linkedHire.startDate}
                              </Badge>
                            )}
                          </div>
                        )}

                        {final ? (
                          <div className="rounded-xl border border-border/70 bg-card p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-foreground">
                                Final evaluation recorded
                              </p>
                              <Badge
                                variant="outline"
                                className={cn(
                                  final.recommendation === "Recommended for Hire"
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : final.recommendation === "For Another Position"
                                      ? "border-warning/40 bg-warning/10 text-warning"
                                      : "border-destructive/30 bg-destructive/10 text-destructive",
                                )}
                              >
                                {final.recommendation}
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Evaluated {final.date}
                            </p>
                            {final.overallRemarks && (
                              <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                {final.overallRemarks}
                              </p>
                            )}
                          </div>
                        ) : readyForFinal ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground">
                                Ready for the final evaluation
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {a.position} — all process stages completed.
                              </p>
                            </div>
                            <Button size="sm" onClick={onStartFinal}>
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Complete Final
                              Evaluation
                            </Button>
                          </div>
                        ) : (
                          <div className="mt-2">
                            {emptyNote(
                              "Final evaluation unlocks after the assessment test (and the practical, when required) is passed.",
                            )}
                          </div>
                        )}

                        {/* Offer status — the Final Evaluation modal is where the
                          decision is made and the applicant's reply
                          (Accept / Decline applicant) is recorded. */}
                        {final &&
                          (() => {
                            const offer = offerStateOf(a);
                            return (
                              <div className="mt-6 space-y-2">
                                <h4 className="flex items-center gap-2 text-sm font-semibold">
                                  <Send className="h-4 w-4 text-primary" /> Offer Status
                                </h4>
                                {offer ? (
                                  <p
                                    className={cn(
                                      "text-xs font-semibold",
                                      offer.status === "Accepted" && !offer.expired
                                        ? "text-success"
                                        : offer.status === "Pending" && !offer.expired
                                          ? "text-warning"
                                          : "text-destructive",
                                    )}
                                  >
                                    {offerStateLabel(offer)}
                                    {offer.status !== "Pending" && a.offerResponseChannel && (
                                      <span className="font-normal text-muted-foreground">
                                        {" "}
                                        · replied via {a.offerResponseChannel}
                                        {a.offerResponseRecordedBy
                                          ? ` (recorded by ${a.offerResponseRecordedBy})`
                                          : ""}
                                      </span>
                                    )}
                                    {offer.status === "Pending" && !offer.expired && (
                                      <span className="font-normal text-muted-foreground">
                                        {" "}
                                        — record the reply (and how it arrived) via Record
                                        acceptance / Record decline in the Final Evaluation modal.
                                      </span>
                                    )}
                                  </p>
                                ) : final.recommendation === "Not Recommended" ? (
                                  <p className="text-xs font-semibold text-destructive">
                                    Not passed — recorded as Failed in the Pipeline Overview.
                                  </p>
                                ) : (
                                  <p className="text-xs text-muted-foreground">
                                    No offer email sent yet — send it from the Pipeline Overview
                                    (Actions → Send offer email).
                                  </p>
                                )}
                              </div>
                            );
                          })()}
                      </CardContent>
                    </Card>
                  );
                case "activity":
                  return (
                    <Card className="border-border/70 shadow-xs">
                      <CardContent className="p-6 space-y-4">
                        <div className="border-b border-border/60 pb-4">
                          <h3 className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
                            <History className="h-4 w-4 text-primary" /> Activity
                          </h3>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Application events and milestones recorded for this applicant.
                          </p>
                        </div>

                        <ApplicationHistorySection
                          history={history}
                          loading={historyLoading}
                          onOverrideCooldown={onOverrideCooldown}
                          overrideBusy={overrideBusy}
                          isSuperAdmin={isSuperAdmin}
                          onUnblock={onUnblock ? () => onUnblock(a) : undefined}
                        />

                        <ActivityTimelineSection
                          appliedAtLabel={displayAppliedAt(a.appliedAt)}
                          source={a.source}
                          audit={audit}
                          initialLimit={12}
                        />
                      </CardContent>
                    </Card>
                  );
                default:
                  return null;
              }
            })()}
          </div>
        </div>
      </Card>
    </div>
  );
}

export function ApplicantManagement({ role }: { role: "superadmin" | "admin" }) {
  const { gateSensitive, gateDialog } = usePasswordGate();
  const { requestPrint, printDialog } = useSecuredPrint();
  const navigate = useNavigate();
  const isSuperAdmin = role === "superadmin" || roleKeyFor(getUser()?.role) === "superadmin";
  const { id: highlightId, tab: highlightTab } = useHighlightId();
  const [rows, setRows] = useState<Applicant[]>([]);
  const [showArchivedAndBlocked, setShowArchivedAndBlocked] = useState(false);
  const [loading, setLoading] = useState(true);
  /* Only the very first load shows skeletons. The 20s background poll and the
     focus/visibility re-read refresh silently, so the table stays clickable
     instead of flashing its loading state (and blocking actions) every time. */
  const hasLoadedRef = useRef(false);

  /**
   * Loads every pipeline record that drives the applicant progress bar:
   * applicants (stage), interviews, interview assessments, assessment tests,
   * practical assessments and final evaluations.
   *
   * Reused by the mount fetch and by the background auto-refresh below, so the
   * UI always mirrors the database without a manual browser refresh.
   */
  const loadApplicantRecords = useCallback(async () => {
    // Hired applicants leave the pipeline (they move to New Hire Onboarding);
    // rejected applicants stay in the list, only labelled as "Rejected".
    const listParams: Record<string, any> = { exclude_stages: "Hired" };
    if (showArchivedAndBlocked) listParams["only_hidden"] = "1";
    try {
      if (!hasLoadedRef.current) setLoading(true);
      const [appRes, intRes, asmRes, testRes, practRes, finalRes] = await Promise.allSettled([
        fetchAllPages(applicantsApi.list, listParams),
        fetchAllPages(interviewsApi.list),
        fetchAllPages(assessmentsApi.list),
        fetchAllPages(assessmentTestsApi.list),
        fetchAllPages(practicalTestsApi.list),
        fetchAllPages(finalEvaluationsApi.list),
      ]);
      if (appRes.status === "fulfilled") {
        setRows((appRes.value ?? []).map(transformApiApplicant));
      }
      if (intRes.status === "fulfilled") {
        setInterviews((intRes.value ?? []).map(transformApiInterview));
      }
      if (asmRes.status === "fulfilled") {
        setAssessments(
          (asmRes.value ?? []).map((a) => ({
            applicantId: a.applicant?.applicant_code ?? `APP-${a.applicant_id}`,
            applicantDbId: a.applicant_id,
            dbId: a.assessment_id,
            name: a.applicant?.name ?? `Applicant #${a.applicant_id}`,
            position: a.applicant?.position ?? "—",
            scores: a.scores_json ?? {},
            comments: a.comments_json ?? {},
            total: Math.round(a.total_score ?? 0),
            remarks: a.remarks ?? "",
            date: a.assessment_date,
            outcome: a.outcome,
            round: (a.round ?? "Initial") as "Initial" | "Final",
            result: (a.result ??
              (a.outcome === "Recommended"
                ? "Passed"
                : a.outcome === "Not Recommended"
                  ? "Failed"
                  : "Failed")) as PassFail,
          })),
        );
      }
      if (testRes.status === "fulfilled") {
        setAssessmentTests((testRes.value ?? []).map(transformApiAssessmentTest));
      }
      if (practRes.status === "fulfilled") {
        setPracticalTests((practRes.value ?? []).map(transformApiPracticalTest));
      }
      if (finalRes.status === "fulfilled") {
        setFinalEvaluations((finalRes.value ?? []).map(transformApiFinalEvaluation));
      }
    } catch (err) {
      console.warn("Could not fetch applicants/interviews/assessments from API:", err);
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
    }
  }, [showArchivedAndBlocked]);

  useEffect(() => {
    void loadApplicantRecords();
  }, [loadApplicantRecords]);

  /**
   * Re-reads the pipeline records right after a stage is recorded, so the
   * progress bar shows the saved state immediately instead of waiting for the
   * next background poll.
   */
  const syncAfterStageChange = useCallback(() => {
    void loadApplicantRecords();
  }, [loadApplicantRecords]);

  /**
   * Auto-refresh: polls the pipeline records in the background and refreshes
   * immediately when the tab regains focus/visibility, so a stage change or a
   * newly recorded assessment turns the progress bar green/red on its own — no
   * manual browser refresh and no navigating away and back.
   */
  useEffect(() => {
    const REFRESH_INTERVAL_MS = 20_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadApplicantRecords();
    }, REFRESH_INTERVAL_MS);
    const refreshNow = () => void loadApplicantRecords();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshNow();
    };
    window.addEventListener("focus", refreshNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadApplicantRecords]);

  /* Clock for interview start windows — ticks so Start enables the moment a
     slot opens (and disables when it ends) without needing a refresh. The
     20s record poll above re-renders anyway; this covers the gaps. */
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const clock = window.setInterval(() => {
      if (document.visibilityState === "visible") setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(clock);
  }, []);

  // Schedulable interview days (all days SUN to SAT are always selected)
  const [schedulableDays] = useState<string[]>(DEFAULT_SCHEDULABLE_DAYS);
  // System users for the assessment assessor selector
  const [assessors, setAssessors] = useState<ApiSystemUser[]>([]);

  useEffect(() => {
    settingsApi
      .listSystemUsers()
      .then((res) => setAssessors(res.data))
      .catch(() => {
        console.warn("Could not fetch system users for assessor selector.");
      });
  }, []);

  /* --- Logged-in staff member (default Interviewer / Assessor / Evaluated by) --- */
  /** system_user_id of the signed-in staff member. Every process step that
   *  records a name (Interviewer, Practical Assessment Assessor, Evaluated by)
   *  is pre-filled with this person — they are the one processing the step —
   *  and stays editable so a different interviewer can be recorded. */
  const [currentUserId, setCurrentUserId] = useState("");
  /** Display name of the signed-in host. The Zoom room header shows whoever is
   *  actually in the meeting rather than the interviewer stored on the booking
   *  (which can point at someone else, e.g. when HR starts the call). */
  const [currentStaffName, setCurrentStaffName] = useState("");
  useEffect(() => {
    const user = getUser();
    if (user?.system_user_id) setCurrentUserId(String(user.system_user_id));
    if (user?.full_name) setCurrentStaffName(user.full_name);
  }, []);
  /** The logged-in user's id, but only when they are a selectable system user
   *  (before the user list loads we trust the session value so the field is
   *  never left blank). */
  const loggedInAssessorId = useMemo(() => {
    if (!currentUserId) return "";
    if (assessors.length === 0) return currentUserId;
    return assessors.some((u) => String(u.system_user_id) === currentUserId) ? currentUserId : "";
  }, [currentUserId, assessors]);

  /** Applicant currently having a secure assessment test link generated. */
  const [inviteBusyId, setInviteBusyId] = useState<string | null>(null);

  /* --- Shared confirmation prompt for every pass / fail / save decision --- */
  /** Pending destructive-or-committing action awaiting the user's confirmation.
   *  Every Passed / Failed / Save / Recommend / Reject button routes through
   *  this so nothing is committed (or a stage advanced) on a single stray
   *  click. */
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  const [tab, setTab] = useState("ranking");
  // Notification deep-link: ?highlight=<id>&tab=scheduling opens the right tab.
  useEffect(() => {
    if (highlightTab === "scheduling" || highlightTab === "ranking") {
      setTab(highlightTab);
    }
  }, [highlightTab]);
  const [positionFilter, setPositionFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [rankingFilter, setRankingFilter] = useState<"all" | "passed" | "ready">("all");
  const applicantListRef = useRef<HTMLDivElement>(null);
  /** Screening Queue card — the status legend scrolls here so the filtered
   *  rows are visible in this table, not in the Applicants list. */
  const screeningQueueRef = useRef<HTMLDivElement>(null);
  /** Pipeline Overview card — the metric cards scroll it into view after
   *  applying their quick filter. */
  const pipelineListRef = useRef<HTMLDivElement>(null);

  const [search, setSearch] = useState("");
  const [review, setReview] = useState<Applicant | null>(null);
  /** When true the Review dialog is view-only (Pipeline Overview entry) —
   *  no Accept & schedule / Reject / Refer / Schedule actions are shown.
   *  Ranking list entries keep the full decision footer. */
  const [reviewReadOnly, setReviewReadOnly] = useState(false);
  const [reviewTab, setReviewTab] = useState<
    "extraction" | "recognition" | "matching" | "documents"
  >("extraction");
  const openReview = (a: Applicant, readOnly = false) => {
    setReviewReadOnly(readOnly);
    setReviewTab("extraction");
    setReview(a);
  };
  const closeReview = () => {
    setReview(null);
    setReviewReadOnly(false);
  };
  const [evaluating, setEvaluating] = useState<Applicant | null>(null);
  const [referring, setReferring] = useState<Applicant | null>(null);
  const [referTarget, setReferTarget] = useState("");
  /** When true the referral dialog also lists vacancies with no matched
   *  requirement, so HR can still refer manually. */
  const [showAllReferrals, setShowAllReferrals] = useState(false);
  const [criteria, setCriteria] = useState(screeningCriteria);
  const [passing, setPassing] = useState(75);
  const [keywordPosition, setKeywordPosition] = useState(positions[0]!.title);
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>(
    keywordLibrary[positions[0]!.title] ?? [],
  );
  const [keywords, setKeywords] = useState(
    "guest relations, opera pms, tesda, food handler, mixology, housekeeping",
  );
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [assessments, setAssessments] = useState<AssessmentResult[]>([]);
  /** Assessment test rows (job-specific test after the interview assessment). */
  const [assessmentTests, setAssessmentTests] = useState<AssessmentTestRow[]>([]);
  /** Practical assessment rows (position-designated candidates only). */
  const [practicalTests, setPracticalTests] = useState<PracticalTestRow[]>([]);
  /** Final evaluation rows (whole-process verdict). */
  const [finalEvaluations, setFinalEvaluations] = useState<FinalEvaluationRow[]>([]);
  /** Verification documents uploaded against each applicant's resume content. */
  const [applicantDocs, setApplicantDocs] = useState<
    Record<
      string,
      {
        docType: VerificationDocType;
        title: string;
        originalCopy: boolean;
        fileName: string;
        uploadedAt: string;
      }[]
    >
  >({});
  /** Supporting-document verification rows for the applicant currently open
   *  in the review dialog (keyed by applicant_document_id). */
  const [reviewDocVerifications, setReviewDocVerifications] = useState<
    Record<string, ApiApplicantDocument>
  >({});
  const [reviewDocsLoading, setReviewDocsLoading] = useState(false);
  const [reverifyingDocId, setReverifyingDocId] = useState<string | null>(null);
  /** True while the ranking is being recomputed with the document evidence. */
  const [recomputingRanking, setRecomputingRanking] = useState(false);
  /** Document discrepancy override */
  const [overrideDocFor, setOverrideDocFor] = useState<ApiApplicantDocument | null>(null);
  const [overrideDocReason, setOverrideDocReason] = useState("");
  const [overrideDocBusy, setOverrideDocBusy] = useState(false);
  const [assessmentFilter, setAssessmentFilter] = useState<"ready" | "completed" | "all">("all");
  /** "Recommend to other Position" — applicant whose alternative position is
   *  being chosen; confirming saves the decision and emails the offer. */
  const [recommendFor, setRecommendFor] = useState<Applicant | null>(null);
  const [recommendJobPostId, setRecommendJobPostId] = useState("");
  /** "Accept applicant" — applicant awaiting their start-of-work date (the
   *  onboarding day-count anchor). */
  const [acceptOfferFor, setAcceptOfferFor] = useState<Applicant | null>(null);
  const [acceptOfferDate, setAcceptOfferDate] = useState(() => isoOf(new Date()));
  /** In-flight offer API call (send / accept / decline) — disables buttons. */
  const [offerActionBusy, setOfferActionBusy] = useState(false);
  /** "Decline applicant" — records the reply medium before failing the candidate. */
  const [declineOfferFor, setDeclineOfferFor] = useState<Applicant | null>(null);
  /** How the applicant replied (Email / SMS / Call / In person) — HR records it. */
  const [offerResponseChannel, setOfferResponseChannel] = useState<OfferResponseChannel | "">("");
  const [offerResponseNote, setOfferResponseNote] = useState("");

  /* Wage Offer Dialog - for sending offers with monthly wage */
  const [sendingOfferFor, setSendingOfferFor] = useState<Applicant | null>(null);
  const [offerSalary, setOfferSalary] = useState("");
  const [offerDetails, setOfferDetails] = useState("");
  const [sendOfferBusy, setSendOfferBusy] = useState(false);
  /* Counter Offer Dialog - for recording applicant counter-offers */
  const [recordingCounterFor, setRecordingCounterFor] = useState<Applicant | null>(null);
  const [counterAmount, setCounterAmount] = useState("");
  const [counterNote, setCounterNote] = useState("");
  const [recordCounterBusy, setRecordCounterBusy] = useState(false);
  /* Decide Counter Dialog - for accepting/rejecting counter-offers */
  const [decidingCounterFor, setDecidingCounterFor] = useState<{
    applicant: Applicant;
    negotiation: any;
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [decideCounterBusy, setDecideCounterBusy] = useState(false);

  /* Function 2: Move to Specific Stage */
  const [moveToStageFor, setMoveToStageFor] = useState<Applicant | null>(null);
  const [moveToStageTarget, setMoveToStageTarget] = useState<ReturnTargetStage>("Screened");
  const [moveToStageReason, setMoveToStageReason] = useState("");
  const [moveToStageBusy, setMoveToStageBusy] = useState(false);

  /* Function 3: Reopen Application */
  const [reopenFor, setReopenFor] = useState<Applicant | null>(null);
  const [reopenTarget, setReopenTarget] = useState<ReturnTargetStage>("Screened");
  const [reopenReason, setReopenReason] = useState("");
  const [reopenBusy, setReopenBusy] = useState(false);

  /* Function 4: Correct Hiring Decision */
  const [correctHiringFor, setCorrectHiringFor] = useState<Applicant | null>(null);
  const [correctHiringType, setCorrectHiringType] = useState<
    "mistaken_hire" | "no_show" | "reneged"
  >("no_show");
  const [correctHiringReason, setCorrectHiringReason] = useState("");
  const [correctHiringCooldown, setCorrectHiringCooldown] = useState(true);
  const [correctHiringBusy, setCorrectHiringBusy] = useState(false);

  /* Function 5 & 6: Archive / Restore */
  const [archiveFor, setArchiveFor] = useState<Applicant | null>(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiveBusy, setArchiveBusy] = useState(false);

  const [restoreFor, setRestoreFor] = useState<Applicant | null>(null);
  const [restoreReason, setRestoreReason] = useState("");
  const [restoreBusy, setRestoreBusy] = useState(false);

  /* Function 7 & 8: Block / Unblock */
  const [blockFor, setBlockFor] = useState<Applicant | null>(null);
  const [blockReason, setBlockReason] = useState("");
  const [blockScope, setBlockScope] = useState<"all_jobs" | "specific_job">("all_jobs");
  const [blockExpiresAt, setBlockExpiresAt] = useState("");
  const [blockBusy, setBlockBusy] = useState(false);

  const [unblockFor, setUnblockFor] = useState<Applicant | null>(null);
  const [unblockReason, setUnblockReason] = useState("");
  const [unblockBusy, setUnblockBusy] = useState(false);

  const [assessmentSearch, setAssessmentSearch] = useState("");
  const [assessmentDept, setAssessmentDept] = useState<string>("all");
  const [assessmentOutcome, setAssessmentOutcome] = useState<string>("all");
  const [evalScores, setEvalScores] = useState<Record<string, number>>({});
  /** Per-criterion comments recorded in the interview assessment. */
  const [evalComments, setEvalComments] = useState<Record<string, string>>({});
  /** Assessor's explicit Passed / Failed verdict for the interview assessment. */
  const [evalResult, setEvalResult] = useState<PassFail | null>(null);
  const [evalRemarks, setEvalRemarks] = useState("");
  const [evalAssessor, setEvalAssessor] = useState("");
  const [evalDateTime, setEvalDateTime] = useState(() => isoOf(new Date()));
  const [evalRound, setEvalRound] = useState<"Initial" | "Final">("Initial");

  /* --- Zoom virtual-interview room (landscape: eval left, video right, transcription bottom) --- */
  const [zoomRoom, setZoomRoom] = useState<{ applicant: Applicant; interview: Interview } | null>(
    null,
  );
  // Leaving the Zoom room ends the meeting for the applicant too, so every
  // manual exit (X, Leave, Escape, overlay, tab close) asks first.
  const [zoomLeaveConfirm, setZoomLeaveConfirm] = useState(false);
  const [zoomMicOn, setZoomMicOn] = useState(true);
  const [zoomCamOn, setZoomCamOn] = useState(true);
  const [zoomEmbed, setZoomEmbed] = useState<ZoomEmbedState>({ status: "idle" });
  // Meeting chat drawer — transcript + input, bridged to the embedded Zoom
  // meeting (sendChat / chat-on-message). Unread badge counts messages that
  // arrive while the drawer is closed.
  const [zoomChatOpen, setZoomChatOpen] = useState(false);
  const [zoomChatMessages, setZoomChatMessages] = useState<ZoomChatEntry[]>([]);
  const [zoomChatUnread, setZoomChatUnread] = useState(0);
  const [zoomChatDraft, setZoomChatDraft] = useState("");
  const [zoomChatError, setZoomChatError] = useState<string | null>(null);
  const zoomEmbedRef = useRef<ZoomEmbeddedMeetingHandle | null>(null);
  // Mirror of zoomChatOpen for the postMessage callback (stable identity).
  const zoomChatOpenRef = useRef(false);
  useEffect(() => {
    zoomChatOpenRef.current = zoomChatOpen;
  }, [zoomChatOpen]);
  // Zoom room: the notes drawer and the invite details both start closed so
  // the video + scorecard stay the only things on screen during the call.
  const [zoomNotesOpen, setZoomNotesOpen] = useState(false);
  const [zoomInviteOpen, setZoomInviteOpen] = useState(false);
  // Interview notes — loaded from the interview record, saved to backend.
  const [zoomNotes, setZoomNotes] = useState("");
  // Last text confirmed by the server; drives the "Saved" indicator so the
  // interviewer can see that the notes they typed are actually persisted.
  const [zoomNotesSaved, setZoomNotesSaved] = useState("");
  const [zoomNotesSaving, setZoomNotesSaving] = useState(false);
  const zoomVideoRef = useRef<HTMLVideoElement | null>(null);
  const zoomStreamRef = useRef<MediaStream | null>(null);

  /* --- Assessment Test dialog state (job-specific test after interview) --- */
  const [testingTest, setTestingTest] = useState<Applicant | null>(null);
  const [testTitle, setTestTitle] = useState("");
  const [testAssessor, setTestAssessor] = useState("");
  const [testDate, setTestDate] = useState(() => isoOf(new Date()));
  const [testScores, setTestScores] = useState<Record<string, number>>({});
  const [testPassing, setTestPassing] = useState(75);
  const [testRemarks, setTestRemarks] = useState("");
  /* --- Assessment test runner state (candidate-facing quiz, Image 1 layout) --- */
  const [testStep, setTestStep] = useState(0);
  const [testAnswers, setTestAnswers] = useState<Record<number, number>>({});
  const [testTimeLeft, setTestTimeLeft] = useState(ASSESSMENT_TEST_DURATION_SECONDS);
  const [testQuestionSet, setTestQuestionSet] = useState<AssessmentRunnerQuestion[]>([]);
  /** Candidate's picked options per saved test row (row id -> question idx -> option idx). */
  const [testAnswerMap, setTestAnswerMap] = useState<Record<string, Record<number, number>>>({});
  const testAutoSubmitted = useRef(false);

  /* --- Practical Assessment dialog state (position-designated only) --- */
  const [testingPractical, setTestingPractical] = useState<Applicant | null>(null);
  const [practicalTask, setPracticalTask] = useState("");
  const [practicalAssessor, setPracticalAssessor] = useState("");
  const [practicalDate, setPracticalDate] = useState(() => isoOf(new Date()));
  const [practicalCriteria, setPracticalCriteria] = useState<
    { criterion: string; maxPoints: number }[]
  >(DEFAULT_PRACTICAL_CRITERIA);
  const [practicalScores, setPracticalScores] = useState<Record<string, number>>({});
  /** Per-criterion comments recorded in the practical assessment. */
  const [practicalComments, setPracticalComments] = useState<Record<string, string>>({});
  const [practicalRemarks, setPracticalRemarks] = useState("");

  /* --- Final Evaluation dialog state (whole-process verdict) --- */
  const [finalizing, setFinalizing] = useState<Applicant | null>(null);
  const [finalAssessor, setFinalAssessor] = useState("");
  const [finalDate, setFinalDate] = useState(() => isoOf(new Date()));
  const [finalRemarks, setFinalRemarks] = useState("");
  /* System-assisted final evaluation: backend preview (scores + overall),
     decision buttons, breakdown toggle. */
  const [finalPreview, setFinalPreview] = useState<ApiFinalEvaluationPreview | null>(null);
  const [finalPreviewLoading, setFinalPreviewLoading] = useState(false);
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [viewingFinal, setViewingFinal] = useState<FinalEvaluationRow | null>(null);
  /** Interview result being viewed (View button in the Interview tab). */
  const [viewingInterview, setViewingInterview] = useState<AssessmentResult | null>(null);
  const [fullResultTarget, setFullResultTarget] = useState<FullResultTarget | null>(null);
  /** Assessment test result being viewed (View button in the Assessment Test tab). */
  const [viewingAssessmentTest, setViewingAssessmentTest] = useState<AssessmentTestRow | null>(
    null,
  );
  /** Practical assessment result being viewed (View button in the Practical tab). */
  const [viewingPractical, setViewingPractical] = useState<PracticalTestRow | null>(null);
  /** Applicant open in the redesign View screen — home of the moved stage sections
   *  (Interview, Assessment Test, Practical Assessment, Final Evaluation). */
  const [viewingApplicant, setViewingApplicant] = useState<Applicant | null>(null);
  /** Right-hand quick profile panel opened by clicking an applicant's name. */
  const [previewApplicant, setPreviewApplicant] = useState<Applicant | null>(null);
  /** Active tab in the quick profile panel (Stage / Documents / Activity). */
  const [profileTab, setProfileTab] = useState<"stage" | "documents" | "activity">("stage");
  /** Stage opened in the profile panel rail — null means "current stage". */
  const [profileStage, setProfileStage] = useState<number | null>(null);

  useEffect(() => {
    if (previewApplicant) {
      setProfileTab("stage");
      setProfileStage(null);
    }
  }, [previewApplicant]);

  /** Previous applications shown in the quick panel's Activity tab. */
  const [previewHistory, setPreviewHistory] = useState<ApiApplicantHistory | null>(null);
  const [previewHistoryLoading, setPreviewHistoryLoading] = useState(false);
  useEffect(() => {
    if (!previewApplicant?.dbId) {
      setPreviewHistory(null);
      return;
    }
    let cancelled = false;
    setPreviewHistoryLoading(true);
    applicantsApi
      .history(previewApplicant.dbId)
      .then((res) => {
        if (!cancelled) setPreviewHistory(res);
      })
      .catch(() => {
        if (!cancelled) setPreviewHistory(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewApplicant?.dbId]);

  /** Supporting documents listed in the quick panel's Profile tab. */
  const [previewDocs, setPreviewDocs] = useState<ApiApplicantDocument[]>([]);
  const [previewDocsLoading, setPreviewDocsLoading] = useState(false);
  useEffect(() => {
    if (!previewApplicant?.dbId) {
      setPreviewDocs([]);
      setPreviewDocsLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewDocsLoading(true);
    applicantDocumentsApi
      .list(previewApplicant.dbId)
      .then((res) => {
        if (!cancelled) setPreviewDocs(res?.data ?? []);
      })
      .catch((e) => {
        if (!cancelled) console.warn("Could not load verification documents:", e);
      })
      .finally(() => {
        if (!cancelled) setPreviewDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [previewApplicant?.dbId]);

  /** Previous-applications history for the open View screen (HR strip). */
  const [viewHistory, setViewHistory] = useState<ApiApplicantHistory | null>(null);
  const [viewHistoryLoading, setViewHistoryLoading] = useState(false);
  /** True while the early-override request is in flight. */
  const [overrideBusy, setOverrideBusy] = useState(false);
  useEffect(() => {
    if (!viewingApplicant?.dbId) {
      setViewHistory(null);
      return;
    }
    let cancelled = false;
    setViewHistoryLoading(true);
    applicantsApi
      .history(viewingApplicant.dbId)
      .then((res) => {
        if (!cancelled) setViewHistory(res);
      })
      .catch(() => {
        if (!cancelled) setViewHistory(null);
      })
      .finally(() => {
        if (!cancelled) setViewHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [viewingApplicant?.dbId]);
  /** HR lifts the waiting period early (audited) then refreshes the strip. */
  const overrideViewingCooldown = () => {
    if (!viewingApplicant?.dbId || overrideBusy) return;
    setOverrideBusy(true);
    applicantsApi
      .overrideCooldown(viewingApplicant.dbId)
      .then((res) => {
        toast.success(res.message || "Cooldown lifted — applicant may re-apply.");
        return applicantsApi.history(viewingApplicant.dbId!);
      })
      .then((res) => setViewHistory(res))
      .catch((err: any) =>
        toast.error(err?.message || "Unable to lift the cooldown. Please try again."),
      )
      .finally(() => setOverrideBusy(false));
  };

  /** Re-apply cooldown setting (days) — gear beside Generate Report. */
  const [cooldownOpen, setCooldownOpen] = useState(false);
  const [cooldownDays, setCooldownDays] = useState(30);
  const [cooldownDraft, setCooldownDraft] = useState("30");
  const [cooldownSaving, setCooldownSaving] = useState(false);
  useEffect(() => {
    settingsApi
      .get("recruitment.reapply_cooldown_days")
      .then((res) => {
        const raw: any = (res as any)?.setting_value ?? (res as any)?.value;
        const days = typeof raw === "object" ? (raw?.days ?? raw?.value) : raw;
        const n = Number(days);
        if (Number.isFinite(n) && n > 0) {
          setCooldownDays(n);
          setCooldownDraft(String(n));
        }
      })
      .catch(() => {
        /* setting not created yet — default 30 stands */
      });
  }, []);

  /** Test & answers being reviewed from the result dialog. */
  const [viewingTestAnswers, setViewingTestAnswers] = useState<AssessmentTestRow | null>(null);
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [screeningOpen, setScreeningOpen] = useState(false);
  /** Password-protected export flow — History & Audit report awaiting a file password. */
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvPending, setCsvPending] = useState<{ kind: "audit"; format: ReportFormat } | null>(
    null,
  );
  /* --- Pipeline Overview filters (one row per applicant) --- */
  const [pipelineSearch, setPipelineSearch] = useState("");
  const [pipelinePosition, setPipelinePosition] = useState<string>("all");
  const [pipelineStage, setPipelineStage] = useState<string>("all");
  const [pipelineResult, setPipelineResult] = useState<string>("all");
  const [interviewScheduleFilter, setInterviewScheduleFilter] = useState<string>("all");
  const [interviewRoundFilter, setInterviewRoundFilter] = useState<string>("all");
  const [finalPositionFilter, setFinalPositionFilter] = useState<string>("all");
  const [finalStatusFilter, setFinalStatusFilter] = useState<string>("all");
  const [lastTabBeforeHistory, setLastTabBeforeHistory] = useState<string>("overview");
  /** Time window for the "Perfect for the Job" metric card (Today / Week / Month). */
  const [perfectRange, setPerfectRange] = useState<"today" | "week" | "month" | "all">("today");
  /** Pipeline Overview filter: only applicants with a live interview booked on
   *  this ISO date. Set by the Today Scheduled Interview metric and the Daily
   *  Schedule Preview "View list in Pipeline" action. */
  const [pipelineScheduledDate, setPipelineScheduledDate] = useState<string | null>(null);
  const [calSearch, setCalSearch] = useState("");
  const [slotSettings] = useState(DEFAULT_SLOT_SETTINGS);
  /** Day shown in the Interview Schedule calendar — picks the month and week. */
  const [interviewWeekAnchor, setInterviewWeekAnchor] = useState<string>(TODAY_ISO);
  const [focusedInterviewId, setFocusedInterviewId] = useState<string | null>(null);
  const [bookingReadOnly, setBookingReadOnly] = useState<Interview | null>(null);
  /** Week grid scroller, positioned once per week so the full-day view does
   *  not open on empty midnight hours. */
  const weekScrollRef = useRef<HTMLDivElement | null>(null);
  const weekScrollAnchor = useRef<string>("");
  /** Month or Monday–Sunday week view of the Interview Schedule calendar. */
  const [scheduleView, setScheduleView] = useState<"month" | "week">("week");
  /** Booking-mode layout — true once an applicant is picked for scheduling
   *  (Accept & schedule / Schedule interview / Reschedule / manual select).
   *  The Book an Interview card swaps into the merged card's right column and
   *  the Daily Schedule Preview moves under the calendar. Reverts on confirm. */
  const [bookingFocus, setBookingFocus] = useState(false);
  /** Focus target for the booking form's applicant picker in the swapped slot. */
  const bookSelectRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (bookingFocus) bookSelectRef.current?.focus();
  }, [bookingFocus]);

  /** Interview pending cancellation confirmation. */
  const [cancelInterview, setCancelInterview] = useState<Interview | null>(null);
  const [schedule, setSchedule] = useState(() => {
    const startLabel = buildTimeSlots(
      DEFAULT_BOOKING_START,
      DEFAULT_SLOT_SETTINGS.intervalMinutes,
      DEFAULT_SLOT_SETTINGS.slotCount,
    )[0]!;
    const startMins = parseTimeToMinutes(DEFAULT_BOOKING_START);
    const endMins = (startMins + Math.max(5, DEFAULT_SLOT_SETTINGS.intervalMinutes)) % (24 * 60);
    return {
      applicant: "",
      /** Stable applicant identity — names are not unique, so booking/reschedule
       *  must resolve the exact row, never the first name match. */
      applicantId: "",
      applicantDbId: null as number | null,
      date: TODAY_ISO,
      time: startLabel,
      endTime: formatMinutesAsTime(endMins),
      mode: DEFAULT_SLOT_SETTINGS.defaultMode as string,
      /** Required — must be chosen in the Book an Interview card. */
      interviewer: "",
      /** Required facility reservation for the schedule (request facility feature). */
      facilityId: "",
      round: "Initial" as "Initial" | "Final",
    };
  });
  /** Facility request tracker: schedule id -> facility approval status. */
  const [facilityStatuses, setFacilityStatuses] = useState<Record<string, FacilityStatus>>({});

  /**
   * MOCK FACILITY APPROVAL — every schedule with a requested facility starts
   * in "Waiting for Facility Approval" and is confirmed ("Facility Approved")
   * after 3 seconds, after which a confirmation email is automatically sent
   * to the applicant. (Mock only — no real facility owner approval flow.)
   */
  useEffect(() => {
    const pending = interviews.filter(
      (i) =>
        i.status === "Scheduled" &&
        i.facilityName &&
        (facilityStatuses[i.id] ?? i.facilityStatus) === "Waiting for Facility Approval",
    );
    if (pending.length === 0) return;

    const timers = pending.map((i) =>
      setTimeout(() => {
        setInterviews((prev) =>
          prev.map((x) =>
            x.id === i.id ? { ...x, facilityStatus: "Facility Approved" as FacilityStatus } : x,
          ),
        );
        setFacilityStatuses((prev) => ({ ...prev, [i.id]: "Facility Approved" }));
        const email = rows.find((r) => r.name === i.applicant)?.email;
        addAudit({
          actionType: "Facility Request Approved",
          target: i.applicant,
          module: "Interview Scheduling",
          details: `Facility request approved — ${i.facilityName} reserved for ${i.applicant}'s interview on ${i.date} at ${i.time}. Confirmation email sent to ${email ?? "the applicant"}.`,
        });
        toast.success(`Facility request approved — ${i.facilityName}`, {
          description: `${i.applicant}'s schedule is confirmed. Confirmation email sent to ${email ?? "the applicant"}.`,
        });
      }, 3000),
    );

    return () => timers.forEach(clearTimeout);
  }, [interviews, facilityStatuses]);
  const [scheduleDept, setScheduleDept] = useState<string>("all");
  const [schedulePosition, setSchedulePosition] = useState<string>("all");
  /** Interview start time ("HH:MM", 24h) from the time inputs — any clock
   *  time works. Empty = nothing picked yet (the form gates on it). */
  const [customTime, setCustomTime] = useState<string>(DEFAULT_BOOKING_START);
  /** End time ("HH:MM", 24h) — auto-filled to start + interval (30 min by
   *  default) whenever the start changes, but stays editable afterwards. */
  const [customEnd, setCustomEnd] = useState<string>(() =>
    minutesToInputTime(
      (parseTimeToMinutes(DEFAULT_BOOKING_START) +
        Math.max(5, DEFAULT_SLOT_SETTINGS.intervalMinutes)) %
        (24 * 60),
    ),
  );

  /** Applies a manually entered start/end time (24h "HH:MM") to the schedule.
   *  Typing a start always auto-sets the end to start + interval (30 min by
   *  default) — the end input stays editable afterwards. An earlier end is
   *  honoured too — it means the interview runs past midnight (an end equal
   *  to the start is treated as blank so the interval duration applies). */
  const applyCustomRange = (which: "start" | "end", v: string) => {
    const step = Math.max(5, slotSettings.intervalMinutes);
    const DAY = 24 * 60;
    if (which === "start") {
      if (!v) {
        // Cleared — the form blocks submit until a start time is picked.
        setCustomTime("");
        setCustomEnd("");
        setSchedule((p) => ({ ...p, time: "", endTime: "" }));
        return;
      }
      const startMins = parseTimeToMinutes(v);
      setCustomTime(v);
      // Typing a start always re-syncs the end to start + interval (30 min by
      // default, wrapping past midnight) — the end input stays editable after.
      const endMins = (startMins + step) % DAY;
      setCustomEnd(minutesToInputTime(endMins));
      setSchedule((p) => ({
        ...p,
        time: formatMinutesAsTime(startMins),
        endTime: formatMinutesAsTime(endMins),
      }));
      return;
    }
    if (!v) {
      setCustomEnd("");
      setSchedule((p) => ({ ...p, endTime: "" }));
      return;
    }
    setCustomEnd(v);
    const startMins = customTime ? parseTimeToMinutes(customTime) : null;
    const endMins = parseTimeToMinutes(v);
    setSchedule((p) => ({
      ...p,
      // Any end other than one equal to the start is valid — an earlier end
      // means the interview runs past midnight (e.g. 10:00 pm – 12:30 am).
      endTime: startMins !== null && endMins !== startMins ? formatMinutesAsTime(endMins) : "",
    }));
  };

  // Always keep the interview calendar anchored to the current month/date on mount.
  useEffect(() => {
    const now = new Date();
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    setSchedule((prev) => ({ ...prev, date: TODAY_ISO }));
  }, []);
  /** DB-backed lookups for departments / positions / job-posts (with fallback to static hr.ts). */
  const [dbDepartments, setDbDepartments] = useState<ApiDepartment[]>([]);
  const [dbPositions, setDbPositions] = useState<ApiPosition[]>([]);
  const [dbJobPosts, setDbJobPosts] = useState<ApiJobPost[]>([]);

  useEffect(() => {
    Promise.allSettled([
      coreHcmApi.departments({ per_page: 100 }),
      coreHcmApi.positions({ per_page: 200 }),
      jobPostsApi.list({ per_page: 200 }),
    ]).then(([deptRes, posRes, jobRes]) => {
      if (deptRes.status === "fulfilled") {
        const d = (deptRes.value as any)?.data ?? [];
        if (Array.isArray(d) && d.length) setDbDepartments(d);
      }
      if (posRes.status === "fulfilled") {
        const p = (posRes.value as any)?.data ?? [];
        if (Array.isArray(p) && p.length) setDbPositions(p);
      }
      if (jobRes.status === "fulfilled") {
        const j = (jobRes.value as any)?.data ?? [];
        if (Array.isArray(j) && j.length) setDbJobPosts(j);
      }
    });
  }, []);

  const displayDepartments = useMemo(() => {
    if (dbDepartments.length) {
      return dbDepartments.map((d) => ({ code: String(d.department_id ?? d.code), name: d.name }));
    }
    return departments;
  }, [dbDepartments]);

  const displayPositions = useMemo(() => {
    if (dbPositions.length) {
      return dbPositions.map((p) => ({
        id: String(p.position_id ?? p.position_code),
        title: p.title,
        // ApiPosition.department may be name; fallback to lookup via department_id
        department:
          (p as any).department_name ??
          (p as any).department ??
          dbDepartments.find((d) => String(d.department_id) === String((p as any).department_id))
            ?.name ??
          departments.find(
            (d) => String((d as any).department_id) === String((p as any).department_id),
          )?.name ??
          "General",
      }));
    }
    return positions;
  }, [dbPositions, dbDepartments]);

  const activeJobTitles = useMemo(() => {
    const s = new Set<string>();
    dbJobPosts.forEach((j: any) => {
      const isActive =
        j.active !== false &&
        (j.status === "Open" || j.status === "Published" || j.status === "published");
      if (isActive && j.title) s.add(j.title);
    });
    return s;
  }, [dbJobPosts]);

  const deptHasPosting = useCallback(
    (deptName: string) =>
      dbJobPosts.some(
        (j: any) =>
          (j.department ?? j.department_name) === deptName &&
          j.active !== false &&
          (j.status === "Open" || j.status === "Published" || j.status === "published"),
      ),
    [dbJobPosts],
  );

  /** Interview being rescheduled — prefills Book an Interview and updates the record on confirm. */
  const [rescheduling, setRescheduling] = useState<Interview | null>(null);

  // Audit / history log — fully backed by database (audit_logs table)
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState<string>("all");
  const [auditDeptFilter, setAuditDeptFilter] = useState<string>("all");
  const [auditActorFilter, setAuditActorFilter] = useState<string>("all");

  // Latest rows / interviews / assessments for resolving audit targets to
  // human-readable applicant names (audit rows only persist a target id).
  const auditDataRef = useRef({ rows, interviews, assessments });
  auditDataRef.current = { rows, interviews, assessments };

  /** Resolves an audit entry's target id into the applicant's name — via the
   *  Applicant/Interview records when possible, otherwise by matching a known
   *  applicant name inside the entry details. Falls back to the raw id. */
  const auditTargetLabel = (a: any): string => {
    const raw = a.target_id ?? a.target;
    const id = raw == null ? "—" : String(raw);
    const details: string = a.details ?? "";
    const targetType: string = a.target_type ?? "";
    const { rows: r, interviews: iv, assessments: asm } = auditDataRef.current;
    if (/applicant/i.test(targetType)) {
      const match = r.find((x) => String(x.dbId) === id);
      if (match) return match.name;
    }
    if (/interview/i.test(targetType)) {
      const match = iv.find((x) => String(x.dbId) === id);
      if (match) return match.applicant;
    }
    if (/assessment/i.test(targetType)) {
      const match = asm.find((x) => x.name && details.includes(x.name));
      if (match) return match.name;
    }
    // Fall back to any known applicant name mentioned in the details text
    const knownNames = [
      ...new Set([
        ...r.map((x) => x.name),
        ...iv.map((x) => x.applicant),
        ...asm.map((x) => x.name),
      ]),
    ].filter((n): n is string => !!n && n.length > 2);
    const mentioned = knownNames.find((n) => details.includes(n));
    return mentioned ?? id;
  };

  const refreshAuditLog = () => {
    setAuditLoading(true);
    return auditLogApi
      .list({ module: "Applicant Management", per_page: 200 })
      .then((res) => {
        const entries: AuditEntry[] = (res.data ?? []).map((a: any) => {
          const ts: string | null = a.timestamp ?? a.occurred_at ?? a.logged_at ?? null;
          const d = ts ? ts.slice(0, 10) : isoOf(new Date());
          // ts is ISO8601 like 2026-07-20T09:12:00.000000Z — extract HH:MM with AM/PM via timeOf if needed
          let t = "";
          if (ts) {
            const isoTime = ts.slice(11, 16); // HH:MM
            t = timeOf(new Date(ts));
            // fallback to raw HH:MM:SS if parsing fails
            if (!t || t === "—") t = ts.slice(11, 19);
            if (!t) t = isoTime;
          } else {
            t = timeOf(new Date());
          }
          return {
            id: String(a.audit_log_id ?? a.id ?? Date.now()),
            date: d,
            time: t,
            actorName: a.user ?? a.actor_name ?? a.actor_role ?? "System",
            actorPosition: a.role ?? a.actor_role ?? "—",
            actorDepartment: a.department ?? a.actor_department ?? "—",
            actionType: (a.action ?? "Activity") as AuditEntry["actionType"],
            target: auditTargetLabel(a),
            module: a.module ?? a.module_name ?? "Applicant Management",
            details: a.details ?? "",
          };
        });
        setAuditLog(entries);
      })
      .catch(() => {
        // keep empty on failure — backend will be populated as actions occur
      })
      .finally(() => setAuditLoading(false));
  };

  useEffect(() => {
    refreshAuditLog();
  }, []);

  useEffect(() => {
    if (tab === "history") {
      refreshAuditLog();
    }
  }, [tab]);

  const addAudit = (
    entry: Omit<
      AuditEntry,
      "id" | "date" | "time" | "actorName" | "actorPosition" | "actorDepartment"
    >,
  ) => {
    const now = new Date();
    const next: AuditEntry = {
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      date: isoOf(now),
      time: timeOf(now),
      actorName: CURRENT_ACTOR.name,
      actorPosition: CURRENT_ACTOR.position,
      actorDepartment: CURRENT_ACTOR.department,
      ...entry,
    };
    // Optimistic local update for instant feedback
    setAuditLog((prev) => [next, ...prev]);
    // Re-sync with database after backend has persisted the real audit entry (via AuditLogger)
    window.setTimeout(() => {
      refreshAuditLog();
    }, 800);
  };

  const buildAuditReportData = (): ReportData => {
    const rowsForReport = auditSort.sorted.length ? auditSort.sorted : auditFiltered;
    const columns = [
      { header: "Date & Time", key: "datetime", width: "14%" },
      { header: "Performed By", key: "actor", width: "14%" },
      { header: "Position", key: "position", width: "14%" },
      { header: "Department", key: "dept", width: "12%" },
      { header: "Action", key: "action", width: "12%" },
      { header: "Applicant", key: "applicant", width: "12%" },
      { header: "Module", key: "module", width: "10%" },
      { header: "Details", key: "details", width: "22%" },
    ];
    const rowsData = rowsForReport.map((e) => ({
      datetime: `${e.date} ${e.time}`,
      actor: e.actorName,
      position: e.actorPosition,
      dept: e.actorDepartment,
      action: e.actionType,
      applicant: e.target,
      module: e.module,
      details: e.details,
    }));
    const filterSummary =
      auditSearch ||
      auditActionFilter !== "all" ||
      auditDeptFilter !== "all" ||
      auditActorFilter !== "all"
        ? `Filters — Action: ${auditActionFilter} | Dept: ${auditDeptFilter} | User: ${auditActorFilter}${auditSearch ? ` | Search: "${auditSearch}"` : ""}`
        : "All audit entries (no filters)";
    return {
      title: "History & Audit Report — Applicant Management",
      subtitle: `Oxford Suites Makati HRMS · ${new Date().toLocaleDateString("en-US", { dateStyle: "long" })} · ${filterSummary}`,
      columns,
      rows: rowsData,
      sensitive: true,
      summary: [
        { label: "Total Entries", value: auditLog.length },
        { label: "Filtered", value: rowsForReport.length },
        { label: "Generated", value: new Date().toLocaleString() },
      ],
    };
  };

  /** Every format is password-protected: picking one opens the password gate.
   *  Predefined applicant reports now export directly from the header
   *  MultiReportMenu — only the History tab's audit export still uses this gate. */
  const handleExportAuditReport = (format: ReportFormat) => {
    if (buildAuditReportData().rows.length === 0) {
      toast.error("No audit entries to export for current filters.");
      return;
    }
    setCsvPending({ kind: "audit", format });
    setCsvOpen(true);
  };

  const buildApplicantReportData = (r: (typeof reportOptions)[number]): ReportData => {
    // Department resolver — Core HCM master first (org-chart source of truth),
    // then static fallbacks. Mirrors deptForPosition / departmentOf used by the
    // ranking list, scheduler and review screen so the report can never drift
    // from the Organizational Chart's Department ↔ Position mapping.
    const deptOfPosition = (position: string) =>
      displayPositions.find((p) => p.title === position)?.department ??
      positions.find((p) => p.title === position)?.department ??
      jobs.find((j) => j.title === position)?.department ??
      "—";
    // Org-chart column arrangement: Position immediately followed by
    // Department (Employee → Position → Department → Status).
    const cols =
      r.id === "interview"
        ? [
            { header: "Applicant", key: "applicant" },
            { header: "Position", key: "position" },
            { header: "Department", key: "department" },
            { header: "Date", key: "date" },
            { header: "Time", key: "time" },
            { header: "Mode", key: "mode" },
            { header: "Interviewer", key: "interviewer" },
            { header: "Status", key: "status" },
          ]
        : r.id === "screening"
          ? [
              { header: "ID", key: "id" },
              { header: "Name", key: "name" },
              { header: "Position", key: "position" },
              { header: "Department", key: "department" },
              { header: "Email", key: "email" },
              { header: "Score", key: "score" },
              { header: "Status", key: "status" },
              { header: "Stage", key: "stage" },
            ]
          : [
              { header: "ID", key: "id" },
              { header: "Name", key: "name" },
              { header: "Position", key: "position" },
              { header: "Department", key: "department" },
              { header: "Email", key: "email" },
              { header: "Score", key: "score" },
              { header: "Status", key: "status" },
              { header: "Stage", key: "stage" },
              { header: "Applied", key: "appliedAt" },
            ];
    const byDeptThenPosition = (a: any, b: any) =>
      String(a.department ?? "").localeCompare(String(b.department ?? "")) ||
      String(a.position ?? "").localeCompare(String(b.position ?? "")) ||
      String(a.name ?? a.applicant ?? "").localeCompare(String(b.name ?? b.applicant ?? ""));
    let reportRows: Record<string, any>[];
    if (r.id === "interview") {
      reportRows = (interviews as any[])
        .map((i: any) => ({ ...i, department: deptOfPosition(i.position) }))
        .sort(byDeptThenPosition);
    } else {
      const data =
        r.id === "interview"
          ? interviews
          : rows.filter((a) =>
              r.id === "passed"
                ? a.score >= passing
                : r.id === "position" || r.id === "status"
                  ? true
                  : true,
            );
      reportRows = (data as any[])
        .map((a: any) => ({ ...a, department: deptOfPosition(a.position) }))
        .sort(byDeptThenPosition);
    }
    const scopeParts = [
      `Position: ${positionFilter}`,
      `Status: ${statusFilter}`,
      `Stage: ${stageFilter}`,
    ];
    const departmentsCovered = new Set(
      reportRows.map((x: any) => x.department).filter((d) => d && d !== "—"),
    ).size;
    return {
      title: `Applicant Management — ${r.title}`,
      subtitle: `Oxford Suites Makati HRMS · ${new Date().toLocaleDateString()} · Predefined report: ${r.title} · ${scopeParts.join(" | ")}`,
      columns: cols,
      rows: reportRows as any,
      // Same security logic as every other module: applicant rows carry PII
      // (names + emails) so the export must be password-gated like the roster.
      sensitive: true,
      summary: [
        { label: "Total Applicants", value: rows.length },
        {
          label: "Passed Screening",
          value: rows.filter((a) => a.score >= passing).length,
        },
        { label: "Interviews Scheduled", value: interviews.length },
        { label: "Departments Covered", value: departmentsCovered },
        { label: "Rows in Report", value: reportRows.length },
      ],
    };
  };

  const confirmCsvExport = async (password: string) => {
    if (!csvPending) return;
    setCsvBusy(true);
    try {
      const data = buildAuditReportData();
      await exportReport(data, csvPending.format, { password });
      const { zipName } = describeExport(data, csvPending.format);
      toast.success(
        `${data.title} exported as password-protected ${csvPending.format.toUpperCase()} (${zipName}).`,
      );
      setCsvOpen(false);
      setCsvPending(null);
    } catch (e) {
      console.error("Protected export failed:", e);
      toast.error(e instanceof Error ? e.message : "Protected export failed.");
    } finally {
      setCsvBusy(false);
    }
  };

  /** Load verification documents (with their verification results) whenever
   *  the review dialog opens for an applicant. */
  useEffect(() => {
    if (!review) {
      setReviewDocVerifications({});
      return;
    }
    let cancelled = false;
    setReviewDocsLoading(true);
    applicantDocumentsApi
      .list(review.dbId ?? review.id)
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, ApiApplicantDocument> = {};
        (res?.data ?? []).forEach((doc) => {
          map[String(doc.applicant_document_id)] = doc;
        });
        setReviewDocVerifications(map);
      })
      .catch((e) => {
        if (!cancelled) console.warn("Could not load verification documents:", e);
      })
      .finally(() => {
        if (!cancelled) setReviewDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [review?.id]);

  /** Manually overrides / resolves a supporting-document discrepancy (HR review). */
  const overrideDocumentDiscrepancy = async (doc: ApiApplicantDocument, reason?: string) => {
    const key = String(doc.applicant_document_id);
    setOverrideDocBusy(true);
    try {
      const updated = await applicantDocumentsApi.override(doc.applicant_document_id, reason);
      setReviewDocVerifications((prev) => ({ ...prev, [key]: updated }));
      toast.success("Discrepancy resolved — document marked as Verified.");
      setOverrideDocFor(null);
      setOverrideDocReason("");
      if (review?.dbId) {
        const res = await applicantsApi.recomputeScreening(review.dbId);
        const updatedApplicant = transformApiApplicant(res.applicant);
        setRows((prev) => prev.map((r) => (r.id === updatedApplicant.id ? updatedApplicant : r)));
        setReview((prev) => (prev && prev.id === updatedApplicant.id ? updatedApplicant : prev));
      }
    } catch (e: any) {
      console.warn("Override failed:", e);
      toast.error(e?.message || "Could not resolve the discrepancy.");
    } finally {
      setOverrideDocBusy(false);
    }
  };

  /** Re-runs supporting-document verification against the resume claims. */
  const reverifyDocument = async (doc: ApiApplicantDocument) => {
    const key = String(doc.applicant_document_id);
    setReverifyingDocId(key);
    try {
      const updated = await applicantDocumentsApi.verify(doc.applicant_document_id);
      setReviewDocVerifications((prev) => ({ ...prev, [key]: updated }));
      toast.success(`Re-verification complete: ${updated.verification_status ?? "PENDING"}`);
      // The backend already re-includes the fresh verdict in the ranking, so
      // pull the recomputed percentage/status for the row + open dialog.
      if (review?.dbId) {
        const res = await applicantsApi.recomputeScreening(review.dbId);
        const updatedApplicant = transformApiApplicant(res.applicant);
        setRows((prev) => prev.map((r) => (r.id === updatedApplicant.id ? updatedApplicant : r)));
        setReview((prev) => (prev && prev.id === updatedApplicant.id ? updatedApplicant : prev));
      }
    } catch (e) {
      console.warn("Re-verification failed:", e);
      toast.error("Could not re-verify the document. Is the NLP service online?");
    } finally {
      setReverifyingDocId(null);
    }
  };

  /**
   * Recomputes the applicant's screening with the CURRENT supporting-document
   * evidence (NLP blends the resume score with the documents score), then
   * refreshes the row + any open dialog so Candidate Ranking, the Top 5 list,
   * the table percentage and the official status all reflect the verification.
   */
  const recomputeRanking = async (a: Applicant) => {
    if (!a.dbId) return;
    setRecomputingRanking(true);
    try {
      const res = await applicantsApi.recomputeScreening(a.dbId);
      const updated = transformApiApplicant(res.applicant);
      setRows((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setReview((prev) => (prev && prev.id === updated.id ? updated : prev));
      toast.success(
        `Ranking recomputed: ${Math.round(updated.score)}% — ${statusMeta[updated.status].label}`,
      );
    } catch (e) {
      console.error("Ranking recompute failed:", e);
      toast.error("Could not recompute the ranking. Is the NLP service online?");
    } finally {
      setRecomputingRanking(false);
    }
  };

  /**
   * Stages hidden from the active pipeline lists.
   * Hired applicants move to New Hire Onboarding and are no longer shown.
   * Rejected applicants REMAIN visible in the list — they are simply labelled
   * as "Rejected" (with their decision actions locked).
   */
  const hiddenStages = ["Hired"];
  const isHiddenStage = (a: Applicant) => hiddenStages.includes(a.stage);

  /** Stages where the hiring decision is already made — these applicants can
   *  no longer be accepted & scheduled, rejected, or referred to another role
   *  from the applicant list review. */
  const LOCKED_ACTION_STAGES: Applicant["stage"][] = [
    "Interview Scheduled",
    "Assessed",
    "Assessment Test",
    "Practical Test",
    "Final Interview",
    "Final Evaluation",
    "Accepted",
    "Offer",
    "Rejected",
  ];
  const isActionLocked = (a: Applicant) => LOCKED_ACTION_STAGES.includes(a.stage);

  /** Interviews can be rescheduled only while they are still open: not yet
   *  completed and not yet assessed. A completed interview is final — HR moves
   *  the applicant on by sending the assessment test. Cancelled interviews stay
   *  re-bookable (reschedule reactivates them). */
  const isInterviewLocked = (i: {
    status: string;
    applicant: string;
    applicantId?: string;
    applicantDbId?: number;
    round?: "Initial" | "Final";
  }): boolean => {
    if (i.status === "Cancelled") return false;
    // Completed is final, whether or not an assessment record exists yet.
    if (i.status === "Completed") return true;
    // An assessment record means the interview is truly done — locking it
    // protects the saved scorecard from being orphaned. Only the same round
    // counts: an Initial scorecard must not lock the Final booking.
    const round = i.round ?? "Initial";
    if (
      assessments.some(
        (x) =>
          (x.round ?? "Initial") === round &&
          (i.applicantDbId !== undefined && x.applicantDbId !== undefined
            ? i.applicantDbId === x.applicantDbId
            : i.applicantId && x.applicantId
              ? i.applicantId === x.applicantId
              : x.name === i.applicant),
      )
    )
      return true;
    const src = rows.find((r) => matchesInterviewApplicant(i, r));
    if (!src) return false;
    return [
      "Assessed",
      "Assessment Test",
      "Practical Test",
      "Final Evaluation",
      "Offer",
      "Hired",
      "Rejected",
    ].includes(src.stage);
  };

  /** Applicants who have moved past assessment (Offer / Accepted / Hired /
   *  Rejected) no longer belong in the assessment list. */
  const noLongerAssessable = (a: Applicant) =>
    ["Offer", "Accepted", "Hired", "Rejected"].includes(a.stage);

  const distribution = useMemo(() => {
    const scoped =
      positionFilter === "all" ? rows : rows.filter((a) => a.position === positionFilter);
    return (Object.keys(statusMeta) as ApplicantStatus[]).map((k) => ({
      key: k,
      name: statusMeta[k].label,
      value: scoped.filter((a) => a.status === k).length,
    }));
  }, [rows, positionFilter]);

  const screenedTotal = distribution.reduce((t, d) => t + d.value, 0);
  const screeningMatchRate = screenedTotal
    ? Math.round(((distribution.find((d) => d.key === "fit")?.value ?? 0) / screenedTotal) * 100)
    : 0;

  /** Applicants whose ranking percentage includes verified document evidence
   *  (a COE / Certificate / Credential was compared against the resume claims). */
  const documentVerifiedTotal = useMemo(
    () =>
      rows.filter((a) =>
        ["VERIFIED", "PARTIAL", "DISCREPANCY"].includes(
          (a.screening_detail?.document_verification?.status ?? "").toUpperCase(),
        ),
      ).length,
    [rows],
  );

  const topFiveToday = useMemo(
    () =>
      [...rows]
        .filter((a) => !isHiddenStage(a))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5),
    [rows, isHiddenStage],
  );

  const filtered = rows.filter((a) => {
    if (isHiddenStage(a)) return false;
    if (positionFilter !== "all" && a.position !== positionFilter) return false;
    if (statusFilter !== "all" && a.status !== statusFilter) return false;
    if (stageFilter !== "all" && a.stage !== stageFilter) return false;
    if (rankingFilter === "passed" && a.score < passing) return false;
    if (
      rankingFilter === "ready" &&
      !(a.stage === "Interview Scheduled" && !assessments.some((x) => x.applicantId === a.id))
    )
      return false;
    if (
      search &&
      !`${a.name} ${a.email} ${a.position}`.toLowerCase().includes(search.toLowerCase())
    )
      return false;
    return true;
  });

  /** Switches to the applicant list, applies a quick metric filter, and scrolls it into view. */
  const goToApplicants = (filter: "all" | "passed" | "ready") => {
    setTab("ranking");
    setRankingFilter(filter);
    if (filter === "all") {
      setPositionFilter("all");
      setStatusFilter("all");
      setStageFilter("all");
      setSearch("");
    }
    window.setTimeout(() => {
      applicantListRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  };

  /** Screening Results legend → filters the Screening Queue by that screening
   *  status (Perfect for the Job, Fit for other Job, Invalid credential,
   *  Not fitted to Job) and scrolls the queue table into view. */
  const goToStatus = (status: ApplicantStatus) => {
    setTab("screening");
    setRankingFilter("all");
    setStatusFilter(status);
    setStageFilter("all");
    setPositionFilter("all");
    setSearch("");
    window.setTimeout(() => {
      screeningQueueRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  };

  /** Opens the Interview Pipeline section, focused on today — the booking date
   *  follows today and the Pipeline Overview lists every applicant scheduled
   *  for today. */
  const goToTodayInterviews = () => {
    setTab("scheduling");
    setSchedule((s) => ({ ...s, date: TODAY_ISO }));
    const d = new Date(`${TODAY_ISO}T00:00:00`);
    setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    // Pipeline Overview → only the candidates booked for today.
    setPipelineScheduledDate(TODAY_ISO);
    setPipelineStage("all");
    setPipelinePosition("all");
    setPipelineResult("all");
    setPipelineSearch("");
    window.setTimeout(() => {
      pipelineListRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  /** Metric → "New Applications": opens the Application stage list filtered to
   *  fresh Screened applicants (screening done, no hiring decision yet). */
  const goToNewApplicants = () => {
    setTab("ranking");
    setStageFilter("Screened");
    setRankingFilter("all");
    setStatusFilter("all");
    setPositionFilter("all");
    setSearch("");
    window.setTimeout(() => {
      applicantListRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  /** Metric → "Perfect for the Job": opens the Screening Queue filtered to
   *  candidates the screener marked perfect for the job (status = fit). */
  const goToPerfectForJob = () => goToStatus("fit");

  /** "Calendar" button in Interview Stage — switches to Scheduling week view,
   *  anchors the calendar on that interview's date, and scrolls/highlights it. */
  const viewScheduledInCalendar = (a: Applicant) => {
    const iv =
      interviews.find((i) => matchesInterviewApplicant(i, a) && i.status !== "Cancelled") ??
      interviews.find((i) => matchesInterviewApplicant(i, a));
    setTab("scheduling");
    setScheduleView("week");
    if (iv?.date) {
      weekScrollAnchor.current = "";
      setInterviewWeekAnchor(iv.date);
      setFocusedInterviewId(iv.id);
    } else {
      setFocusedInterviewId(null);
    }
  };

  /** Clicking a booked block on the Week calendar opens Book an Interview.
   *  Completed/locked bookings open in read-only inspection mode. */
  const openBookingFromCalendar = (iv: Interview) => {
    if (!isInterviewLocked(iv)) {
      setBookingReadOnly(null);
      rescheduleInterview(iv);
      return;
    }
    const src = rows.find((r) => matchesInterviewApplicant(iv, r));
    const dept = src
      ? (displayPositions.find((p) => p.title === src.position)?.department ??
        positions.find((p) => p.title === src.position)?.department ??
        jobs.find((j) => j.id === src.jobId)?.department)
      : undefined;
    const known = dept && displayDepartments.some((d) => d.name === dept) ? dept : "all";
    const startMins = parseInterviewTimeToMinutes(iv.time);
    const step = Math.max(5, slotSettings.intervalMinutes);
    const endMins =
      iv.endTime && startMins !== null
        ? parseInterviewTimeToMinutes(iv.endTime)
        : startMins !== null
          ? (startMins + step) % (24 * 60)
          : null;
    setCustomTime(
      startMins !== null ? minutesToInputTime(startMins) : DEFAULT_SLOT_SETTINGS.startTime,
    );
    setCustomEnd(endMins !== null ? minutesToInputTime(endMins) : "");
    setScheduleDept(known);
    setSchedule({
      applicant: iv.applicant,
      applicantId: src?.id ?? iv.applicantId ?? "",
      applicantDbId: src?.dbId ?? iv.applicantDbId ?? null,
      date: iv.date,
      time: iv.time || slotsForSelected[0]!,
      endTime: endMins !== null ? formatMinutesAsTime(endMins) : "",
      mode: iv.mode,
      interviewer: iv.interviewer,
      facilityId:
        iv.mode === "Virtual" ? "" : (facilities.find((f) => f.name === iv.facilityName)?.id ?? ""),
      round: iv.round ?? "Initial",
    });
    setRescheduling(null);
    setBookingReadOnly(iv);
    setBookingFocus(true);
  };

  const applicantSort = useSort(filtered, {
    name: (a) => a.name,
    contact: (a) => a.email,
    position: (a) => a.position,
    applied: (a) => a.appliedAt,
    score: (a) => a.score,
    status: (a) => statusMeta[a.status].label,
    stage: (a) => a.stage,
  });

  const setStage = (id: string, stage: Applicant["stage"]) =>
    setRows((prev) => prev.map((a) => (a.id === id ? { ...a, stage } : a)));

  /** Accepting an assessment hands the applicant to New Hire Onboarding as pre-onboarding. */
  const acceptAssessment = async (r: AssessmentResult) => {
    const applicant = rows.find((a) => a.id === r.applicantId);
    setStage(r.applicantId, "Hired");
    addAudit({
      actionType: "Assessment Accepted",
      target: r.name,
      module: "Applicant Management",
      details: `Accepted after assessment (${r.total}%) and sent to New Hire Onboarding`,
    });
    hireStore.setPending({
      name: r.name,
      position: r.position,
      department: positions.find((p) => p.title === r.position)?.department ?? "",
      email: applicant?.email ?? "",
      phone: applicant?.phone ?? "",
      ...(applicant?.dbId !== undefined ? { applicantId: applicant.dbId } : {}),
    });
    setAssessments((prev) => prev.filter((a) => a.applicantId !== r.applicantId));
    toast.success(`${r.name} accepted — creating their pre-onboarding record`);

    try {
      const appId = applicant?.dbId ?? r.applicantId;
      await applicantsApi.hire(appId);
    } catch (e) {
      console.warn("Could not advance applicant stage on database API:", e);
    }

    navigate({ to: `/${role}/onboarding` });
  };

  /** Rejecting an assessment keeps the record in the list, only labelled as
   *  "Rejected" — the assessment history must remain visible. */
  const rejectAssessment = async (r: AssessmentResult) => {
    const applicant = rows.find((a) => a.id === r.applicantId);
    setStage(r.applicantId, "Rejected");
    addAudit({
      actionType: "Assessment Rejected",
      target: r.name,
      module: "Applicant Management",
      details: `Rejected after assessment (${r.total}%)`,
    });
    toast.success(`${r.name} rejected after assessment`);

    try {
      if (applicant?.dbId) {
        await applicantsApi.update(applicant.dbId, { stage: "Rejected" });
      }
    } catch (e) {
      console.warn("Could not update applicant stage on database API:", e);
    }
  };

  /** Applies the offer fields returned by the offer endpoints to the local
   *  pipeline row, so the banner / buttons reflect the saved state at once. */
  const applyOfferResult = (api: ApiApplicant) => {
    const nextPosition = api.job_post?.title;
    setRows((prev) =>
      prev.map((a) => {
        if (a.dbId !== api.applicant_id) return a;
        const position = nextPosition || a.position;
        return {
          ...a,
          stage: api.stage,
          position,
          jobId: String(api.job_post_id || a.jobId),
          requiresPractical: requiresPractical(position, api.job_post?.requires_practical),
          requiresAssessment: requiresAssessment(position, api.job_post?.requires_assessment),
          requiresFinalInterview: requiresFinalInterview(
            position,
            api.job_post?.requires_final_interview,
          ),
          offerStatus: api.offer_status ?? null,
          offerSentAt: api.offer_sent_at ?? null,
          offerExpiresAt: api.offer_expires_at ?? null,
          offerStartDate: api.offer_start_date ?? null,
          offerDaysLeft: api.offer_days_left ?? null,
          offerResponseChannel: api.offer_response_channel ?? null,
          offerResponseNote: api.offer_response_note ?? null,
          offerRespondedAt: api.offer_responded_at ?? null,
          offerResponseRecordedBy: api.offer_response_recorded_by ?? null,
        };
      }),
    );
  };

  /** Opens the wage offer dialog before sending the offer email to the applicant.
   *  After a final-evaluation decision (Passed / Recommend to another Position),
   *  HR enters the monthly wage and starts the 7-day response window. */
  const openSendOfferDialog = (a: Applicant) => {
    setSendingOfferFor(a);
    setOfferSalary("");
    setOfferDetails("");
  };
  /** Sends the offer email with the specified wage. */
  const sendOfferEmail = async (
    a: Applicant,
    salary: number,
    details?: string,
  ): Promise<boolean> => {
    if (!a.dbId) {
      toast.error("This applicant has no database record — cannot send the offer email.");
      return false;
    }
    try {
      const saved = await applicantsApi.sendOffer(a.dbId, {
        salary,
        ...(details ? { details } : {}),
      });
      applyOfferResult(saved);
      addAudit({
        actionType: "Offer Email Sent",
        target: a.name,
        module: "Applicant Management",
        details: `Offer emailed to the applicant with monthly wage PHP ${salary.toLocaleString()} — 7-day response window before the offer is treated as declined.`,
      });
      toast.success(`Offer email sent to ${a.name}`, {
        description:
          "The applicant has 7 days to respond — an unanswered offer is treated as a declined applicant (Failed).",
      });
      return true;
    } catch (e) {
      reportStageSaveFailure("Offer email", e);
      return false;
    }
  };

  const resetOfferResponseForm = () => {
    setOfferResponseChannel("");
    setOfferResponseNote("");
  };

  /** Opens the accept dialog and resets the reply-medium fields. */
  const openAcceptOffer = (a: Applicant) => {
    resetOfferResponseForm();
    setAcceptOfferFor(a);
    setAcceptOfferDate(isoOf(new Date()));
  };

  /** Opens the decline dialog and resets the reply-medium fields. */
  const openDeclineOffer = (a: Applicant) => {
    resetOfferResponseForm();
    setDeclineOfferFor(a);
  };

  /** Accepts the applicant from the Final Evaluation modal: HR records how the
   *  reply arrived plus the agreed start-of-work date — that date anchors New
   *  Hire Onboarding ("Days of Work"). */
  const acceptApplicantOffer = async (
    a: Applicant,
    startDate: string,
    channel: OfferResponseChannel | "",
    note: string,
  ) => {
    if (!a.dbId) {
      toast.error("This applicant has no database record — cannot accept.");
      return;
    }
    if (!channel) {
      toast.error("Select how the applicant replied (Email / SMS / Call / In person).");
      return;
    }
    setOfferActionBusy(true);
    try {
      const saved = await applicantsApi.respondToOffer(a.dbId, {
        response: "accepted",
        start_date: startDate,
        channel,
        note: note.trim() || undefined,
      });
      applyOfferResult(saved);
      addAudit({
        actionType: "Offer Accepted",
        target: a.name,
        module: "Applicant Management",
        details: `Accepted the offer — replied via ${channel}${
          note.trim() ? ` (${note.trim()})` : ""
        } — start of work ${startDate}. Sent to New Hire Onboarding as Pre-onboarding.`,
      });
      setAcceptOfferFor(null);
      setDeclineOfferFor(null);
      resetOfferResponseForm();
      setViewingFinal(null);
      setFinalizing(null);
      // The Pre-onboarding record is created on the server the moment the
      // offer is accepted (idempotent per applicant), so no in-memory handoff
      // is needed — just refresh the New Hire list so it shows on arrival.
      void hireStore.refresh();
      toast.success(`${a.name} accepted — added to New Hire Onboarding`, {
        description: `Replied via ${channel} · start of work ${startDate} — filed under Pre-onboarding; the days-of-work count runs from this date.`,
      });
      // Hired closes the pipeline — refresh so the progress bar shows it at once.
      syncAfterStageChange();
      navigate({ to: `/${role}/onboarding` });
    } catch (e) {
      reportStageSaveFailure("Offer acceptance", e);
    } finally {
      setOfferActionBusy(false);
    }
  };

  /** Records the applicant's declined reply (or an expired 7-day window):
   *  the applicant is failed in the pipeline — no onboarding. */
  const declineApplicantOffer = async (
    a: Applicant,
    channel: OfferResponseChannel | "",
    note: string,
  ) => {
    if (!a.dbId) {
      toast.error("This applicant has no database record — cannot decline.");
      return;
    }
    if (!channel) {
      toast.error("Select how the applicant replied (Email / SMS / Call / In person).");
      return;
    }
    setOfferActionBusy(true);
    try {
      const saved = await applicantsApi.respondToOffer(a.dbId, {
        response: "declined",
        channel,
        note: note.trim() || undefined,
      });
      applyOfferResult(saved);
      addAudit({
        actionType: "Offer Declined",
        target: a.name,
        module: "Applicant Management",
        details: `Declined the offer — replied via ${channel}${
          note.trim() ? ` (${note.trim()})` : ""
        } — recorded as Failed in the Pipeline Overview.`,
      });
      setDeclineOfferFor(null);
      resetOfferResponseForm();
      setViewingFinal(null);
      setFinalizing(null);
      toast.success(`${a.name} declined — marked as Failed in the pipeline`);
      // The pipeline closed — refresh so the progress bar shows it at once.
      syncAfterStageChange();
    } catch (e) {
      reportStageSaveFailure("Offer decline", e);
    } finally {
      setOfferActionBusy(false);
    }
  };

  /* Function 2: Move to Specific Stage */
  const openMoveToStage = async (a: Applicant) => {
    if (!isSuperAdmin) {
      toast.error("Only a Super Admin may move an applicant across stages.");
      return;
    }
    // Read the applicant fresh: the list is refreshed in the background, so a
    // stale row can still say "Screened" after an interview was scheduled.
    let current = a;
    if (a.dbId) {
      try {
        current = transformApiApplicant(await applicantsApi.get(a.dbId));
        setRows((prev) => prev.map((r) => (r.dbId === current.dbId ? current : r)));
      } catch (e) {
        console.warn("Could not refresh applicant before moving stage:", e);
      }
    }
    setMoveToStageFor(current);
    setMoveToStageReason("");
    // Prefill an option that actually exists in the target list.
    setMoveToStageTarget(
      RETURN_TARGET_STAGES.some((s) => s.value === current.stage)
        ? (current.stage as ReturnTargetStage)
        : current.stage === "Offer" || current.stage === "Hired"
          ? "Final Evaluation"
          : "Screened",
    );
  };

  const confirmMoveToStage = async () => {
    const a = moveToStageFor;
    if (!a?.dbId) return;
    const reason = moveToStageReason.trim();
    if (reason.length < 5) {
      toast.error("Please provide a reason of at least 5 characters.");
      return;
    }
    setMoveToStageBusy(true);
    try {
      const saved = await applicantsApi.moveToStage(a.dbId, {
        target_stage: moveToStageTarget,
        reason,
      });
      const updated = transformApiApplicant(saved);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      toast.success(`${a.name} moved to ${moveToStageTarget}`);
      setMoveToStageFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Move to stage", e);
    } finally {
      setMoveToStageBusy(false);
    }
  };

  /* Function 3: Reopen Application */
  const openReopen = (a: Applicant) => {
    if (!isSuperAdmin) {
      toast.error("Only a Super Admin may reopen a closed application.");
      return;
    }
    setReopenFor(a);
    setReopenReason("");
    const allowed =
      a.allowedReturnStages && a.allowedReturnStages.length > 0
        ? a.allowedReturnStages
        : ["Screened", "Accepted"];
    const defaultStage = (allowed[allowed.length - 1] as ReturnTargetStage) || "Screened";
    setReopenTarget(defaultStage);
  };

  const confirmReopen = async () => {
    const a = reopenFor;
    if (!a?.dbId) return;
    const reason = reopenReason.trim();
    if (reason.length < 5) {
      toast.error("Please provide a reason of at least 5 characters.");
      return;
    }
    setReopenBusy(true);
    try {
      const saved = await applicantsApi.reopen(a.dbId, {
        target_stage: reopenTarget,
        reason,
      });
      const updated = transformApiApplicant(saved);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      setViewingApplicant((prev) => (prev && prev.dbId === updated.dbId ? updated : prev));
      toast.success(`Application reopened for ${a.name} at ${reopenTarget}`);
      setReopenFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Reopen application", e);
    } finally {
      setReopenBusy(false);
    }
  };

  /* Function 4: Correct Hiring Decision */
  const openCorrectHiring = (a: Applicant) => {
    if (!isSuperAdmin) {
      toast.error("Only a Super Admin may correct a hiring decision.");
      return;
    }
    setCorrectHiringFor(a);
    setCorrectHiringReason("");
    setCorrectHiringType("no_show");
    setCorrectHiringCooldown(true);
  };

  const confirmCorrectHiring = async () => {
    const a = correctHiringFor;
    if (!a?.dbId) return;
    const reason = correctHiringReason.trim();
    if (reason.length < 5) {
      toast.error("Please provide a reason of at least 5 characters.");
      return;
    }
    setCorrectHiringBusy(true);
    try {
      const saved = await applicantsApi.correctHiring(a.dbId, {
        correction_type: correctHiringType,
        reason,
        apply_cooldown: correctHiringCooldown,
      });
      const updated = transformApiApplicant(saved);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      toast.success(`Hiring decision corrected for ${a.name}`);
      setCorrectHiringFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Correct hiring decision", e);
    } finally {
      setCorrectHiringBusy(false);
    }
  };

  /* Function 5: Archive Applicant */
  const openArchive = (a: Applicant) => {
    setArchiveFor(a);
    setArchiveReason("");
  };

  const confirmArchive = async () => {
    const a = archiveFor;
    if (!a?.dbId) return;
    const reason = archiveReason.trim();
    if (reason.length < 3) {
      toast.error("Please provide an archive reason.");
      return;
    }
    setArchiveBusy(true);
    try {
      const res = await applicantsApi.archive(a.dbId, { reason });
      const updated = transformApiApplicant(res.data);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      setViewingApplicant((prev) => (prev && prev.dbId === updated.dbId ? updated : prev));
      toast.success(`${a.name} archived`);
      setArchiveFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Archive applicant", e);
    } finally {
      setArchiveBusy(false);
    }
  };

  /* Function 6: Restore Applicant */
  const openRestore = (a: Applicant) => {
    setRestoreFor(a);
    setRestoreReason("");
  };

  const confirmRestore = async () => {
    const a = restoreFor;
    if (!a?.dbId) return;
    const reason = restoreReason.trim();
    if (reason.length < 3) {
      toast.error("Please provide a restoration reason.");
      return;
    }
    setRestoreBusy(true);
    try {
      const res = await applicantsApi.restore(a.dbId, { reason });
      const updated = transformApiApplicant(res.data);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      setViewingApplicant((prev) => (prev && prev.dbId === updated.dbId ? updated : prev));
      toast.success(`${a.name} restored from archive`);
      setRestoreFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Restore applicant", e);
    } finally {
      setRestoreBusy(false);
    }
  };

  /* Function 7: Block Applicant */
  const openBlock = (a: Applicant) => {
    if (!isSuperAdmin) {
      toast.error("Only a Super Admin may block an applicant.");
      return;
    }
    setBlockFor(a);
    setBlockReason("");
    setBlockScope("all_jobs");
    setBlockExpiresAt("");
  };

  const confirmBlock = async () => {
    const a = blockFor;
    if (!a?.dbId) return;
    const reason = blockReason.trim();
    if (reason.length < 5) {
      toast.error("Please enter a blocking reason (at least 5 characters).");
      return;
    }
    setBlockBusy(true);
    try {
      const res = await applicantsApi.block(a.dbId, {
        reason,
        scope: blockScope,
        expires_at: blockExpiresAt || null,
      });
      const updated = transformApiApplicant(res.data);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      setViewingApplicant((prev) => (prev && prev.dbId === updated.dbId ? updated : prev));
      toast.warning(`${a.name} has been restricted from recruitment`);
      setBlockFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Block applicant", e);
    } finally {
      setBlockBusy(false);
    }
  };

  /* Function 8: Unblock Applicant */
  const openUnblock = (a: Applicant) => {
    if (!isSuperAdmin) {
      toast.error("Only a Super Admin may lift a recruitment restriction.");
      return;
    }
    setUnblockFor(a);
    setUnblockReason("");
  };

  const confirmUnblock = async () => {
    const a = unblockFor;
    if (!a?.dbId) return;
    const reason = unblockReason.trim();
    if (reason.length < 5) {
      toast.error("Please enter a reason for lifting the restriction (at least 5 characters).");
      return;
    }
    setUnblockBusy(true);
    try {
      const res = await applicantsApi.unblock(a.dbId, { reason });
      const updated = transformApiApplicant(res.data);
      setRows((prev) => prev.map((r) => (r.dbId === updated.dbId ? updated : r)));
      setViewingApplicant((prev) => (prev && prev.dbId === updated.dbId ? updated : prev));
      toast.success(`Recruitment restriction lifted for ${a.name}`);
      setUnblockFor(null);
      await loadApplicantRecords();
    } catch (e) {
      reportStageSaveFailure("Unblock applicant", e);
    } finally {
      setUnblockBusy(false);
    }
  };

  /** Accept → prefill the scheduler and jump to the Interview Scheduling tab. */
  const acceptAndSchedule = (a: Applicant) => {
    // "Accepted" applicants are exactly the ones this action is for — only
    // block stages past the decision point (assessed, offered, hired, rejected).
    if (a.stage !== "Accepted" && isActionLocked(a)) return;
    // Prefer DB-backed positions so the department filter matches the
    // "1. Select Applicant" list; fall back to the static lookups.
    const dept =
      displayPositions.find((p) => p.title === a.position)?.department ??
      positions.find((p) => p.title === a.position)?.department ??
      jobs.find((j) => j.id === a.jobId)?.department;
    const known = dept && displayDepartments.some((d) => d.name === dept) ? dept : "all";
    setScheduleDept(known);
    setSchedule((s) => ({
      ...s,
      applicant: a.name,
      applicantId: a.id,
      applicantDbId: a.dbId ?? null,
    }));
    setBookingFocus(true);
    // Accepted applicants (stage) become selectable for interview booking
    setStage(a.id, "Accepted");
    closeReview();
    setTab("scheduling");
    toast.success(`${a.name} moved to scheduling`, {
      description: "Pick a suggested date and slot on the interview calendar.",
    });

    try {
      if (a.dbId) applicantsApi.update(a.dbId, { stage: "Accepted" });
    } catch (e) {
      console.warn("Could not mark applicant as Accepted on database API:", e);
    }
  };

  /** Reschedule — prefills the Book an Interview card with the current interview data
   *  (department, applicant, date, time slot, mode, interviewer) and updates the
   *  existing record when confirmed. */
  const rescheduleInterview = (i: Interview) => {
    if (isInterviewLocked(i)) return;
    const src = rows.find((r) => matchesInterviewApplicant(i, r));
    const dept = src
      ? (displayPositions.find((p) => p.title === src.position)?.department ??
        positions.find((p) => p.title === src.position)?.department ??
        jobs.find((j) => j.id === src.jobId)?.department)
      : undefined;
    const known = dept && displayDepartments.some((d) => d.name === dept) ? dept : "all";
    // The time inputs carry the booked start — the end auto-fills to start +
    // interval when the interview has none, and stays editable after.
    const slotTime = i.time || slotsForSelected[0]!;
    const startMins = parseInterviewTimeToMinutes(i.time);
    const step = Math.max(5, slotSettings.intervalMinutes);
    const endMins =
      i.endTime && startMins !== null
        ? parseInterviewTimeToMinutes(i.endTime)
        : startMins !== null
          ? (startMins + step) % (24 * 60)
          : null;
    const endLabel = endMins !== null ? formatMinutesAsTime(endMins) : "";
    setCustomTime(
      startMins !== null ? minutesToInputTime(startMins) : DEFAULT_SLOT_SETTINGS.startTime,
    );
    setCustomEnd(endMins !== null ? minutesToInputTime(endMins) : "");
    setScheduleDept(known);
    setSchedule({
      applicant: i.applicant,
      applicantId: src?.id ?? i.applicantId ?? "",
      applicantDbId: src?.dbId ?? i.applicantDbId ?? null,
      date: i.date,
      time: slotTime,
      endTime: endLabel,
      mode: i.mode,
      interviewer: scheduleInterviewers.some((s) => s.name === i.interviewer)
        ? i.interviewer
        : (scheduleInterviewers[0]?.name ?? i.interviewer),
      // Carry the reserved facility over when rescheduling (mock tracker).
      facilityId:
        i.mode === "Virtual" ? "" : (facilities.find((f) => f.name === i.facilityName)?.id ?? ""),
      round: i.round ?? "Initial",
    });
    // Point the interview calendar at the month of the scheduled date so the
    // booked day is immediately visible/highlighted.
    const d = new Date(`${i.date}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    setRescheduling(i);
    setBookingFocus(true);
    setTab("scheduling");
    toast.success(`Rescheduling ${i.applicant}`, {
      description: `Current: ${i.date} · ${i.time} — pick a new date and slot.`,
    });
  };

  /** Maps the interviewer chosen in "Book an Interview" to the matching
   *  system user, so the interview Assessor defaults to that same person.
   *  Falls back to a word-overlap match when the stored name is ordered,
   *  punctuated or titled differently ("Chef Gabriel Mendoza" vs
   *  "Gabriel Mendoza"). */
  const assessorIdForInterviewer = (interviewerName?: string | null): string => {
    const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ");
    const titles = new Set([
      "chef",
      "mr",
      "mrs",
      "ms",
      "miss",
      "dr",
      "engr",
      "atty",
      "sir",
      "maam",
      "madam",
      "capt",
      "prof",
    ]);
    const coreWords = (v: string) => {
      const words = norm(v).split(" ").filter(Boolean);
      const stripped = words.filter((w) => !titles.has(w.replace(/[.]/g, "")));
      return stripped.length > 0 ? stripped : words;
    };
    const wanted = norm(interviewerName ?? "");
    if (!wanted) return "";
    const exact = assessors.find((u) => norm(u.full_name ?? "") === wanted);
    if (exact) return String(exact.system_user_id);
    const wantedWords = coreWords(wanted);
    const loose = assessors.find((u) => {
      const words = coreWords(u.full_name ?? "");
      if (words.length === 0 || wantedWords.length === 0) return false;
      const [short, long] =
        wantedWords.length <= words.length ? [wantedWords, words] : [words, wantedWords];
      const longSet = new Set(long);
      return short.every((w) => longSet.has(w));
    });
    return loose ? String(loose.system_user_id) : "";
  };

  /** Opens the interview assessment dialog for an applicant — shared by the
   *  Pipeline Overview interview cell and the applicant View screen.
   *  The Interviewer is pre-filled with the logged-in staff member (the person
   *  processing the interview); when the booking names a different interviewer
   *  that person is used instead. Required to save the interview. */
  const startInterviewFor = (a: Applicant, round: "Initial" | "Final" = "Initial") => {
    setEvalRound(round);
    setEvaluating(a);
    setEvalScores(Object.fromEntries(assessmentCriteria.map((c) => [c, 4])));
    setEvalComments({});
    setEvalResult(null);
    setEvalRemarks("");
    const iv =
      interviews.find(
        (x) =>
          matchesInterviewApplicant(x, a) &&
          (x.round ?? "Initial") === round &&
          x.status !== "Cancelled",
      ) ??
      interviews.find((x) => matchesInterviewApplicant(x, a) && (x.round ?? "Initial") === round);
    setEvalAssessor(loggedInAssessorId || assessorIdForInterviewer(iv?.interviewer));
    setEvalDateTime(isoOf(new Date()));
  };

  /** Client-side mock Zoom links (instant preview before the API responds).
   *  Mirrors the backend ZoomMeetingService shape. */
  const mockZoomFor = (code: string) => {
    const id = String(Math.floor(10000000000 + Math.random() * 89999999999));
    const pwd = Math.random()
      .toString(36)
      .slice(2, 8)
      .replace(/[^A-Za-z0-9]/g, "X");
    const hash = btoa(`${code}:${pwd}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return {
      zoomMeetingId: id,
      zoomJoinUrl: `https://zoom.us/j/${id}?pwd=${hash}`,
      zoomContinueUrl: `https://zoom.us/j/${id}?pwd=${hash}&continue=1#rejoin`,
      zoomPassword: pwd,
    };
  };

  const copyZoomText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Could not copy ${label}`);
    }
  };

  /** Opens the landscape Zoom room (Virtual, scheduled today): inits the same
   *  eval state as Start Interview, then shows video + scorecard with a
   *  collapsible interview-notes drawer (persisted to the interview record). */
  const openZoomRoom = (a: Applicant, round: "Initial" | "Final" = "Initial") => {
    const iv =
      interviews.find(
        (x) =>
          matchesInterviewApplicant(x, a) &&
          (x.round ?? "Initial") === round &&
          x.status !== "Cancelled",
      ) ??
      interviews.find((x) => matchesInterviewApplicant(x, a) && (x.round ?? "Initial") === round);
    if (!iv) {
      toast.error("No interview found for this applicant");
      return;
    }
    startInterviewFor(a, round);
    setZoomMicOn(true);
    setZoomCamOn(true);
    setZoomEmbed({ status: "idle" });
    setZoomChatOpen(false);
    setZoomChatMessages([]);
    setZoomChatUnread(0);
    setZoomChatDraft("");
    setZoomChatError(null);
    setZoomNotes(iv.interview_notes ?? "");
    setZoomNotesSaved(iv.interview_notes ?? "");
    setZoomRoom({ applicant: a, interview: iv });
  };

  const closeZoomRoom = async () => {
    try {
      zoomStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    zoomStreamRef.current = null;
    // Tell the embedded SDK to LEAVE the meeting before the dialog (and its
    // iframe) is unmounted. Otherwise Zoom keeps the account inside the room
    // and the next "Start Zoom Interview" is rejected with "Already has other
    // meetings in progress" — most visible right after a reschedule, when a
    // brand-new meeting has to be started.
    try {
      await zoomEmbedRef.current?.leave();
    } catch {
      /* leaving is best-effort — never block closing the room */
    }
    setZoomRoom(null);
    setZoomLeaveConfirm(false);
    // Scoring already lives inside the Zoom room, so leaving must not pop
    // the standalone Interview form afterwards. On-site interviews never
    // enter this path — their form still opens via Start Interview.
    setEvaluating(null);
  };

  /** Ask before leaving an active Zoom room: `leave()` ends the meeting on the
   *  host side, which also disconnects the applicant. */
  const requestCloseZoomRoom = () => {
    if (!zoomRoom) return;
    setZoomLeaveConfirm(true);
  };

  // A browser tab close / reload also leaves the meeting, so warn there too.
  useEffect(() => {
    if (!zoomRoom) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Leaving this page will end the Zoom interview for the applicant too.";
      return e.returnValue;
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [zoomRoom]);

  /** Keep an OPEN Zoom room pointed at the current interview row. A
   *  reschedule can mint a brand-new meeting (new join link / meeting id)
   *  while the room is still mounted; without this the video pane stays in
   *  the retired meeting and the Invite drawer keeps showing the old link. */
  useEffect(() => {
    if (!zoomRoom) return;
    const fresh = interviews.find((x) => x.id === zoomRoom.interview.id);
    if (!fresh) return;
    const changed =
      fresh.zoomJoinUrl !== zoomRoom.interview.zoomJoinUrl ||
      fresh.zoomMeetingId !== zoomRoom.interview.zoomMeetingId ||
      fresh.date !== zoomRoom.interview.date ||
      fresh.time !== zoomRoom.interview.time ||
      fresh.mode !== zoomRoom.interview.mode ||
      fresh.interviewer !== zoomRoom.interview.interviewer ||
      fresh.status !== zoomRoom.interview.status;
    if (changed) {
      setZoomRoom((prev) => (prev ? { ...prev, interview: fresh } : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviews, zoomRoom?.interview.id]);

  const handleSaveZoomNotes = async () => {
    if (!zoomRoom || zoomNotesSaving) return;
    if (!zoomRoom.interview.dbId) {
      toast.error("Interview is not saved on the server yet — notes can't be saved");
      return;
    }
    setZoomNotesSaving(true);
    try {
      const res = await interviewsApi.saveNotes(zoomRoom.interview.dbId, zoomNotes);
      const saved = res.interview_notes ?? zoomNotes;
      setZoomNotes(saved);
      setZoomNotesSaved(saved);
      // Keep the room + pipeline list in sync so re-opening the room reloads the saved notes.
      setZoomRoom((prev) =>
        prev ? { ...prev, interview: { ...prev.interview, interview_notes: saved } } : prev,
      );
      setInterviews((prev) =>
        prev.map((x) =>
          x.dbId === zoomRoom.interview.dbId ? { ...x, interview_notes: saved } : x,
        ),
      );
      toast.success("Interview notes saved");
    } catch (e) {
      console.error("Failed to save interview notes:", e);
      toast.error("Failed to save notes");
    } finally {
      setZoomNotesSaving(false);
    }
  };

  const toggleZoomMic = () => {
    const next = !zoomMicOn;
    setZoomMicOn(next);
    zoomStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    // Live meeting: drive the embedded Zoom mic (the SDK reports the truth
    // back via zoomSelfState, so the button never drifts out of sync).
    if (zoomEmbed.status === "live") {
      zoomEmbedRef.current?.setMuted(!next);
    }
  };

  const toggleZoomCam = () => {
    const next = !zoomCamOn;
    setZoomCamOn(next);
    zoomStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    if (zoomEmbed.status === "live") {
      zoomEmbedRef.current?.setVideo(next);
    }
  };

  /* --- Zoom room chat + speaker helpers -------------------------------- */

  const handleZoomChatMessage = useCallback((m: ZoomChatEntry) => {
    setZoomChatMessages((prev) => {
      if (prev.some((x) => x.id === m.id)) return prev;
      // sendChat echoes our own message back with a server id — drop the
      // duplicate when the text + sender match what we just appended.
      const last = prev[prev.length - 1];
      if (last && last.self && m.text === last.text && m.sender === last.sender) {
        return prev;
      }
      return [...prev, m];
    });
    if (!zoomChatOpenRef.current) setZoomChatUnread((u) => u + 1);
  }, []);

  const handleZoomChatHistory = useCallback((msgs: ZoomChatEntry[]) => {
    setZoomChatMessages((prev) => {
      const seen = new Set(prev.map((x) => x.id));
      const merged = [...prev];
      for (const m of msgs) {
        if (!seen.has(m.id)) merged.push(m);
      }
      merged.sort((a, b) => a.time - b.time);
      return merged;
    });
  }, []);

  const handleZoomSelfState = useCallback((s: { muted?: boolean; videoOn?: boolean }) => {
    // The SDK is authoritative while the embedded meeting is live — this
    // keeps the control bar in sync when HR uses Zoom's own toolbar too.
    if (typeof s.muted === "boolean") setZoomMicOn(!s.muted);
    if (typeof s.videoOn === "boolean") setZoomCamOn(s.videoOn);
  }, []);

  const handleZoomEmbedState = useCallback((s: ZoomEmbedState) => {
    setZoomEmbed(s);
    if (s.status === "live") {
      // Pull the device state + chat backlog once the bridge is up so the
      // control bar and chat drawer open in sync with the meeting.
      window.setTimeout(() => {
        zoomEmbedRef.current?.requestState();
        zoomEmbedRef.current?.requestChatHistory();
      }, 800);
    }
  }, []);

  const toggleZoomChat = () => {
    const next = !zoomChatOpen;
    setZoomChatOpen(next);
    if (next) {
      setZoomChatUnread(0);
      if (zoomEmbed.status === "live") zoomEmbedRef.current?.requestChatHistory();
    }
  };

  const sendZoomChatMessage = () => {
    const text = zoomChatDraft.trim();
    if (!text) return;
    if (zoomEmbed.status !== "live") {
      toast.error("Chat is available once the embedded meeting is connected");
      return;
    }
    setZoomChatError(null);
    setZoomChatDraft("");
    zoomEmbedRef.current?.sendChat(text);
  };

  /** Plays a short chime through the browser's current output device so HR
   *  can confirm the speaker before/while talking to the applicant. */
  const playZoomSpeakerTest = () => {
    try {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) throw new Error("no AudioContext");
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(660, ctx.currentTime + 0.22);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
      window.setTimeout(() => {
        void ctx.close().catch(() => undefined);
      }, 1000);
    } catch {
      toast.error("Could not play the speaker test tone");
    }
  };

  const openZoomAudioSettings = () => {
    if (zoomEmbed.status !== "live") {
      toast.error("Zoom audio settings are available once the meeting is connected");
      return;
    }
    zoomEmbedRef.current?.openAudioSettings();
  };

  /* Local camera preview for the Zoom room (right-side video pane).
   *  The fallback <video> only mounts when zoomEmbed flips to "fallback",
   *  which happens AFTER this effect captures zoomVideoRef.current (null at
   *  that point) — so attach via a callback ref that fires when the video
   *  actually mounts, instead of relying on the stale captured element. */
  const attachZoomPreview = useCallback((el: HTMLVideoElement | null) => {
    zoomVideoRef.current = el;
    const stream = zoomStreamRef.current;
    if (el && stream) {
      el.srcObject = stream;
      el.play().catch(() => undefined);
    }
  }, []);
  useEffect(() => {
    if (!zoomRoom) return;
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        zoomStreamRef.current = stream;
        stream.getAudioTracks().forEach((t) => {
          t.enabled = zoomMicOn;
        });
        stream.getVideoTracks().forEach((t) => {
          t.enabled = zoomCamOn;
        });
        // The fallback video may already be mounted (SDK failed fast) —
        // otherwise attachZoomPreview picks the stream up on mount.
        const el = zoomVideoRef.current;
        if (el) {
          el.srcObject = stream;
          await el.play().catch(() => undefined);
        }
      } catch {
        if (!cancelled) toast.error("Camera unavailable — you can still join via the Zoom links.");
      }
    })();
    return () => {
      cancelled = true;
      try {
        zoomStreamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      zoomStreamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomRoom?.interview.id]);

  /** Re-book — like reschedule but also reactivates Rejected applicants.
   *  Bypasses isInterviewLocked (which locks Rejected) and resets the
   *  applicant stage to Interview Scheduled so confirming the new slot
   *  resumes the pipeline. */
  const rebookInterview = (i: Interview) => {
    const src = rows.find((r) => matchesInterviewApplicant(i, r));
    const dept = src
      ? (displayPositions.find((p) => p.title === src.position)?.department ??
        positions.find((p) => p.title === src.position)?.department ??
        jobs.find((j) => j.id === src.jobId)?.department)
      : undefined;
    const known = dept && displayDepartments.some((d) => d.name === dept) ? dept : "all";
    // The time inputs carry the booked start — the end auto-fills to start +
    // interval when the interview has none, and stays editable after.
    const slotTime = i.time || slotsForSelected[0]!;
    const startMins = parseInterviewTimeToMinutes(i.time);
    const step = Math.max(5, slotSettings.intervalMinutes);
    const endMins =
      i.endTime && startMins !== null
        ? parseInterviewTimeToMinutes(i.endTime)
        : startMins !== null
          ? (startMins + step) % (24 * 60)
          : null;
    const endLabel = endMins !== null ? formatMinutesAsTime(endMins) : "";
    setCustomTime(
      startMins !== null ? minutesToInputTime(startMins) : DEFAULT_SLOT_SETTINGS.startTime,
    );
    setCustomEnd(endMins !== null ? minutesToInputTime(endMins) : "");
    setScheduleDept(known);
    setSchedule({
      applicant: i.applicant,
      applicantId: src?.id ?? i.applicantId ?? "",
      applicantDbId: src?.dbId ?? i.applicantDbId ?? null,
      date: i.date,
      time: slotTime,
      endTime: endLabel,
      mode: i.mode,
      interviewer: scheduleInterviewers.some((s) => s.name === i.interviewer)
        ? i.interviewer
        : (scheduleInterviewers[0]?.name ?? i.interviewer),
      facilityId:
        i.mode === "Virtual" ? "" : (facilities.find((f) => f.name === i.facilityName)?.id ?? ""),
      round: i.round ?? "Initial",
    });
    const d = new Date(`${i.date}T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    setRescheduling(i);
    setBookingFocus(true);
    if (src && src.stage === "Rejected") {
      setStage(src.id, "Interview Scheduled");
      addAudit({
        actionType: "Interview Rescheduled",
        target: src.name,
        module: "Interview Scheduling",
        details: `Re-booked after rejection — previous: ${i.date} · ${i.time}. Pick a new date and slot.`,
      });
      try {
        if (src.dbId) applicantsApi.update(src.dbId, { stage: "Interview Scheduled" });
      } catch (e) {
        console.warn("Could not reactivate applicant stage on database API:", e);
      }
    }
    setTab("scheduling");
    toast.success(`Re-booking ${i.applicant}`, {
      description: `Previous: ${i.date} · ${i.time} — pick a new date and slot.`,
    });
  };

  /** Re-book a Rejected applicant that has no interview record left
   *  (e.g. rejected at screening). Reactivates them to Accepted and jumps
   *  to the scheduler so a fresh interview can be booked. */
  const rebookRejectedApplicant = (a: Applicant) => {
    if (a.stage !== "Rejected") return;
    const dept =
      displayPositions.find((p) => p.title === a.position)?.department ??
      positions.find((p) => p.title === a.position)?.department ??
      jobs.find((j) => j.id === a.jobId)?.department;
    const known = dept && displayDepartments.some((d) => d.name === dept) ? dept : "all";
    setScheduleDept(known);
    setSchedule((s) => ({
      ...s,
      applicant: a.name,
      applicantId: a.id,
      applicantDbId: a.dbId ?? null,
    }));
    setBookingFocus(true);
    setStage(a.id, "Accepted");
    addAudit({
      actionType: "Interview Rescheduled",
      target: a.name,
      module: "Interview Scheduling",
      details: `Re-booked after rejection — reactivated from Rejected to Accepted. Pick a new date and slot.`,
    });
    try {
      if (a.dbId) applicantsApi.update(a.dbId, { stage: "Accepted" });
    } catch (e) {
      console.warn("Could not reactivate applicant stage on database API:", e);
    }
    setTab("scheduling");
    toast.success(`Re-booking ${a.name}`, {
      description: "Pick a new date and slot to resume their pipeline.",
    });
  };

  const confirmSchedule = async () => {
    if (!schedule.applicant) {
      toast.error("Select an applicant first");
      return;
    }
    if (!schedule.interviewer) {
      toast.error("Select an interviewer first");
      return;
    }
    // Facility requests only apply to On-site bookings — a Virtual interview
    // is hosted on Zoom, so any picked facility is ignored for it.
    const facilityId = schedule.mode === "On-site" ? schedule.facilityId : "";
    if (schedule.mode === "On-site" && (!facilityId || facilityId === "none")) {
      toast.error("Request a facility to schedule the interview");
      return;
    }
    // When the applicant already has a live interview booked, this booking acts
    // as a reschedule of that interview instead of blocking the action.
    // Cancelled interviews don't count — they're re-bookable. Only the same
    // round matches: a Final booking must never overwrite the Initial one.
    // Resolve the exact row by id first: two applicants can share a name, and
    // a name match could book/advance the wrong person.
    const scheduledApplicant =
      (schedule.applicantDbId != null
        ? rows.find((a) => a.dbId === schedule.applicantDbId)
        : undefined) ??
      (schedule.applicantId ? rows.find((a) => a.id === schedule.applicantId) : undefined) ??
      rows.find((a) => a.name === schedule.applicant);
    const targetRound = schedule.round ?? "Initial";
    const existingInterview = interviews.find(
      (i) =>
        (scheduledApplicant
          ? matchesInterviewApplicant(i, scheduledApplicant)
          : i.applicant === schedule.applicant) &&
        (i.round ?? "Initial") === targetRound &&
        i.status !== "Cancelled",
    );
    const updateTarget =
      rescheduling &&
      (scheduledApplicant
        ? matchesInterviewApplicant(rescheduling, scheduledApplicant)
        : rescheduling.applicant === schedule.applicant) &&
      (rescheduling.round ?? "Initial") === targetRound
        ? rescheduling
        : (existingInterview ?? null);
    // A Final booking is only allowed once the Initial interview and required
    // tests are passed. Stop before the optimistic insert so a refused booking
    // never looks saved.
    if (targetRound === "Final" && scheduledApplicant && !updateTarget) {
      const blocker = finalBookingBlocker({
        requiresTest: requiresAssessment(
          scheduledApplicant.position,
          scheduledApplicant.requiresAssessment,
        ),
        requiresPractical: requiresPractical(
          scheduledApplicant.position,
          scheduledApplicant.requiresPractical,
        ),
        stage: scheduledApplicant.stage,
        initialResult: assessments.find(
          (x) => x.applicantId === scheduledApplicant.id && (x.round ?? "Initial") === "Initial",
        )?.result,
        testResult: assessmentTests.find((t) => t.applicantId === scheduledApplicant.id)?.result,
        practicalResult: practicalTests.find((t) => t.applicantId === scheduledApplicant.id)
          ?.result,
      });
      if (blocker) {
        toast.error(blocker);
        return;
      }
    }
    const taken = interviews.filter(
      (i) => i.date === schedule.date && i.time === schedule.time && i.id !== updateTarget?.id,
    ).length;
    if (taken >= capacityPerSlot) {
      toast.error(
        `That slot is full — ${capacityPerSlot} applicants already booked for ${schedule.time}.`,
      );
      return;
    }
    // The requested room / meeting space can only host one interview per slot.
    if (facilityBookedInSlot(facilityId, schedule.date, schedule.time)) {
      toast.error("That facility is already booked for this slot.", {
        description: `${
          facilities.find((f) => f.id === facilityId)?.name ?? "The room"
        } has another interview at ${schedule.time} on ${schedule.date} — pick a different slot or request another facility.`,
      });
      return;
    }

    // Reschedule (or re-book) — update the existing interview record instead of creating a new one
    if (updateTarget) {
      const facilityName =
        schedule.mode === "Virtual"
          ? null
          : facilityId && facilityId !== "none"
            ? (facilities.find((f) => f.id === facilityId)?.name ??
              updateTarget.facilityName ??
              null)
            : (updateTarget.facilityName ?? null);
      const updated: Interview = {
        ...updateTarget,
        date: schedule.date,
        time: schedule.time,
        endTime: schedule.endTime || null,
        mode: schedule.mode as "On-site" | "Virtual",
        interviewer: schedule.interviewer,
        status: "Scheduled",
        facilityName,
        facilityStatus:
          schedule.mode === "Virtual"
            ? ("Not Required" as FacilityStatus)
            : facilityId && facilityId !== "none"
              ? ("Waiting for Facility Approval" as FacilityStatus)
              : (updateTarget.facilityStatus ?? ("Not Required" as FacilityStatus)),
      };
      setInterviews((prev) => prev.map((x) => (x.id === updateTarget.id ? updated : x)));
      setInterviewWeekAnchor(schedule.date);
      // Re-book / reschedule always (re)activates the applicant into the
      // interview stage — e.g. Cancelled (Screened) or Rejected back to
      // Interview Scheduled so the pipeline resumes.
      const srcForStage = scheduledApplicant;
      const nextStage = schedule.round === "Final" ? "Final Interview" : "Interview Scheduled";
      if (srcForStage && srcForStage.stage !== nextStage) {
        setStage(srcForStage.id, nextStage);
        try {
          if (srcForStage.dbId) await applicantsApi.update(srcForStage.dbId, { stage: nextStage });
        } catch (e) {
          console.warn("Could not advance applicant stage on database API:", e);
        }
      }
      if (facilityId && facilityId !== "none") {
        setFacilityStatuses((prev) => ({
          ...prev,
          [updateTarget.id]: "Waiting for Facility Approval",
        }));
      }
      addAudit({
        actionType: "Interview Rescheduled",
        target: schedule.applicant,
        module: "Interview Scheduling",
        details: `Rescheduled to ${schedule.date} · ${schedule.time} · ${schedule.mode} with ${schedule.interviewer}.`,
      });
      toast.success(`Interview rescheduled for ${schedule.applicant}`, {
        description: `${schedule.date} · ${schedule.time} · ${schedule.mode}`,
      });
      try {
        if (updateTarget.dbId) {
          const rescheduled = await interviewsApi.update(updateTarget.dbId, {
            scheduled_date: schedule.date,
            scheduled_time: customTime || "09:00",
            scheduled_end_time: customEnd || null,
            mode: schedule.mode,
            interviewer_name: schedule.interviewer,
            status: "Scheduled",
          });
          // Backend auto-generates Zoom links when switching to Virtual — merge them in.
          const r = rescheduled as unknown as Record<string, string | null>;
          if (r?.["zoom_join_url"] || schedule.mode === "Virtual") {
            setInterviews((prev) =>
              prev.map((x) =>
                x.id === updateTarget.id
                  ? {
                      ...x,
                      zoomMeetingId: (r["zoom_meeting_id"] as string) ?? x.zoomMeetingId ?? null,
                      zoomJoinUrl: (r["zoom_join_url"] as string) ?? x.zoomJoinUrl ?? null,
                      zoomContinueUrl:
                        (r["zoom_continue_url"] as string) ?? x.zoomContinueUrl ?? null,
                      zoomPassword: (r["zoom_password"] as string) ?? x.zoomPassword ?? null,
                    }
                  : x,
              ),
            );
          }
        }
      } catch (e) {
        console.warn("Could not persist interview reschedule to database API:", e);
      }
      // Re-read the saved stage so the pipeline row cannot lag behind the
      // interview that was just rescheduled.
      void syncAfterStageChange();
      setRescheduling(null);
      setBookingFocus(false);
      return;
    }

    const src = scheduledApplicant;
    let applicantId = src?.dbId;
    if (!applicantId) {
      if (!src) {
        toast.error(`Could not find ${schedule.applicant} in the applicant list.`);
        return;
      }
      // The applicant was only ever added locally (e.g. the earlier save to
      // the database failed). Persist it now so the interview can be booked.
      try {
        let jobPostId = 1;
        try {
          const jobsRes = await jobPostsApi.list({ per_page: 100 });
          jobPostId = jobsRes?.data?.find((j) => j.title === src.position)?.job_post_id ?? 1;
        } catch {
          // fall back to the first job post when the lookup fails
        }
        const created = await applicantsApi.create({
          job_post_id: jobPostId,
          name: src.name,
          email: src.email,
          phone: src.phone,
          source: src.source,
          summary: src.summary,
          status: src.status,
          stage: src.stage,
          flags_json: src.flags ?? [],
          fit_score: src.score,
        });
        applicantId = created.applicant_id;
        setRows((prev) =>
          prev.map((x) => (x.id === src.id ? { ...x, dbId: created.applicant_id } : x)),
        );
      } catch (e) {
        console.warn("Could not persist applicant to database API:", e);
        toast.error(
          `${schedule.applicant} could not be saved to the database, so the interview cannot be scheduled. ${
            e instanceof Error ? e.message : ""
          }`,
        );
        return;
      }
    }
    const newInt = {
      id: `INT-${300 + interviews.length}`,
      applicant: schedule.applicant,
      ...(src?.id != null ? { applicantId: src.id } : {}),
      ...(src?.dbId != null ? { applicantDbId: src.dbId } : {}),
      position: src?.position ?? "—",
      date: schedule.date,
      time: schedule.time,
      endTime: schedule.endTime || null,
      mode: schedule.mode as "On-site" | "Virtual",
      interviewer: schedule.interviewer,
      status: "Scheduled" as const,
      round: (schedule.round ?? "Initial") as "Initial" | "Final",
      // Request facility: reserve the chosen facility for this schedule — the
      // schedule is only confirmed once the facility request is approved.
      // Virtual interviews run over Zoom and never reserve a facility.
      facilityName:
        facilityId && facilityId !== "none"
          ? (facilities.find((f) => f.id === facilityId)?.name ?? null)
          : null,
      facilityStatus: (facilityId && facilityId !== "none"
        ? "Waiting for Facility Approval"
        : "Not Required") as FacilityStatus,
      // Instant Zoom preview for Virtual — replaced by backend links on response.
      ...(schedule.mode === "Virtual" ? mockZoomFor(`INT-${300 + interviews.length}`) : {}),
    };
    setInterviews((prev) => [newInt, ...prev]);
    setInterviewWeekAnchor(schedule.date);
    if (facilityId && facilityId !== "none") {
      setFacilityStatuses((prev) => ({ ...prev, [newInt.id]: "Waiting for Facility Approval" }));
    }
    if (src)
      setStage(src.id, schedule.round === "Final" ? "Final Interview" : "Interview Scheduled");
    addAudit({
      actionType: "Interview Scheduled",
      target: schedule.applicant,
      module: "Interview Scheduling",
      details: `${schedule.mode} ${schedule.round === "Final" ? "final " : ""}interview booked for ${schedule.date} · ${schedule.time} with ${schedule.interviewer}.${
        facilityId && facilityId !== "none"
          ? ` Facility request submitted for ${facilities.find((f) => f.id === facilityId)?.name} — awaiting approval.`
          : ""
      }`,
    });
    toast.success(
      facilityId && facilityId !== "none"
        ? `${schedule.round === "Final" ? "Final interview" : "Interview"} scheduled for ${schedule.applicant} — awaiting facility approval`
        : `${schedule.round === "Final" ? "Final interview" : "Interview"} confirmed for ${schedule.applicant}`,
      {
        description: `${schedule.date} · ${schedule.time} · ${schedule.mode}${
          facilityId && facilityId !== "none"
            ? ` · ${facilities.find((f) => f.id === facilityId)?.name} (facility approval pending)`
            : ""
        }`,
      },
    );

    try {
      const chosenFacility =
        facilityId && facilityId !== "none"
          ? facilities.find((f) => f.id === facilityId)
          : undefined;
      const createdInterview = await interviewsApi.create({
        applicant_id: applicantId,
        scheduled_date: schedule.date,
        scheduled_time: customTime || "09:00",
        scheduled_end_time: customEnd || null,
        mode: schedule.mode,
        interviewer_name: schedule.interviewer,
        status: "Scheduled",
        facility_id: chosenFacility?.dbId ?? null,
        round: schedule.round ?? "Initial",
      });
      // Merge backend Zoom links (1st join + 2nd continue + password) into the row.
      if (createdInterview) {
        const c = createdInterview as unknown as Record<string, unknown>;
        const zoomPatch: Partial<Interview> = {};
        if (typeof c["zoom_meeting_id"] === "string")
          zoomPatch.zoomMeetingId = c["zoom_meeting_id"] as string;
        if (typeof c["zoom_join_url"] === "string")
          zoomPatch.zoomJoinUrl = c["zoom_join_url"] as string;
        if (typeof c["zoom_continue_url"] === "string")
          zoomPatch.zoomContinueUrl = c["zoom_continue_url"] as string;
        if (typeof c["zoom_password"] === "string")
          zoomPatch.zoomPassword = c["zoom_password"] as string;
        if (typeof c["interview_id"] === "number") zoomPatch.dbId = c["interview_id"] as number;
        if (typeof c["interview_code"] === "string") zoomPatch.id = c["interview_code"] as string;
        if (Object.keys(zoomPatch).length > 0) {
          setInterviews((prev) =>
            prev.map((x) => (x.id === newInt.id ? { ...x, ...zoomPatch } : x)),
          );
        }
        if (zoomPatch.zoomJoinUrl) {
          toast.success("Zoom meeting generated — links emailed to applicant", {
            description: `${zoomPatch.zoomJoinUrl}`,
          });
        }
      }
      // Mock facility approval after 3 seconds + confirmation email.
      if (createdInterview?.interview_id && chosenFacility) {
        setTimeout(() => {
          void interviewsApi.facilityApprove(createdInterview.interview_id).catch(() => {
            /* mock approval endpoint — safe to ignore when unreachable */
          });
        }, 3000);
      }
      if (src?.email) {
        toast.success(`Interview invitation email sent to ${src.email}`);
      }
    } catch (e) {
      if (e instanceof Error && /already has a booked interview/i.test(e.message)) {
        toast.error(e.message);
      } else {
        console.warn("Could not persist interview to database API or dispatch email:", e);
        toast.error(
          `The interview could not be saved to the database. ${
            e instanceof Error ? e.message : ""
          }`,
        );
      }
    }
    // The backend advances the applicant to Interview Scheduled on create;
    // re-read it so the pipeline shows the true stage immediately.
    void syncAfterStageChange();
    setBookingFocus(false);
  };

  /** Downloads a printable interview evaluation form for an applicant. */
  const downloadEvaluationForm = (a: Applicant) => {
    const saved = assessments.find((x) => x.applicantId === a.id);
    const scores = saved?.scores ?? evalScores;
    const lines = [
      "INTERVIEW EVALUATION FORM",
      "==========================",
      `Applicant   : ${a.name}`,
      `Position    : ${a.position}`,
      `Applicant ID: ${a.id}`,
      `Date        : ${saved?.date ?? isoOf(new Date())}`,
      "",
      "CRITERIA (score / 5)",
      ...assessmentCriteria.map((c) => `- ${c}: ${scores[c] ?? "____"} / 5`),
      "",
      `Total score : ${
        saved?.total ??
        Math.round(
          (assessmentCriteria.reduce((t, c) => t + (scores[c] ?? 4), 0) /
            (assessmentCriteria.length * 5)) *
            100,
        )
      }%`,
      `Outcome     : ${saved?.outcome ?? "Pending"}`,
      "",
      "Remarks:",
      saved?.remarks ?? (evalRemarks || "________________________________________"),
      "",
      "Interviewer signature: ____________________    Date: ____________",
    ];
    downloadTextFile(`evaluation-form-${a.id}.txt`, lines.join("\n"));
    toast.success("Evaluation form downloaded");
  };

  /** Downloads the AI resume screening result for an applicant. */
  const downloadScreeningResult = (a: Applicant) => {
    const lines = [
      "APPLICANT RESUME SCREENING RESULT",
      "=================================",
      `Applicant : ${a.name}`,
      `Email     : ${a.email}`,
      `Phone     : ${a.phone}`,
      `Position  : ${a.position} (${a.jobId})`,
      `Applied   : ${a.appliedAt}`,
      `Source    : ${a.source}`,
      `Stage     : ${a.stage}`,
      `Match     : ${a.score}% — ${statusMeta[a.status].label}`,
      "",
      "EXTRACTED DETAILS",
      ...a.entities.map((e) => `- ${e.label}: ${e.value}`),
      "",
      "CRITERIA BREAKDOWN",
      ...a.breakdown.map((b) => `- ${b.criterion}: ${b.score}%`),
      "",
      "FLAGS",
      ...(a.flags.length ? a.flags.map((f) => `- ${f}`) : ["- None"]),
      "",
      "SUMMARY",
      a.summary,
    ];
    downloadTextFile(`screening-result-${a.id}.txt`, lines.join("\n"));
    toast.success("Screening result downloaded");
  };

  /** Marks an interview as Cancelled (the record is kept and labelled) after
   *  the user confirms in the modal. The applicant returns to the "Screened"
   *  stage so they can be re-booked; the database record is updated too. */
  const performCancelInterview = async () => {
    const i = cancelInterview;
    if (!i) return;
    // A completed interview is final — it can no longer be cancelled.
    if (i.status === "Completed") {
      toast.error("Completed interviews can no longer be cancelled.");
      setCancelInterview(null);
      return;
    }
    // Keep the record, but flag it as Cancelled so it stays visible in the
    // calendar with its label.
    setInterviews((prev) => prev.map((x) => (x.id === i.id ? { ...x, status: "Cancelled" } : x)));
    const src = rows.find((a) => matchesInterviewApplicant(i, a));
    if (src) setStage(src.id, "Screened");
    addAudit({
      actionType: "Interview Cancelled",
      target: i.applicant,
      module: "Interview Scheduling",
      details: `Interview on ${i.date} — ${i.time} cancelled.`,
    });
    setCancelInterview(null);
    toast(`Interview cancelled — ${i.applicant}`, {
      description: "The record is kept and labelled as Cancelled.",
    });

    try {
      if (i.dbId) await interviewsApi.update(i.dbId, { status: "Cancelled" });
    } catch (e) {
      console.warn("Could not mark the interview as cancelled on the database API:", e);
    }
  };

  const reject = async (a: Applicant, opts?: { force?: boolean }) => {
    if (isActionLocked(a) && !opts?.force) return;
    setStage(a.id, "Rejected");
    addAudit({
      actionType: "Applicant Rejected",
      target: a.name,
      module: "Screening",
      details: `Applicant rejected at ${a.stage} stage for ${a.position}.`,
    });

    try {
      if (a.dbId) {
        await applicantsApi.update(a.dbId, { stage: "Rejected" });
        toast.success(`Regret letter email sent to ${a.email}`);
      } else {
        toast(`${a.name} marked as rejected`);
      }
    } catch (e) {
      console.warn("Could not update applicant stage or send regret email:", e);
      toast.info(`${a.name} marked as rejected`);
    }
  };

  /** Reports a stage the API refused to save, showing the server's own message.
   *  The dialog stays open so the recorded scoring is not lost. */
  const reportStageSaveFailure = (stageLabel: string, e: unknown) => {
    console.warn(`Could not persist ${stageLabel} to database API:`, e);
    toast.error(
      e instanceof Error && e.message
        ? `${stageLabel} was NOT saved — ${e.message}`
        : `${stageLabel} was NOT saved. Please try again.`,
    );
  };

  /** Queues a confirmation prompt for a committing action (Passed / Failed /
   *  Save / Recommend / Reject) so the decision is never applied on a single
   *  stray click. The action runs only when the user confirms. */
  const askConfirm = (opts: {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  }) => setPendingConfirm(opts);

  /** Persists an interview to the database API and advances the applicant.
   *  The assessor verdict (Passed / Failed) comes from the Assessor Verdict
   *  buttons in the Interview dialog footer. */
  const saveAssessment = async (verdict?: PassFail) => {
    if (!evaluating) return;
    // The interviewer who conducts/records this interview — required.
    if (!evalAssessor) {
      toast.error("Select the interviewer before saving the interview.");
      return;
    }
    const total = Math.round(
      (assessmentCriteria.reduce((t, c) => t + (evalScores[c] ?? 4), 0) /
        (assessmentCriteria.length * 5)) *
        100,
    );
    const outcome = total >= 80 ? "Recommended" : total >= 65 ? "Hold" : "Not Recommended";
    // The assessor's explicit Passed / Failed verdict for this process stage.
    const result: PassFail = verdict ?? evalResult ?? (total >= 65 ? "Passed" : "Failed");
    setEvalResult(result);
    // Verdict time (stamped on the interview record) and the booking being closed.
    const now = new Date();
    const nowHour = now.getHours();
    const stampedTime = `${String(nowHour % 12 === 0 ? 12 : nowHour % 12).padStart(2, "0")}:${String(
      now.getMinutes(),
    ).padStart(2, "0")} ${nowHour >= 12 ? "PM" : "AM"}`;
    const completedInterview =
      interviews.find(
        (i) =>
          matchesInterviewApplicant(i, evaluating) &&
          (i.round ?? "Initial") === evalRound &&
          i.status !== "Cancelled",
      ) ??
      interviews.find(
        (i) => matchesInterviewApplicant(i, evaluating) && (i.round ?? "Initial") === evalRound,
      );

    // Persist FIRST: a refused save must never be reported as saved.
    if (evaluating.dbId) {
      try {
        const datePart = evalDateTime.slice(0, 10) || isoOf(new Date());
        await applicantsApi.createAssessment(evaluating.dbId, {
          applicant_id: evaluating.dbId,
          assessor_user_id: evalAssessor ? Number(evalAssessor) : null,
          assessment_date: datePart,
          scores_json: evalScores,
          comments_json: evalComments,
          total_score: total,
          outcome,
          result,
          round: evalRound,
          remarks: evalRemarks || "No overall evaluation recorded.",
        });
        // Secondary stage sync — the assessment row is already saved and the
        // backend advances the stage in the same request, so a refusal here
        // must not make the recorded interview look like it was lost.
        const isFailed = result === "Failed";
        const nextStage = isFailed
          ? "Rejected"
          : evalRound === "Final"
            ? "Final Interview"
            : "Assessed";
        await applicantsApi
          .update(evaluating.dbId, { stage: nextStage })
          .catch((e) => console.warn("Stage sync deferred for interview assessment:", e));
        // Close the booking. Do NOT touch scheduled_time: the backend treats a
        // time change on a Completed interview as a reschedule and rejects it.
        if (completedInterview?.dbId) {
          await interviewsApi
            .update(completedInterview.dbId, { status: "Completed" })
            .catch(() => undefined);
        }
      } catch (e) {
        reportStageSaveFailure("Interview assessment", e);
        return;
      }
    }

    setAssessments((prev) => [
      {
        applicantId: evaluating.id,
        ...(evaluating.dbId !== undefined
          ? { applicantDbId: evaluating.dbId, dbId: evaluating.dbId }
          : {}),
        name: evaluating.name,
        position: evaluating.position,
        scores: evalScores,
        comments: evalComments,
        total,
        remarks: evalRemarks || "No overall evaluation recorded.",
        date: isoOf(new Date()),
        outcome,
        result,
        round: evalRound,
      },
      ...prev,
    ]);
    const isFailedEval = result === "Failed";
    const nextStageEval = isFailedEval
      ? "Rejected"
      : evalRound === "Final"
        ? "Final Interview"
        : "Assessed";
    setStage(evaluating.id, nextStageEval);
    if (isFailedEval) {
      setRows((prev) =>
        prev.map((r) =>
          r.id === evaluating.id
            ? { ...r, stage: "Rejected", rejectedAt: new Date().toISOString() }
            : r,
        ),
      );
    }
    // Only the round being evaluated is completed — the other round's booking
    // must stay Scheduled, or saving one interview silently closes the other.
    setInterviews((prev) =>
      prev.map((i) =>
        matchesInterviewApplicant(i, evaluating) && (i.round ?? "Initial") === evalRound
          ? { ...i, time: stampedTime, status: "Completed" as Interview["status"] }
          : i,
      ),
    );
    addAudit({
      actionType: "Assessment Completed",
      target: evaluating.name,
      module: "Applicant Management",
      details: `Interview saved with a total score of ${total}% — verdict ${result}.`,
    });

    // The interview is the gate for the assessment test. When the candidate
    // passes and the position requires a test, generate the secure link now
    // and let the backend email it to the applicant automatically.
    const alreadyTookTest = assessmentTests.some((t) => t.applicantId === evaluating.id);
    if (
      result === "Passed" &&
      !alreadyTookTest &&
      evaluating.dbId &&
      evaluating.stage !== "Hired" &&
      evaluating.stage !== "Rejected" &&
      requiresAssessment(evaluating.position, evaluating.requiresAssessment)
    ) {
      try {
        const existing = await assessmentInvitesApi.list({ applicant_id: evaluating.dbId });
        const hasActiveInvite = (existing.data ?? []).some(
          (invite) =>
            invite.status === "Pending" &&
            (!invite.expires_at || new Date(invite.expires_at).getTime() > Date.now()),
        );
        if (!hasActiveInvite) {
          const { invite, url } = await createApplicantTestInvite(evaluating);
          addAudit({
            actionType: "Assessment Test Link Generated",
            target: evaluating.name,
            module: "Applicant Management",
            details: `Generated a secure assessment test link for ${evaluating.name} (${evaluating.position}) after the interview was passed.`,
          });
          toast.success(
            invite.email_sent !== false
              ? `Assessment test link emailed to ${evaluating.email || "the applicant"}`
              : "Assessment test link generated",
            { description: invite.email_sent !== false ? url : undefined },
          );
        }
      } catch (e) {
        console.warn("Could not send the assessment test link after the interview:", e);
        toast.error(
          "Interview saved. The assessment test link email could not be sent — you can resend it from Actions.",
        );
      }
    }

    setEvaluating(null);
    closeZoomRoom();
    toast.success(`Interview saved — ${total}% (${result})`);
    // Re-read the saved records so the progress bar reflects them at once.
    syncAfterStageChange();
  };

  const openRefer = (a: Applicant) => {
    if (isActionLocked(a)) return;
    setReferring(a);
    setShowAllReferrals(false);
    // Prefill with the strongest resume-screening match among the real open
    // vacancies; fall back to the NLP "Stronger match" flag when it names one
    // of those vacancies.
    const options = referralOptions(a, dbJobPosts);
    const best = options.find((o) => o.fit.score > 0);
    if (best) {
      setReferTarget(best.post.title);
      return;
    }
    const suggested = a.flags.find((f) => f.startsWith("Stronger match:"));
    const suggestedTitle = suggested
      ? suggested.replace("Stronger match:", "").split("(")[0]!.trim()
      : "";
    const suggestionIsVacancy = options.some(
      (o) => normalizeMatchText(o.post.title) === normalizeMatchText(suggestedTitle),
    );
    setReferTarget(suggestionIsVacancy ? suggestedTitle : "");
  };

  /** Ranked referral candidates for the open dialog — real open vacancies,
   *  strongest match first. Vacancies with zero matched requirements are kept
   *  out unless HR opts into "Show all open vacancies". */
  const referralCandidates = useMemo(
    () => (referring ? referralOptions(referring, dbJobPosts) : []),
    [referring, dbJobPosts],
  );
  const matchingReferralCandidates = useMemo(
    () => referralCandidates.filter((o) => o.fit.score > 0),
    [referralCandidates],
  );
  const visibleReferralCandidates = showAllReferrals
    ? referralCandidates
    : matchingReferralCandidates;

  /** Opens the Assessment Test runner using the position's active bank. */
  const openAssessmentTest = async (a: Applicant) => {
    if (!a.dbId) {
      toast.error("Sync the applicant record first — the test needs a saved applicant.");
      return;
    }

    let questionSet: AssessmentRunnerQuestion[];
    try {
      const { questions } = await assessmentQuestionsApi.forApplicant(a.dbId);
      questionSet = questions
        .filter((q) => q.is_active)
        .map((q) => ({
          title: q.title,
          scenario: q.scenario ?? "",
          options: q.options,
          correctIndex: q.correct_index,
          points: Number(q.points),
        }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the position question bank.");
      return;
    }

    if (questionSet.length === 0) {
      toast.error("This position has no active assessment questions. Add them in Core HCM.");
      return;
    }

    setTestingTest(a);
    setTestTitle(`${a.position} — Job Knowledge Test`);
    // Defaults to the logged-in staff member processing the test.
    setTestAssessor(loggedInAssessorId);
    setTestDate(isoOf(new Date()));
    setTestQuestionSet(questionSet);
    setTestScores({});
    setTestPassing(75);
    setTestRemarks("");
    setTestStep(0);
    setTestAnswers({});
    setTestTimeLeft(ASSESSMENT_TEST_DURATION_SECONDS);
    testAutoSubmitted.current = false;
  };

  /** Selects an option for the current question and auto-scores it. */
  const selectTestOption = (qIdx: number, optIdx: number) => {
    const question = testQuestionSet[qIdx];
    if (!question) return;
    setTestAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
    setTestScores((prev) => ({
      ...prev,
      [String(qIdx)]: optIdx === question.correctIndex ? question.points : 0,
    }));
  };

  const clearTestAnswer = (qIdx: number) => {
    setTestAnswers((prev) => {
      const next = { ...prev };
      delete next[qIdx];
      return next;
    });
    setTestScores((prev) => {
      const next = { ...prev };
      delete next[String(qIdx)];
      return next;
    });
  };

  const closeAssessmentTest = () => {
    setTestingTest(null);
    setTestStep(0);
    setTestAnswers({});
    setTestTimeLeft(ASSESSMENT_TEST_DURATION_SECONDS);
    testAutoSubmitted.current = false;
  };

  /** Copies text with a legacy fallback for non-secure contexts where the
   *  async clipboard API is unavailable. */
  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
      } catch {
        return false;
      }
    }
  };

  /** Creates a single-use secure test link for the applicant. The backend
   *  emails the link to the applicant's address as part of the same request,
   *  so the candidate can start the test right after passing the interview. */
  const createApplicantTestInvite = async (a: Applicant) => {
    if (!a.dbId) {
      throw new Error("Sync the applicant record first — the test link needs a saved applicant.");
    }
    const invite = await assessmentInvitesApi.create(a.dbId, {
      test_title: `${a.position} — Job Knowledge Test`,
      passing_score: 75,
    });
    return {
      invite,
      url: invite.test_url || `${window.location.origin}/assessment-test/${invite.token}`,
    };
  };

  /** Generates the secure test link, lets the backend email it, and copies it
   *  to the clipboard so HR can also share it manually if needed. */
  const copyApplicantTestLink = async (a: Applicant) => {
    setInviteBusyId(a.id);
    try {
      const { invite, url } = await createApplicantTestInvite(a);
      const copied = await copyTextToClipboard(url);
      const emailed = invite.email_sent !== false;
      toast.success(
        emailed
          ? copied
            ? "Test link emailed to the applicant and copied"
            : "Test link emailed to the applicant"
          : copied
            ? "Applicant test link copied"
            : "Applicant test link generated",
        {
          description: emailed ? `Sent to ${a.email || "the applicant"} — ${url}` : url,
        },
      );
      addAudit({
        actionType: "Assessment Test Link Generated",
        target: a.name,
        module: "Applicant Management",
        details: `Generated a secure assessment test link for ${a.name} (${a.position})${emailed ? " and emailed it to the applicant" : ""}.`,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not generate the applicant test link.");
    } finally {
      setInviteBusyId(null);
    }
  };

  /** Persists an assessment test (auto-checked score result) and advances the applicant. */
  const saveAssessmentTest = async (force = false) => {
    if (!testingTest) return;
    const questionSet = testQuestionSet;
    const unanswered = questionSet.filter((_, idx) => testAnswers[idx] == null);
    if (unanswered.length > 0 && !force) {
      toast.error(`Answer all questions first (${unanswered.length} remaining).`);
      return;
    }
    const cleaned = questionSet.map((q) => ({
      question: `${q.title} — ${q.scenario}`,
      title: q.title,
      scenario: q.scenario,
      options: q.options,
      correct_index: q.correctIndex,
      points: q.points,
    }));
    const correctCount = questionSet.filter((q, idx) => testAnswers[idx] === q.correctIndex).length;
    const maxTotal = cleaned.reduce((t, q) => t + (q.points || 0), 0);
    const earned = cleaned.reduce((t, q, idx) => t + (testScores[String(idx)] ?? 0), 0);
    const total = maxTotal > 0 ? Math.round((earned / maxTotal) * 100) : 0;
    const result: PassFail = total >= testPassing ? "Passed" : "Failed";
    const autoRemarks = `Auto-checked: ${correctCount}/${questionSet.length} correct.`;
    const row: AssessmentTestRow = {
      id: `AST-${Date.now()}`,
      applicantId: testingTest.id,
      name: testingTest.name,
      position: testingTest.position,
      title: testTitle.trim() || `${testingTest.position} — Job Knowledge Test`,
      questions: cleaned,
      scores: Object.fromEntries(
        cleaned.map((_, idx) => [String(idx), testScores[String(idx)] ?? 0]),
      ),
      total,
      passing: testPassing,
      result,
      date: testDate,
      remarks: autoRemarks,
    };
    // Persist FIRST: a refused save must never be reported as saved.
    if (testingTest.dbId) {
      try {
        await assessmentTestsApi.create(testingTest.dbId, {
          assessor_user_id: testAssessor ? Number(testAssessor) : null,
          test_title: row.title,
          questions_json: cleaned,
          scores_json: row.scores,
          total_score: total,
          passing_score: testPassing,
          result,
          test_date: testDate,
          remarks: autoRemarks,
        });
      } catch (e) {
        reportStageSaveFailure("Assessment test", e);
        return;
      }
      // Secondary stage sync — the test row is already saved and the backend
      // advances the stage in the same request, so a refusal here must not
      // make the recorded test look like it was lost.
      const isFailed = result === "Failed";
      const nextStage = isFailed ? "Rejected" : "Assessment Test";
      await applicantsApi
        .update(testingTest.dbId, { stage: nextStage })
        .catch((e) => console.warn("Stage sync deferred for assessment test:", e));
    }

    setAssessmentTests((prev) => [row, ...prev]);
    setTestAnswerMap((prev) => ({ ...prev, [row.id]: { ...testAnswers } }));
    const isFailedTest = result === "Failed";
    const nextStageTest = isFailedTest ? "Rejected" : "Assessment Test";
    setStage(testingTest.id, nextStageTest);
    if (isFailedTest) {
      setRows((prev) =>
        prev.map((r) =>
          r.id === testingTest.id
            ? { ...r, stage: "Rejected", rejectedAt: new Date().toISOString() }
            : r,
        ),
      );
    }
    addAudit({
      actionType: "Assessment Test Recorded",
      target: testingTest.name,
      module: "Applicant Management",
      details: `Assessment test "${row.title}" auto-checked — ${correctCount}/${questionSet.length} correct, score ${total}% (passing ${testPassing}%), result ${result}.`,
    });
    toast.success(`Assessment test auto-checked — ${total}% (${result})`);
    closeAssessmentTest();
    // Re-read the saved records so the progress bar reflects them at once.
    syncAfterStageChange();
  };

  /* Countdown for the mock test runner — auto-checks (force submits) on timeout. */
  useEffect(() => {
    if (!testingTest) return;
    if (testTimeLeft <= 0) {
      if (!testAutoSubmitted.current) {
        testAutoSubmitted.current = true;
        toast.info("Time is up — auto-checking the assessment test.");
        void saveAssessmentTest(true);
      }
      return;
    }
    const timer = window.setTimeout(() => setTestTimeLeft((t) => t - 1), 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testingTest, testTimeLeft]);

  /* Number-key shortcuts (1–4) select the visible question's option. */
  useEffect(() => {
    if (!testingTest) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= "1" && e.key <= "4") {
        const opt = Number(e.key) - 1;
        const mock = testQuestionSet[testStep];
        if (mock && mock.options[opt] !== undefined) selectTestOption(testStep, opt);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testingTest, testStep, testQuestionSet]);

  /** Opens the Practical Assessment dialog for a designated position. */
  const openPractical = (a: Applicant) => {
    setTestingPractical(a);
    setPracticalTask(`${a.position} — Practical Demonstration`);
    setPracticalDate(isoOf(new Date()));
    // Defaults to the logged-in staff member conducting the practical exam.
    setPracticalAssessor(loggedInAssessorId);
    setPracticalCriteria(DEFAULT_PRACTICAL_CRITERIA.map((c) => ({ ...c })));
    // Default each criterion to a 4 / 5 rating — mirrors the Interview dialog.
    setPracticalScores(
      Object.fromEntries(DEFAULT_PRACTICAL_CRITERIA.map((_, idx) => [String(idx), 4])),
    );
    setPracticalComments({});
    setPracticalRemarks("");
  };

  /** Persists a practical assessment with the assessor's explicit Passed/Failed
   *  verdict (Assessor Verdict buttons) and advances the applicant.
   *
   *  The record is written to the database FIRST: the dialog only closes with a
   *  success toast once the API accepted it. When the API refuses (the position
   *  does not take a practical, or the assessment test is not recorded/passed
   *  yet) the reason is shown and the dialog stays open so the scoring is not
   *  lost — previously the failure was only logged to the console, which looked
   *  like the assessment was saved while nothing was persisted. */
  const savePractical = async (verdict: PassFail) => {
    if (!testingPractical) return;
    if (!practicalTask.trim()) {
      toast.error("Enter the practical task title.");
      return;
    }
    // The person who conducts the hands-on exam must be recorded — required.
    if (!practicalAssessor) {
      toast.error(
        "Select the Practical Assessment Assessor before recording the practical assessment.",
      );
      return;
    }
    const maxTotal = practicalCriteria.reduce((t, c) => t + (c.maxPoints || 0), 0);
    const earned = practicalCriteria.reduce(
      (t, c, idx) => t + (practicalScores[String(idx)] ?? 0),
      0,
    );
    // Rate is on the same 1-5 scale as the interview — percentage of the
    // maximum (criteria count × 5).
    const total = maxTotal > 0 ? Math.round((earned / (practicalCriteria.length * 5)) * 100) : 0;
    // The assessor's explicit Passed / Failed verdict for this process stage.
    const result: PassFail = verdict;
    const row: PracticalTestRow = {
      id: `PRT-${Date.now()}`,
      applicantId: testingPractical.id,
      name: testingPractical.name,
      position: testingPractical.position,
      taskTitle: practicalTask.trim(),
      criteria: practicalCriteria.map((c, idx) => ({
        ...c,
        comment: practicalComments[String(idx)] || null,
      })),
      scores: Object.fromEntries(
        practicalCriteria.map((_, idx) => [String(idx), practicalScores[String(idx)] ?? 0]),
      ),
      total,
      result,
      date: practicalDate,
      remarks: practicalRemarks,
    };

    if (testingPractical.dbId) {
      try {
        await practicalTestsApi.create(testingPractical.dbId, {
          assessor_user_id: practicalAssessor ? Number(practicalAssessor) : null,
          task_title: row.taskTitle,
          criteria_json: practicalCriteria.map((c, idx) => ({
            criterion: c.criterion,
            max_points: c.maxPoints,
            comment: practicalComments[String(idx)] || null,
          })),
          scores_json: row.scores,
          total_score: total,
          result,
          test_date: practicalDate,
          remarks: practicalRemarks || null,
        });
      } catch (e) {
        reportStageSaveFailure("Practical assessment", e);
        return;
      }
      // Secondary stage sync — the practical row is already saved and the
      // backend advances the stage in the same request, so a refusal here must
      // not make the recorded assessment look like it was lost.
      const isFailed = result === "Failed";
      const nextStage = isFailed ? "Rejected" : "Practical Test";
      await applicantsApi
        .update(testingPractical.dbId, { stage: nextStage })
        .catch((e) => console.warn("Stage sync deferred for practical assessment:", e));
    }

    setPracticalTests((prev) => [row, ...prev]);
    const isFailedPrac = result === "Failed";
    const nextStagePrac = isFailedPrac ? "Rejected" : "Practical Test";
    setStage(testingPractical.id, nextStagePrac);
    if (isFailedPrac) {
      setRows((prev) =>
        prev.map((r) =>
          r.id === testingPractical.id
            ? { ...r, stage: "Rejected", rejectedAt: new Date().toISOString() }
            : r,
        ),
      );
    }
    addAudit({
      actionType: "Practical Assessment Recorded",
      target: testingPractical.name,
      module: "Applicant Management",
      details: `Practical assessment "${row.taskTitle}" recorded — score ${total}%, verdict ${result}.`,
    });
    toast.success(`Practical assessment recorded — ${total}% (${result})`);
    setTestingPractical(null);
    // Re-read the saved records so the progress bar reflects them at once.
    syncAfterStageChange();
  };

  /** Snapshot of every process stage for the final evaluation preview. */
  const finalSnapshotFor = (a: Applicant) => {
    const test = assessmentTests.find((t) => t.applicantId === a.id);
    const practical = practicalTests.find((t) => t.applicantId === a.id);
    const initialAssessment = assessments.find((x) => x.applicantId === a.id && (x.round ?? "Initial") !== "Final");
    const finalAssessment = assessments.find((x) => x.applicantId === a.id && x.round === "Final");
    const finalInterviewRequired = requiresFinalInterview(a.position, a.requiresFinalInterview);
    const practicalRequired = requiresPractical(a.position, a.requiresPractical);
    const assessmentRequired = requiresAssessment(a.position, a.requiresAssessment);
    return {
      screeningScore: a.score,
      screeningStatus: statusMeta[a.status].label,
      interviewScore: initialAssessment?.total ?? null,
      interviewResult: initialAssessment?.result ?? null,
      finalInterviewRequired,
      finalInterviewScore: finalInterviewRequired ? (finalAssessment?.total ?? null) : null,
      finalInterviewResult: finalInterviewRequired ? (finalAssessment?.result ?? null) : null,
      testScore: assessmentRequired ? (test?.total ?? null) : null,
      testResult: assessmentRequired ? (test?.result ?? null) : null,
      assessmentRequired,
      practicalRequired,
      practicalScore: practical?.total ?? null,
      practicalResult: practical?.result ?? null,
    };
  };

  /** Opens the Final Evaluation modal for a candidate who completed the
   *  pipeline. Fetches the backend preview (system scores + overall) — the
   *  dialog displays it; HR picks Passed / Not Passed / Recommend to another
   *  Position. Candidates already evaluated open straight into the result
   *  view — the same modal where the applicant's offer reply (Accept /
   *  Decline applicant) is recorded. */
  const openFinalEvaluation = (a: Applicant) => {
    const existing = finalEvaluations.find((f) => f.applicantId === a.id);
    if (existing) {
      setViewingFinal(existing);
      return;
    }
    setFinalizing(a);
    // Defaults to the logged-in staff member signing off the final decision.
    setFinalAssessor(loggedInAssessorId);
    setFinalDate(isoOf(new Date()));
    setFinalRemarks("");
    setShowScoreBreakdown(false);
    setFinalPreview(null);
    if (a.dbId) {
      setFinalPreviewLoading(true);
      finalEvaluationsApi
        .preview(a.dbId)
        .then((p) => setFinalPreview(p))
        .catch((e) => console.warn("Could not load final evaluation preview:", e))
        .finally(() => setFinalPreviewLoading(false));
    }
  };

  /** Persists the final evaluation with the whole-process verdict. The
   *  recommendation comes from the three decision buttons in the dialog
   *  (Passed → Recommended for Hire · Not Passed → Not Recommended ·
   *  Recommend to another Position + the chosen post id).
   *  Scores are NEVER sent — the backend recalculates authoritatively.
   *  Recommended decisions email the offer with the 7-day response window;
   *  Not Passed fails the candidate in the pipeline. */
  const saveFinalEvaluation = async (
    recommendation: FinalRecommendation,
    recommendedJobPostId?: string,
    acknowledgeDiscrepancies?: boolean,
  ) => {
    if (!finalizing) return;
    // Whoever signs off the final decision must be recorded — required.
    if (!finalAssessor) {
      toast.error("Select who evaluated this candidate before saving the final evaluation.");
      return;
    }
    const altJobPostId = recommendedJobPostId ?? "";
    if (recommendation === "For Another Position" && !altJobPostId) {
      toast.error("Select one alternative position for this candidate.");
      return;
    }
    if (recommendation === "Not Recommended" && !finalRemarks.trim()) {
      toast.error("Evaluator remarks are required when the candidate did not pass.");
      return;
    }
    const snap = finalSnapshotFor(finalizing);
    const previewOverall =
      finalPreview?.overall_score_rounded ?? finalPreview?.overall_score ?? null;
    const row: FinalEvaluationRow = {
      id: `FIN-${Date.now()}`,
      applicantId: finalizing.id,
      name: finalizing.name,
      position: finalizing.position,
      screeningScore: finalPreview?.scores.screening_score ?? snap.screeningScore,
      screeningStatus: finalPreview?.scores.screening_status ?? snap.screeningStatus,
      interviewScore: finalPreview?.scores.interview_score ?? snap.interviewScore,
      interviewResult:
        (finalPreview?.scores.interview_result as PassFail | null) ?? snap.interviewResult,
      assessmentTestScore: finalPreview?.scores.assessment_test_score ?? snap.testScore,
      assessmentTestResult:
        (finalPreview?.scores.assessment_test_result as PassFail | null) ?? snap.testResult,
      practicalRequired: finalPreview?.practical_required ?? snap.practicalRequired,
      practicalTestScore: finalPreview
        ? finalPreview.scores.practical_test_score
        : snap.practicalScore,
      practicalTestResult: finalPreview
        ? (finalPreview.scores.practical_test_result as PassFail | null)
        : snap.practicalResult,
      overallScore: finalPreview?.overall_score ?? previewOverall,
      overallScoreRounded: previewOverall,
      scoreBreakdown:
        (finalPreview?.score_breakdown as FinalScoreBreakdownItem[] | undefined) ?? null,
      recommendation,
      recommendedJobPostId: altJobPostId ? Number(altJobPostId) : null,
      recommendedPositionTitle:
        dbJobPosts.find((j: any) => String(j.job_post_id) === String(altJobPostId))?.title ?? null,
      overallRemarks: finalRemarks,
      date: finalDate,
      evaluatedBy:
        assessors.find((u) => String(u.system_user_id) === String(finalAssessor))?.full_name ??
        null,
      evaluatedById: finalAssessor ? Number(finalAssessor) : null,
    };
    // Persist FIRST: a refused save must never be reported as saved.
    if (finalizing.dbId) {
      try {
        const saved = await finalEvaluationsApi.create(finalizing.dbId, {
          evaluated_by_user_id: finalAssessor ? Number(finalAssessor) : null,
          evaluation_date: finalDate,
          recommendation,
          overall_remarks: finalRemarks || null,
          acknowledge_discrepancies: Boolean(acknowledgeDiscrepancies),
          ...(recommendation === "For Another Position" && altJobPostId
            ? { recommended_job_post_id: Number(altJobPostId) }
            : {}),
        });
        const mapped = transformApiFinalEvaluation(saved);
        row.overallScore = mapped.overallScore ?? row.overallScore;
        row.overallScoreRounded = mapped.overallScoreRounded ?? row.overallScoreRounded;
        row.scoreBreakdown = mapped.scoreBreakdown ?? row.scoreBreakdown;
        row.recommendedJobPostId = mapped.recommendedJobPostId ?? row.recommendedJobPostId ?? null;
        row.recommendedPositionTitle =
          mapped.recommendedPositionTitle ?? row.recommendedPositionTitle ?? null;
      } catch (e) {
        reportStageSaveFailure("Final evaluation", e);
        return;
      }
      if (recommendation === "Not Recommended") {
        // Not Passed — the backend already moved the applicant to Rejected;
        // mirror it locally so the pipeline shows the failed state at once.
        setStage(finalizing.id, "Rejected");
      } else {
        // Secondary stage sync — the evaluation row is already saved and the
        // backend advances the stage in the same request, so a refusal here
        // must not make the recorded evaluation look like it was lost.
        await applicantsApi
          .update(finalizing.dbId, { stage: "Final Evaluation" })
          .catch((e) => console.warn("Stage sync deferred for final evaluation:", e));
        setStage(finalizing.id, "Final Evaluation");
      }
    } else {
      // Local-only record (mock fallback) — mirror the stage the backend
      // would have set so the pipeline card stays in step.
      setStage(
        finalizing.id,
        recommendation === "Not Recommended" ? "Rejected" : "Final Evaluation",
      );
    }

    setFinalEvaluations((prev) => [row, ...prev]);
    addAudit({
      actionType: "Final Evaluation Completed",
      target: finalizing.name,
      module: "Applicant Management",
      details: `Final evaluation completed for ${finalizing.name} — Overall ${
        row.overallScoreRounded ?? "n/a"
      }% (system calculated) — recommendation: ${recommendation}.`,
    });

    const subject = finalizing;
    setFinalizing(null);
    setFinalPreview(null);
    setRecommendFor(null);
    setRecommendJobPostId("");

    if (recommendation === "Not Recommended") {
      toast.success(`${subject.name} did not pass — recorded as Failed in the Pipeline Overview`);
    } else {
      // Passed / Recommend to another Position — open the wage dialog to
      // email the offer with the 7-day response window, then show the result
      // view so HR sees the pending offer (the reply is recorded here via Accept / Decline).
      openSendOfferDialog(subject);
      setViewingFinal(row);
    }

    // Re-read the saved records — the completed final evaluation turns every
    // applicable stage on the progress bar green.
    syncAfterStageChange();
  };

  /* ------------------------------------------------------------------ */
  /* Final Evaluation modal — shared sections                            */
  /* ------------------------------------------------------------------
     Laid out like the Review Screening dialog:
       1. top     — candidate basics + the system-calculated total score
                    (weighted from the processes applied to the position),
       2. middle  — a preview of every process result: resume screening,
                    interview assessment, assessment test and practical
                    test (stages the position skips read "Not applied"),
       3. bottom  — split horizontally: the HR decision on the left
                    (Passed / Not Passed / Recommend to other Position) and
                    the applicant's offer reply on the right (Accept /
                    Decline applicant with the start-of-work date).       */

  /** Section 1 — candidate basics + the system-calculated total score. */
  const finalEvalTopSection = (info: {
    applicant: Applicant;
    overallScore: number | null;
    breakdown: FinalScoreBreakdownItem[] | null;
    loading?: boolean;
    screeningScore: number | null;
    /** False when the applicant was never screened (no resume) — shown as "Not applied". */
    screeningApplicable?: boolean;
    interviewScore: number | null;
    finalInterviewRequired?: boolean;
    finalInterviewScore?: number | null;
    assessmentScore: number | null;
    assessmentRequired: boolean;
    practicalScore: number | null;
    practicalRequired: boolean;
  }) => {
    const a = info.applicant;
    const meta = statusMeta[a.status];
    const overall = info.overallScore;
    const chip = (label: string, value: number | null, skipped = false) => (
      <span
        key={label}
        className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
      >
        {label}{" "}
        <span className="font-semibold text-foreground">
          {skipped ? "Not applied" : value != null ? `${Math.round(value)}%` : "—"}
        </span>
      </span>
    );
    return (
      <div className="grid gap-3 rounded-lg border border-border/70 bg-card p-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-center">
        {/* Candidate basics */}
        <div className="flex min-w-0 items-start gap-3">
          <Avatar className="h-12 w-12 shrink-0">
            <AvatarFallback className="bg-secondary font-display text-sm font-semibold">
              {initials(a.name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-display text-lg font-semibold">{a.name}</p>
              <Badge variant="outline" className={meta.className}>
                {meta.label}
              </Badge>
              <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
                {a.stage}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-sm text-muted-foreground" title={a.position}>
              {a.position} · {a.id} · Applied {a.appliedAt}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {a.email}
              {a.phone ? ` · ${a.phone}` : ""}
            </p>
          </div>
        </div>

        {/* Total score — system calculated from the processes applied */}
        <div className="flex items-center gap-3 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2.5">
          {overall != null ? (
            <ScreeningScoreDonut score={overall} size={92} />
          ) : (
            <div className="flex h-[92px] w-[92px] shrink-0 items-center justify-center rounded-full border-4 border-muted font-display text-lg text-muted-foreground">
              —
            </div>
          )}
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-semibold text-primary">Total Score — System Calculated</p>
            {info.loading ? (
              <p className="text-xs text-muted-foreground">
                Calculating scores from completed evaluations…
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1">
                  {chip("Screening", info.screeningScore, info.screeningApplicable === false)}
                  {info.finalInterviewRequired ? (
                    <>
                      {chip("Initial", info.interviewScore)}
                      {chip("Final", info.finalInterviewScore ?? null)}
                    </>
                  ) : (
                    chip("Interview", info.interviewScore)
                  )}
                  {chip("Test", info.assessmentScore, !info.assessmentRequired)}
                  {chip("Practical", info.practicalScore, !info.practicalRequired)}
                </div>
                {(info.breakdown?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => setShowScoreBreakdown((v) => !v)}
                  >
                    {showScoreBreakdown ? "Hide score calculation" : "Show score calculation"}
                  </button>
                )}
                {showScoreBreakdown && info.breakdown && (
                  <div className="space-y-0.5 rounded-md border border-border bg-background p-2 text-[11px] text-muted-foreground">
                    {info.breakdown
                      .filter((b) => b.applied)
                      .map((b) => (
                        <div key={b.key} className="flex items-center justify-between gap-2">
                          <span>
                            {b.label} — {b.score != null ? `${Math.round(b.score)}%` : "—"} ×{" "}
                            {b.weight}%
                          </span>
                          <span>{b.contribution != null ? b.contribution.toFixed(2) : "—"}</span>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  /** Section 2 — compact preview of every process result. Stages the
   *  position does not apply are previewed as "Not applied" instead of a
   *  missing record. Descriptive lines come from the local stage records. */
  const finalEvalProcessPreview = (info: {
    applicant: Applicant;
    screeningScore: number | null;
    screeningStatus: string | null;
    screeningApplicable?: boolean;
    interviewScore: number | null;
    interviewResult: PassFail | null;
    finalInterviewRequired?: boolean;
    finalInterviewScore?: number | null;
    finalInterviewResult?: PassFail | null;
    assessmentRequired: boolean;
    assessmentScore: number | null;
    assessmentResult: PassFail | null;
    practicalRequired: boolean;
    practicalScore: number | null;
    practicalResult: PassFail | null;
    finalEvaluationRow?: FinalEvaluationRow | null;
  }) => {
    const a = info.applicant;
    const initialInterview =
      assessments.find((x) => x.applicantId === a.id && (x.round ?? "Initial") !== "Final") ?? null;
    const finalInterview =
      assessments.find((x) => x.applicantId === a.id && x.round === "Final") ?? null;
    const test = assessmentTests.find((x) => x.applicantId === a.id) ?? null;
    const practical = practicalTests.find((x) => x.applicantId === a.id) ?? null;
    const cardClass =
      "flex h-full min-h-[124px] flex-col justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2.5";
    const verdictBadge = (result: PassFail | null) =>
      result ? (
        <Badge
          variant="outline"
          className={
            result === "Passed"
              ? "border-success/40 bg-success/10 text-success"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }
        >
          {result}
        </Badge>
      ) : (
        <Badge
          variant="outline"
          className="border-warning/40 bg-warning/15 text-warning-foreground"
        >
          Pending
        </Badge>
      );
    const scoreLine = (score: number | null) => (
      <span className="font-display text-lg font-semibold leading-none tabular-nums text-primary">
        {score != null ? `${Math.round(score)}%` : "—"}
      </span>
    );
    const viewFullBtn = (onClick: () => void) => (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex cursor-pointer items-center gap-1 self-start text-[11px] font-semibold text-primary hover:underline"
      >
        <Eye className="h-3 w-3" /> View Full Result
      </button>
    );
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">Process Results</p>
          <p className="text-xs text-muted-foreground">
            Click View Full Result on any stage to inspect its complete record.
          </p>
        </div>
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {/* Resume screening */}
          <div className={cardClass}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <FileText className="h-3.5 w-3.5 text-primary" /> Resume Screening
                </p>
                {info.screeningApplicable === false ? (
                  <Badge variant="outline" className="border-border text-muted-foreground">
                    Not applied
                  </Badge>
                ) : (
                  scoreLine(info.screeningScore)
                )}
              </div>
              <p className="line-clamp-2 text-xs text-muted-foreground">
                {info.screeningApplicable === false
                  ? "Not applicable — no resume on file."
                  : (info.screeningStatus ?? "No screening record yet.")}
              </p>
            </div>
            {info.screeningApplicable !== false &&
              viewFullBtn(() =>
                setFullResultTarget({
                  kind: "screening",
                  applicant: a,
                  screeningScore: info.screeningScore,
                  screeningStatus: info.screeningStatus,
                  screeningApplicable: info.screeningApplicable,
                }),
              )}
          </div>

          {/* Initial / Interview assessment */}
          <div className={cardClass}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <User className="h-3.5 w-3.5 text-primary" />{" "}
                  {info.finalInterviewRequired ? "Initial Interview" : "Interview Assessment"}
                </p>
                {scoreLine(info.interviewScore)}
              </div>
              <div className="flex items-center gap-1.5">{verdictBadge(info.interviewResult)}</div>
              <p className="line-clamp-2 text-xs text-muted-foreground">
                {initialInterview?.remarks?.trim()
                  ? initialInterview.remarks
                  : initialInterview
                    ? `Outcome: ${initialInterview.outcome}`
                    : "No interview recorded yet."}
              </p>
            </div>
            {(initialInterview || info.interviewScore != null) &&
              viewFullBtn(() =>
                setFullResultTarget({
                  kind: "initial_interview",
                  applicant: a,
                  assessment: initialInterview,
                  fallbackScore: info.interviewScore,
                  fallbackResult: info.interviewResult,
                }),
              )}
          </div>

          {/* Final interview (when required by position) */}
          {info.finalInterviewRequired && (
            <div className={cardClass}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <User className="h-3.5 w-3.5 text-primary" /> Final Interview
                  </p>
                  {scoreLine(info.finalInterviewScore ?? null)}
                </div>
                <div className="flex items-center gap-1.5">
                  {verdictBadge(info.finalInterviewResult ?? null)}
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {finalInterview?.remarks?.trim()
                    ? finalInterview.remarks
                    : finalInterview
                      ? `Outcome: ${finalInterview.outcome}`
                      : "No final interview recorded yet."}
                </p>
              </div>
              {(finalInterview || info.finalInterviewScore != null) &&
                viewFullBtn(() =>
                  setFullResultTarget({
                    kind: "final_interview",
                    applicant: a,
                    assessment: finalInterview,
                    fallbackScore: info.finalInterviewScore ?? null,
                    fallbackResult: info.finalInterviewResult ?? null,
                  }),
                )}
            </div>
          )}

          {/* Assessment test */}
          <div className={cardClass}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <ClipboardCheck className="h-3.5 w-3.5 text-primary" /> Assessment Test
                </p>
                {info.assessmentRequired ? scoreLine(info.assessmentScore) : null}
              </div>
              {info.assessmentRequired ? (
                <>
                  <div className="flex items-center gap-1.5">
                    {verdictBadge(info.assessmentResult)}
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {test
                      ? `${test.title} — passing score ${test.passing}%`
                      : "No assessment test recorded yet."}
                  </p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Not applied — this position does not require an assessment test.
                </p>
              )}
            </div>
            {info.assessmentRequired &&
              (test || info.assessmentScore != null) &&
              viewFullBtn(() =>
                setFullResultTarget({
                  kind: "assessment_test",
                  applicant: a,
                  test,
                  fallbackScore: info.assessmentScore,
                  fallbackResult: info.assessmentResult,
                }),
              )}
          </div>

          {/* Practical assessment */}
          <div className={cardClass}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <GraduationCap className="h-3.5 w-3.5 text-primary" /> Practical Assessment
                </p>
                {info.practicalRequired ? scoreLine(info.practicalScore) : null}
              </div>
              {info.practicalRequired ? (
                <>
                  <div className="flex items-center gap-1.5">
                    {verdictBadge(info.practicalResult)}
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {practical?.remarks?.trim()
                      ? practical.remarks
                      : practical
                        ? "Practical assessment recorded."
                        : "No practical assessment recorded yet."}
                  </p>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Not applied — this position does not require a practical assessment.
                </p>
              )}
            </div>
            {info.practicalRequired &&
              (practical || info.practicalScore != null) &&
              viewFullBtn(() =>
                setFullResultTarget({
                  kind: "practical_assessment",
                  applicant: a,
                  practical,
                  fallbackScore: info.practicalScore,
                  fallbackResult: info.practicalResult,
                }),
              )}
          </div>

          {/* Final evaluation result (when already recorded) */}
          {info.finalEvaluationRow && (
            <div className={cardClass}>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Award className="h-3.5 w-3.5 text-primary" /> Final Evaluation
                  </p>
                  {scoreLine(
                    info.finalEvaluationRow.overallScoreRounded ??
                      info.finalEvaluationRow.overallScore ??
                      null,
                  )}
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {info.finalEvaluationRow.recommendation} · {info.finalEvaluationRow.date}
                </p>
              </div>
              {viewFullBtn(() =>
                setFullResultTarget({
                  kind: "final_evaluation",
                  applicant: a,
                  finalEvaluation: info.finalEvaluationRow!,
                }),
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  /** Offer banner — the 7-day response window and the HR-recorded reply,
   *  shown above the bottom action split in the Final Evaluation modal. */
  const finalEvalOfferBanner = (a: Applicant, recommendation: FinalRecommendation | null) => {
    const offer = offerStateOf(a);
    if (!offer) {
      return (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
            recommendation === "Not Recommended"
              ? "border-destructive/30 bg-destructive/5 font-semibold text-destructive"
              : "border-border/70 bg-muted/30 text-muted-foreground",
          )}
        >
          {recommendation === "Not Recommended" ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Not passed — recorded as Failed in
              the Pipeline Overview.
            </>
          ) : (
            <>
              <Mail className="h-3.5 w-3.5 shrink-0" /> No offer email sent yet — Passed or
              Recommend to another Position emails the applicant with a 7-day response window.
            </>
          )}
        </div>
      );
    }
    return (
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs",
          offer.status === "Accepted"
            ? "border-success/30 bg-success/5 font-semibold text-success"
            : offer.status === "Pending" && !offer.expired
              ? "border-warning/40 bg-warning/10 font-semibold text-warning-foreground"
              : "border-destructive/30 bg-destructive/5 font-semibold text-destructive",
        )}
      >
        <Mail className="h-3.5 w-3.5 shrink-0" />
        {offer.status === "Pending" && !offer.expired ? (
          <span>
            Offer sent — awaiting the applicant's response
            {offer.daysLeft != null
              ? ` · ${offer.daysLeft} day${offer.daysLeft === 1 ? "" : "s"} left`
              : ""}
            . No response within 7 days is treated as a declined applicant.
          </span>
        ) : offer.status === "Pending" ? (
          <span>
            No response within the 7-day window — treated as a declined applicant (Failed).
          </span>
        ) : offer.status === "Accepted" ? (
          <span>
            Offer accepted
            {a.offerResponseChannel ? ` — replied via ${a.offerResponseChannel}` : ""}
            {offer.startDate ? `, start of work ${offer.startDate}` : ""}. Filed under New Hire
            Onboarding → Pre-onboarding.
          </span>
        ) : (
          <span>
            Offer declined
            {a.offerResponseChannel ? ` — replied via ${a.offerResponseChannel}` : ""} — recorded as
            Failed in the Pipeline Overview.
          </span>
        )}
      </div>
    );
  };

  /** Section 3 (right) — records the applicant's emailed reply. Accepting
   *  asks for the start-of-work date (onboarding day-count anchor). */
  const finalEvalResponseActions = (a: Applicant, enabled: boolean) => {
    const offer = offerStateOf(a);
    const canAnswer =
      a.stage !== "Hired" &&
      a.stage !== "Rejected" &&
      offer?.status !== "Accepted" &&
      offer?.status !== "Declined" &&
      !(offer?.expired ?? false);
    return (
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">
          Applicant&apos;s reply to the offer
        </p>
        <p className="text-xs text-muted-foreground">
          HR records the applicant's reply here and how it arrived (Email, SMS, call or in person).
          Accepting also asks for the start-of-work date — it anchors the New Hire Onboarding
          days-of-work count.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!enabled || !canAnswer || offerActionBusy}
            onClick={() => openAcceptOffer(a)}
          >
            <CheckCircle2 className="mr-1.5 h-4 w-4" /> Record acceptance
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={!enabled || !canAnswer || offerActionBusy}
            onClick={() => openDeclineOffer(a)}
          >
            <XCircle className="mr-1.5 h-4 w-4" /> Record decline
          </Button>
        </div>
        {!enabled ? (
          <p className="text-xs text-warning">
            Record the HR decision first — Passed / Recommend sends the offer, then the applicant's
            reply is recorded here.
          </p>
        ) : null}
      </div>
    );
  };

  /** Section 3 (left) — the HR decision buttons (Passed / Not Passed /
   *  Recommend to another Position). */
  const finalEvalDecisionActions = () => {
    if (!finalizing) return null;
    const requireAssessor = () => {
      if (!finalAssessor) {
        toast.error("Select who evaluated this candidate (Evaluated by) before deciding.");
        return false;
      }
      return true;
    };
    return (
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">HR decision</p>
        <p className="text-xs text-muted-foreground">
          Passed and Recommend email the offer — the applicant has 7 days to reply, otherwise they
          are treated as declined. Not Passed fails the candidate in the pipeline.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="border-success/40 text-success hover:bg-success/10 hover:text-success"
            onClick={() => {
              if (!requireAssessor()) return;
              const hasDiscrepancy = (finalPreview?.blocking_verification_issues ?? 0) > 0;
              if (hasDiscrepancy) {
                askConfirm({
                  title: "Acknowledge Document Discrepancy?",
                  description: `${finalizing.name} has ${finalPreview?.blocking_verification_issues} unresolved document verification discrepancy(ies). Do you wish to acknowledge the warning and proceed to mark as Passed / send the offer?`,
                  confirmLabel: "Acknowledge & Send Offer",
                  onConfirm: () =>
                    void saveFinalEvaluation("Recommended for Hire", undefined, true),
                });
              } else {
                askConfirm({
                  title: "Mark this candidate as Passed?",
                  description: `${finalizing.name} will be evaluated as "Recommended for Hire" and the offer email will be sent — the applicant has 7 days to respond.`,
                  confirmLabel: "Yes, Passed — send offer",
                  onConfirm: () => void saveFinalEvaluation("Recommended for Hire"),
                });
              }
            }}
          >
            <CheckCircle2 className="mr-1.5 h-4 w-4" /> Passed
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              if (!requireAssessor()) return;
              if (!finalRemarks.trim()) {
                toast.error(
                  "Evaluator remarks are required when the candidate did not pass — add them above.",
                );
                return;
              }
              askConfirm({
                title: "Mark this candidate as Not Passed?",
                description: `${finalizing.name} will be evaluated as "Not Recommended" and recorded as Failed in the Pipeline Overview.`,
                confirmLabel: "Yes, Not Passed",
                destructive: true,
                onConfirm: () => void saveFinalEvaluation("Not Recommended"),
              });
            }}
          >
            <XCircle className="mr-1.5 h-4 w-4" /> Not Passed
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!requireAssessor()) return;
              setRecommendFor(finalizing);
              setRecommendJobPostId("");
            }}
          >
            <Repeat2 className="mr-1.5 h-4 w-4" /> Recommend to other Position
          </Button>
        </div>
      </div>
    );
  };

  /** Moves the applicant to another vacancy — locally AND on the database
   *  (job post reassignment + stage reset), so it survives a refresh. */
  const confirmRefer = async (targetTitle: string) => {
    const applicant = referring;
    if (!applicant) return;
    /* The target must be a real job post: job_post_id is the only thing the
       backend can persist a referral against. */
    const targetPost =
      referralOptions(applicant, dbJobPosts).find((o) => o.post.title === targetTitle)?.post ??
      dbJobPosts.find((j) => j.title === targetTitle);
    if (!targetPost) {
      toast.error(
        `"${targetTitle}" has no open job post, so the referral cannot be saved. Pick a vacancy from the list.`,
      );
      return;
    }
    const jobPostId = targetPost.job_post_id;
    setRows((prev) =>
      prev.map((x) =>
        x.id === applicant.id
          ? {
              ...x,
              position: targetTitle,
              jobId: String(jobPostId),
              status: "fit",
              stage: "Screened",
            }
          : x,
      ),
    );
    addAudit({
      actionType: "Applicant Transferred",
      target: applicant.name,
      module: "Screening",
      details: `Transferred from ${applicant.position} to ${targetTitle}.`,
    });
    toast.success(`${applicant.name} referred to ${targetTitle}`);
    setReferring(null);
    closeReview();

    try {
      if (applicant.dbId) {
        await applicantsApi.update(applicant.dbId, {
          job_post_id: jobPostId,
          stage: "Screened",
          status: "fit",
          flags_json: [...(applicant.flags ?? []), `Referred to ${targetTitle}`],
        });
        if (applicant.email) {
          toast.success(`Job offer email sent to ${applicant.email}`);
        }
      }
    } catch (e) {
      console.warn("Could not persist referral or send offer email:", e);
      toast.error("The referral could not be saved to the database.");
    }
  };

  /** Book an Interview — every dropdown/field must be filled before the
   *  "Request facility & schedule" / "Schedule interview" button is enabled. */
  const bookingMissingFields = [
    !schedule.applicant && "Select Applicant",
    !schedule.date && "Interview Date",
    !schedule.time && "Time Slot",
    !schedule.interviewer && "Interviewer",
    // A facility request is only raised for On-site bookings — Virtual
    // interviews are held over Zoom and never reserve a room.
    schedule.mode === "On-site" &&
      !(schedule.facilityId && schedule.facilityId !== "none") &&
      "Request Facility",
  ].filter(Boolean) as string[];

  /** Book an Interview summary — display only, derived from the same
   *  `schedule` state the confirm action already validates. */
  const selectedBookingApplicant = rows.find((a) =>
    schedule.applicantDbId != null
      ? a.dbId === schedule.applicantDbId
      : schedule.applicantId
        ? a.id === schedule.applicantId
        : schedule.applicant
          ? a.name === schedule.applicant
          : false,
  );
  const bookingDateObj = schedule.date ? new Date(`${schedule.date}T00:00:00`) : null;
  const bookingDateValid = !!bookingDateObj && !Number.isNaN(bookingDateObj.getTime());
  const bookingFacility = facilities.find((f) => f.id === schedule.facilityId);
  const bookingTotalFields = 4 + (schedule.mode === "On-site" ? 1 : 0);

  const monthCells = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      return { date, inMonth: date.getMonth() === viewMonth.getMonth() };
    });
  }, [viewMonth]);

  const dailySchedule = useMemo(
    () =>
      buildSlotSchedule(
        slotSettings.startTime,
        slotSettings.intervalMinutes,
        slotSettings.slotCount,
        slotSettings.breakEnabled,
        slotSettings.breakStart,
        slotSettings.breakEnd,
      ),
    [
      slotSettings.startTime,
      slotSettings.intervalMinutes,
      slotSettings.slotCount,
      slotSettings.breakEnabled,
      slotSettings.breakStart,
      slotSettings.breakEnd,
    ],
  );

  /** Bookable slot labels — excludes any slot that overlaps the configured break window. */
  const slotsForSelected = useMemo(
    () => dailySchedule.filter((s) => !s.isBreak).map((s) => s.label),
    [dailySchedule],
  );

  /** Slots shown in the booking modal — working hours only (7 AM–6 PM).
   *  The full day still exists in the calendar; anything outside this
   *  window is bookable via the modal's custom time inputs. Showing all
   *  46 slots made the modal a long scroll. */
  const bookingSlots = useMemo(
    () =>
      slotsForSelected.filter((label) => {
        const m = parseInterviewTimeToMinutes(label);
        return m == null || (m >= 7 * 60 && m < 18 * 60);
      }),
    [slotsForSelected],
  );

  /** Maximum concurrent interviews per slot — limited by whichever is scarcer, interviewers or rooms. */
  const capacityPerSlot = Math.max(
    1,
    Math.min(
      slotSettings.capacityPerSlot,
      slotSettings.interviewersAvailable,
      slotSettings.roomsAvailable,
    ),
  );

  /** True when an interview row occupies the slot label — same start time, or
   *  a custom range (start – end) that spans the slot (including past midnight). */
  const interviewCoversSlot = (i: Interview, slotLabel: string) => {
    if (i.time === slotLabel) return true;
    if (!i.endTime) return false;
    const start = parseInterviewTimeToMinutes(i.time);
    const end = parseInterviewTimeToMinutes(i.endTime);
    const slot = parseInterviewTimeToMinutes(slotLabel);
    if (start === null || end === null || slot === null || start === end) return false;
    // Same-day range, or an overnight range that wraps past midnight.
    return end > start ? start < slot && slot < end : slot > start || slot < end;
  };

  /** Live bookings in one slot on one date — the interview being rescheduled
   *  is ignored so keeping its own slot is not counted twice. */
  const bookingsInSlot = (date: string, slotLabel: string) =>
    interviews.filter(
      (i) =>
        i.date === date &&
        i.status !== "Cancelled" &&
        i.id !== rescheduling?.id &&
        interviewCoversSlot(i, slotLabel),
    ).length;

  /** True when the requested facility (room / meeting space) already holds a
   *  live interview in the same date + time slot. The interview currently being
   *  rescheduled is ignored so keeping its own slot is not a conflict. */
  const facilityBookedInSlot = (facilityId: string, date: string, time: string) => {
    if (!facilityId || facilityId === "none") return false;
    const facility = facilities.find((f) => f.id === facilityId);
    if (!facility) return false;
    return interviews.some(
      (i) =>
        i.date === date &&
        interviewCoversSlot(i, time) &&
        i.status !== "Cancelled" &&
        i.id !== rescheduling?.id &&
        i.facilityName === facility.name,
    );
  };

  const readyToAssess = rows.filter(
    (a) =>
      a.stage === "Interview Scheduled" &&
      !assessments.some((x) => x.applicantId === a.id) &&
      // An interview that was cancelled must never leave the candidate in the
      // assessment queue — there must be a live (non-cancelled) booking.
      interviews.some((i) => matchesInterviewApplicant(i, a) && i.status !== "Cancelled"),
  );

  type AssessmentRow =
    | {
        kind: "ready";
        a: Applicant;
        iv?: (typeof interviews)[number] | undefined;
      }
    | {
        kind: "completed";
        r: AssessmentResult;
        iv?: (typeof interviews)[number] | undefined;
      };

  const deptForPosition = (position: string) =>
    displayPositions.find((p) => p.title === position)?.department ?? "—";

  /** Outcome label for an interview row — a candidate rejected after the
   *  interview stays in the list, only labelled "Rejected". */
  const assessmentRowOutcome = (row: AssessmentRow): string => {
    if (row.kind === "ready") return "Ready for Interview";
    const src = rows.find((a) => a.id === row.r.applicantId);
    return src?.stage === "Rejected" ? "Rejected" : row.r.outcome;
  };

  const assessmentRowsAll: AssessmentRow[] = [
    ...(assessmentFilter !== "completed"
      ? readyToAssess
          .filter((a) => !isHiddenStage(a))
          .map((a) => ({
            kind: "ready" as const,
            a,
            iv: interviews.find((i) => matchesInterviewApplicant(i, a)),
          }))
      : []),
    ...(assessmentFilter !== "ready"
      ? assessments
          .filter((r) => {
            const src = rows.find((a) => a.id === r.applicantId);
            if (!src) return true;
            // A candidate rejected after the assessment STAYS in the list
            // (labelled "Rejected"); the other past-decision stages don't.
            if (src.stage === "Rejected") return true;
            return !isHiddenStage(src) && !noLongerAssessable(src);
          })
          .map((r) => ({
            kind: "completed" as const,
            r,
            iv: interviews.find((i) => i.applicant === r.name),
          }))
      : []),
  ];

  const assessmentRows = assessmentRowsAll.filter((row) => {
    const name = row.kind === "ready" ? row.a.name : row.r.name;
    const position = row.kind === "ready" ? row.a.position : row.r.position;
    const dept = deptForPosition(position);
    const outcome = assessmentRowOutcome(row);
    const q = assessmentSearch.trim().toLowerCase();
    return (
      (!q || `${name} ${position} ${dept} ${outcome}`.toLowerCase().includes(q)) &&
      (assessmentDept === "all" || dept === assessmentDept) &&
      (assessmentOutcome === "all" || outcome === assessmentOutcome)
    );
  });

  const assessmentSort = useSort(assessmentRows, {
    name: (row) => (row.kind === "ready" ? row.a.name : row.r.name),
    position: (row) => (row.kind === "ready" ? row.a.position : row.r.position),
    department: (row) => deptForPosition(row.kind === "ready" ? row.a.position : row.r.position),
    score: (row) => (row.kind === "ready" ? row.a.score : row.r.total),
    status: (row) => assessmentRowOutcome(row),
    details: (row) =>
      row.kind === "ready"
        ? row.iv
          ? `Interviewed ${row.iv.date} — ${row.iv.time}`
          : "Interview not booked"
        : `Interviewed ${row.r.date} — ${row.r.remarks}`,
  });

  const auditFiltered = auditLog
    .filter((e) => (auditActionFilter === "all" ? true : e.actionType === auditActionFilter))
    .filter((e) => (auditDeptFilter === "all" ? true : e.actorDepartment === auditDeptFilter))
    .filter((e) => (auditActorFilter === "all" ? true : e.actorName === auditActorFilter))
    .filter((e) =>
      auditSearch
        ? `${e.actorName} ${e.target} ${e.actionType} ${e.module} ${e.details}`
            .toLowerCase()
            .includes(auditSearch.toLowerCase())
        : true,
    );

  const auditSort = useSort(auditFiltered, {
    timestamp: (e) => `${e.date} ${e.time}`,
    actorName: (e) => e.actorName,
    actorPosition: (e) => e.actorPosition,
    actorDepartment: (e) => e.actorDepartment,
    actionType: (e) => e.actionType,
    target: (e) => e.target,
    module: (e) => e.module,
    details: (e) => e.details,
  });

  /* --- Pipeline Overview: one row per applicant —
     Interview (schedule + result) → Assessment Test → Practical → Final.
     Merged view of the four scattered lists, per pipeline-overview-mockup.html.
     Hired applicants stay visible here as read-only (View only) so their
     completed pipeline can still be inspected; other lists keep hiding them
     via isHiddenStage. --- */
  const pipelineRows = useMemo(() => {
    const base = rows;
    return base
      .map((a) => {
        const live = interviews.find(
          (i) => matchesInterviewApplicant(i, a) && i.status !== "Cancelled",
        );
        const anyInterview =
          live ?? interviews.find((i) => matchesInterviewApplicant(i, a)) ?? undefined;
        const assessment = assessments.find((x) => x.applicantId === a.id);
        const test = assessmentTests.find((t) => t.applicantId === a.id);
        const practical = practicalTests.find((t) => t.applicantId === a.id);
        const final = finalEvaluations.find((f) => f.applicantId === a.id);
        const requiresPrac = requiresPractical(a.position, a.requiresPractical);
        const requiresTest = requiresAssessment(a.position, a.requiresAssessment);
        const needsSchedule =
          a.stage === "Accepted" &&
          !interviews.some((i) => matchesInterviewApplicant(i, a) && i.status !== "Cancelled");
        const readyForTest =
          requiresTest &&
          (a.stage === "Assessment Test" ||
            (a.stage === "Assessed" && assessment?.result === "Passed"));
        const readyForPractical =
          requiresPrac &&
          (a.stage === "Practical Test" ||
            (requiresTest
              ? (a.stage === "Assessment Test" || a.stage === "Assessed") &&
                test?.result === "Passed"
              : a.stage === "Assessed" && assessment?.result === "Passed"));
        const readyForFinal =
          ((requiresTest
            ? (a.stage === "Practical Test" ||
                a.stage === "Assessment Test" ||
                a.stage === "Assessed" ||
                a.stage === "Final Evaluation") &&
              test?.result === "Passed"
            : (a.stage === "Assessed" || a.stage === "Final Evaluation") &&
              assessment?.result === "Passed") &&
            (!requiresPrac || practical?.result === "Passed")) ||
          (!requiresTest &&
            (a.stage === "Practical Test" ||
              a.stage === "Assessed" ||
              a.stage === "Final Evaluation") &&
            (!requiresPrac || practical?.result === "Passed"));
        return {
          a,
          interview: anyInterview,
          liveInterview: live,
          assessment,
          test,
          practical,
          final,
          requiresPrac,
          requiresTest,
          needsSchedule,
          readyForTest,
          readyForPractical,
          readyForFinal,
        };
      })
      .filter(({ a, interview, liveInterview, assessment, test, practical, final }) => {
        if (showArchivedAndBlocked) {
          if (pipelineResult === "archived" && !a.isArchived) return false;
          if ((pipelineResult === "blocked" || pipelineResult === "block") && !a.isActiveBlocked)
            return false;
          if (pipelineResult === "all" && !a.isArchived && !a.isActiveBlocked) return false;
        } else {
          if (a.isArchived || a.isActiveBlocked) return false;

          if (pipelineResult === "passed") {
            const ok =
              assessment?.result === "Passed" ||
              test?.result === "Passed" ||
              practical?.result === "Passed" ||
              (final != null && final.recommendation !== "Not Recommended");
            if (!ok) return false;
          }
          if (pipelineResult === "failed") {
            const offer = offerStateOf(a);
            const bad =
              assessment?.result === "Failed" ||
              test?.result === "Failed" ||
              practical?.result === "Failed" ||
              final?.recommendation === "Not Recommended" ||
              // A declined offer (or one whose 7-day window lapsed) fails the
              // applicant even though the final evaluation recommended them.
              offer?.status === "Declined" ||
              (offer?.expired ?? false);
            if (!bad) return false;
          }
          if (pipelineResult === "pending") {
            if (test || practical || final) return false;
          }
          if (pipelineResult === "perfect") {
            // Metric-card quick filter — candidates marked perfect for the job
            // matching the selected time range (Today / Week / Month / All).
            if (a.status !== "fit") return false;
            if (!isApplicantInPerfectRange(a, perfectRange)) return false;
          }
        }
        if (pipelinePosition !== "all" && a.position !== pipelinePosition) return false;
        if (pipelineStage !== "all" && a.stage !== pipelineStage) return false;
        if (interviewScheduleFilter !== "all") {
          const hasLive = !!liveInterview && liveInterview.status !== "Cancelled";
          const isCompleted = interview?.status === "Completed" || !!assessment;
          const isCancelled = !hasLive && interview?.status === "Cancelled";
          if (interviewScheduleFilter === "booked" && !hasLive) return false;
          if (interviewScheduleFilter === "unscheduled" && (hasLive || isCompleted)) return false;
          if (interviewScheduleFilter === "completed" && !isCompleted) return false;
          if (interviewScheduleFilter === "cancelled" && !isCancelled) return false;
        }
        if (interviewRoundFilter !== "all") {
          const round =
            liveInterview?.round ??
            interview?.round ??
            (a.stage === "Final Interview" ? "Final" : "Initial");
          if (round !== interviewRoundFilter) return false;
        }
        if (
          pipelineSearch &&
          !`${a.name} ${a.id} ${a.position}`.toLowerCase().includes(pipelineSearch.toLowerCase())
        )
          return false;
        if (pipelineScheduledDate) {
          // Quick filter — applicants whose live interview is booked on the
          // selected day (Today Scheduled Interview metric / Daily Schedule
          // Preview). Cancelled bookings never match.
          const booked = liveInterview ?? interview;
          if (!booked || booked.status === "Cancelled" || booked.date !== pipelineScheduledDate) {
            return false;
          }
        }
        return true;
      });
  }, [
    rows,
    interviews,
    assessments,
    assessmentTests,
    practicalTests,
    finalEvaluations,
    pipelinePosition,
    pipelineStage,
    interviewScheduleFilter,
    interviewRoundFilter,
    pipelineSearch,
    pipelineResult,
    pipelineScheduledDate,
    showArchivedAndBlocked,
    perfectRange,
  ]);

  const pipelineSort = useSort(pipelineRows, {
    applicant: (r) => r.a.name,
    applied: (r) => r.a.appliedAt,
    stage: (r) => r.a.stage,
    screening: (r) => r.a.score,
    interview: (r) => r.assessment?.total ?? null,
    assessment: (r) => r.test?.total ?? null,
    practical: (r) => r.practical?.total ?? null,
    final: (r) => r.final?.recommendation ?? null,
  });

  const [applicantPageSize, setApplicantPageSize] = useState(10);
  const [pipelinePageSize, setPipelinePageSize] = useState(10);
  const applicantPage = usePagination(applicantSort.sorted, applicantPageSize);
  const assessmentPage = usePagination(assessmentSort.sorted);
  const pipelinePage = usePagination(pipelineSort.sorted, pipelinePageSize);
  const auditPage = usePagination(auditSort.sorted);

  /* ------------------------------------------------------------------ */
  /* Stage board data — Application / Screening / Interview / Assessment */
  /* / Final Evaluation tabs.                                            */
  /* ------------------------------------------------------------------ */

  /** Counts shown on the recruitment pipeline tracker. */
  const pipelineStageCounts = useMemo(
    () => ({
      application: rows.length,
      screening: rows.filter((a) => a.stage === "Screened").length,
      interview: rows.filter((a) =>
        ["Accepted", "Interview Scheduled", "Assessed"].includes(a.stage),
      ).length,
      assessment: rows.filter((a) => ["Assessment Test", "Practical Test"].includes(a.stage))
        .length,
      final: rows.filter((a) => ["Final Interview", "Final Evaluation", "Offer"].includes(a.stage))
        .length,
    }),
    [rows],
  );

  /** Next interviews, soonest first — the Application tab's middle-left card. */
  /**
   * Interview verdict per booking. The assessor's assessment record carries the
   * Passed / Failed result; a booking that only reports "Completed", or an
   * applicant already holding a downstream record, counts as interviewed.
   */
  const interviewOutcomes = useMemo(() => {
    const outcomes = new Map<string, PassFail | "Completed">();
    for (const iv of interviews) {
      const applicant = rows.find((r) => matchesInterviewApplicant(iv, r));
      const assessment = applicant
        ? assessments.find((x) => x.applicantId === applicant.id)
        : assessments.find((x) => x.name === iv.applicant);
      const movedOn = applicant
        ? assessmentTests.some((t) => t.applicantId === applicant.id) ||
          practicalTests.some((t) => t.applicantId === applicant.id) ||
          finalEvaluations.some((f) => f.applicantId === applicant.id)
        : false;
      const outcome =
        assessment?.result ?? (movedOn || iv.status === "Completed" ? "Completed" : null);
      if (outcome) outcomes.set(iv.id, outcome);
    }
    return outcomes;
  }, [interviews, rows, assessments, assessmentTests, practicalTests, finalEvaluations]);

  const upcomingInterviews = useMemo(
    () =>
      [...interviews]
        .filter(
          (i) => i.status !== "Cancelled" && i.date >= TODAY_ISO && !interviewOutcomes.has(i.id),
        )
        .sort((a, b) => {
          const byDate = a.date.localeCompare(b.date);
          if (byDate !== 0) return byDate;
          return (
            (parseInterviewTimeToMinutes(a.time) ?? 0) - (parseInterviewTimeToMinutes(b.time) ?? 0)
          );
        })
        .slice(0, 4),
    [interviews, interviewOutcomes],
  );

  /** Monday–Sunday week that contains the selected anchor date — the
   *  interview week grid. The anchor moves with every booking/reschedule. */
  const interviewWeek = useMemo(() => {
    const base = new Date(`${interviewWeekAnchor}T00:00:00`);
    const monday = new Date(base);
    monday.setDate(base.getDate() - ((base.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return { date: d, iso: isoOf(d) };
    });
  }, [interviewWeekAnchor]);

  /** Days shown in the month view (6 weeks, Monday-first). */
  const scheduleMonthCells = useMemo(() => {
    const base = new Date(`${interviewWeekAnchor}T00:00:00`);
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const start = new Date(first);
    start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(start);
      date.setDate(start.getDate() + i);
      return { date, iso: isoOf(date), inMonth: date.getMonth() === first.getMonth() };
    });
  }, [interviewWeekAnchor]);

  const interviewOverviewCounts = {
    scheduled: interviews.filter((i) => i.status === "Scheduled").length,
    completed: interviews.filter((i) => i.status === "Completed").length,
    pending: interviews.filter((i) => i.status === "Scheduled" && i.date >= TODAY_ISO).length,
  };

  const interviewWeekGrid = useMemo(() => {
    const HOUR_HEIGHT = 52;
    const MIN_CARD_HEIGHT = 40;
    const DEFAULT_DURATION = 60;
    const minutesOf = (time: string) => parseInterviewTimeToMinutes(time) ?? 540;
    const booked = interviews.filter(
      (i) => i.status !== "Cancelled" && interviewWeek.some((d) => d.iso === i.date),
    );
    // Frame only the hours that hold bookings (default 7 AM–6 PM), growing
    // automatically for earlier/later interviews — a fixed 24-hour grid
    // buried every booking under ~19 empty rows of scrolling.
    const rangeStart = booked.map((i) => minutesOf(i.time));
    const rangeEnd = booked.map((i) => {
      const s = minutesOf(i.time);
      const e = i.endTime ? minutesOf(i.endTime) : s + DEFAULT_DURATION;
      return e > s ? e : s + DEFAULT_DURATION;
    });
    const startHour = booked.length
      ? Math.max(0, Math.min(7, Math.floor(Math.min(...rangeStart) / 60)))
      : 7;
    const endHour = booked.length
      ? Math.min(24, Math.max(18, Math.ceil(Math.max(...rangeEnd) / 60)))
      : 18;
    return {
      startHour,
      endHour,
      hourHeight: HOUR_HEIGHT,
      days: interviewWeek.map((day) => {
        const scheduled = booked
          .filter((i) => i.date === day.iso)
          .map((i) => {
            const start = minutesOf(i.time);
            const end = i.endTime ? minutesOf(i.endTime) : start + DEFAULT_DURATION;
            return { iv: i, start, end: end > start ? end : start + DEFAULT_DURATION };
          })
          .sort((a, b) => a.start - b.start || a.end - b.end);

        // Greedy lane assignment keeps overlapping interviews side by side
        // instead of stacking them on top of each other.
        const laneEnds: number[] = [];
        const placed = scheduled.map((item) => {
          let lane = laneEnds.findIndex((laneEnd) => laneEnd <= item.start);
          if (lane === -1) {
            lane = laneEnds.length;
            laneEnds.push(item.end);
          } else {
            laneEnds[lane] = item.end;
          }
          return { ...item, lane };
        });

        return {
          ...day,
          items: placed.map((item) => {
            const overlapping = placed.filter(
              (other) => other.start < item.end && other.end > item.start,
            );
            const laneCount = Math.max(...overlapping.map((other) => other.lane)) + 1;
            return {
              iv: item.iv,
              top: ((item.start - startHour * 60) / 60) * HOUR_HEIGHT,
              height: Math.max(MIN_CARD_HEIGHT, ((item.end - item.start) / 60) * HOUR_HEIGHT - 2),
              lane: item.lane,
              laneCount,
            };
          }),
        };
      }),
    };
  }, [interviews, interviewWeek]);

  // Scroll the full-day grid to the focused interview (or first booking / current hour)
  // once per week; otherwise the 24-hour frame opens on empty midnight rows.
  useEffect(() => {
    if (scheduleView !== "week") return;
    const el = weekScrollRef.current;
    if (!el) return;
    if (
      !focusedInterviewId &&
      weekScrollAnchor.current === interviewWeekAnchor &&
      el.scrollTop !== 0
    ) {
      return;
    }
    weekScrollAnchor.current = interviewWeekAnchor;
    const focusedItem = focusedInterviewId
      ? interviewWeekGrid.days
          .flatMap((d) => d.items)
          .find((item) => item.iv.id === focusedInterviewId)
      : undefined;
    const firstTop = interviewWeekGrid.days
      .flatMap((d) => d.items.map((item) => item.top))
      .sort((a, b) => a - b)[0];
    // Offset past the sticky day header (~56px) plus breathing room, so the
    // first booking sits fully below the header instead of sliding under it.
    const target = focusedItem
      ? Math.max(0, focusedItem.top - 64)
      : firstTop != null
        ? Math.max(0, firstTop - 64)
        : Math.max(0, (new Date().getHours() - 1) * interviewWeekGrid.hourHeight);
    el.scrollTop = Math.max(0, Math.min(target, el.scrollHeight - el.clientHeight));
  }, [focusedInterviewId, interviewWeekAnchor, interviewWeekGrid, scheduleView]);

  /** Aggregate screening requirement match across every applicant, grouped by
   *  the same four criteria HR configures in Recruitment Management. */
  const screeningCriteriaMatch = useMemo(() => {
    type CriteriaKey = "skills" | "experience" | "education" | "certifications";
    const totals: Record<CriteriaKey, { found: number; total: number }> = {
      skills: { found: 0, total: 0 },
      experience: { found: 0, total: 0 },
      education: { found: 0, total: 0 },
      certifications: { found: 0, total: 0 },
    };
    rows.forEach((a) => {
      screeningViewModel(a).rows.forEach((r) => {
        if (!(r.group in totals)) return;
        const bucket = totals[r.group as CriteriaKey];
        bucket.total += 1;
        if (r.state !== "missing") bucket.found += 1;
      });
    });
    return [
      { key: "skills" as const, label: "Skills", ...totals.skills },
      { key: "experience" as const, label: "Work experience", ...totals.experience },
      { key: "education" as const, label: "Education", ...totals.education },
      { key: "certifications" as const, label: "Certifications", ...totals.certifications },
    ].map((c) => ({
      ...c,
      pct: c.total > 0 ? Math.round((c.found / c.total) * 100) : 0,
    }));
  }, [rows]);

  /** Combined assessment + practical queue: one row per applicant. */
  const assessmentBoardRows = useMemo(() => {
    return rows
      .map((a) => {
        const assessment = assessments.find((x) => x.applicantId === a.id);
        const test = assessmentTests.find((t) => t.applicantId === a.id);
        const practical = practicalTests.find((t) => t.applicantId === a.id);
        const requiresTest = requiresAssessment(a.position, a.requiresAssessment);
        const requiresPrac = requiresPractical(a.position, a.requiresPractical);
        const readyForTest =
          requiresTest &&
          (a.stage === "Assessment Test" ||
            (a.stage === "Assessed" && assessment?.result === "Passed"));
        const readyForPractical =
          requiresPrac &&
          (a.stage === "Practical Test" ||
            (requiresTest
              ? (a.stage === "Assessment Test" || a.stage === "Assessed") &&
                test?.result === "Passed"
              : a.stage === "Assessed" && assessment?.result === "Passed"));
        return {
          a,
          test,
          practical,
          requiresTest,
          requiresPrac,
          readyForTest,
          readyForPractical,
        };
      })
      .filter((r) => !!r.test || !!r.practical || r.readyForTest || r.readyForPractical);
  }, [rows, assessments, assessmentTests, practicalTests]);

  type AssessmentQueueRow = (typeof assessmentBoardRows)[number];

  const assessmentBoardFiltered = useMemo(() => {
    const q = assessmentSearch.trim().toLowerCase();
    return assessmentBoardRows.filter((r) => {
      const dept = deptForPosition(r.a.position);
      return (
        (!q || `${r.a.name} ${r.a.position} ${dept} ${r.a.stage}`.toLowerCase().includes(q)) &&
        (assessmentDept === "all" || dept === assessmentDept)
      );
    });
  }, [assessmentBoardRows, assessmentSearch, assessmentDept]);

  /** Single assessment queue: written and practical progress side by side, so
   *  one applicant is one row. */
  const assessmentQueueRows = useMemo(
    () => [...assessmentBoardFiltered].sort((a, b) => a.a.name.localeCompare(b.a.name)),
    [assessmentBoardFiltered],
  );

  const [assessmentBoardPageSize, setAssessmentBoardPageSize] = useState(10);
  const [finalBoardPageSize, setFinalBoardPageSize] = useState(10);
  const assessmentQueueSort = useSort(assessmentQueueRows, {
    name: (r) => r.a.name,
    position: (r) => r.a.position,
    test: (r) => r.test?.total ?? null,
    practical: (r) => r.practical?.total ?? null,
  });
  const assessmentQueuePage = usePagination(assessmentQueueSort.sorted, assessmentBoardPageSize);

  /** Final Stage rows: one mapping shared by the interview and evaluation queues. */
  const finalStageRows = useMemo(() => {
    return rows.map((a) => {
      const initialAssessment = assessments.find(
        (x) => x.applicantId === a.id && (x.round ?? "Initial") === "Initial",
      );
      const finalAssessment = assessments.find(
        (x) => x.applicantId === a.id && x.round === "Final",
      );
      const finalInterview =
        interviews.find(
          (i) => matchesInterviewApplicant(i, a) && i.round === "Final" && i.status !== "Cancelled",
        ) ?? interviews.find((i) => matchesInterviewApplicant(i, a) && i.round === "Final");
      const assessment = initialAssessment;
      const test = assessmentTests.find((t) => t.applicantId === a.id);
      const practical = practicalTests.find((t) => t.applicantId === a.id);
      const requiresTest = requiresAssessment(a.position, a.requiresAssessment);
      const requiresPrac = requiresPractical(a.position, a.requiresPractical);
      const requiresFinal = requiresFinalInterview(a.position, a.requiresFinalInterview);
      const finalInterviewPassed = !requiresFinal || finalAssessment?.result === "Passed";
      // Assessment stage complete — independent of the Final interview so the
      // row stays in the queue when the position flag is switched on.
      const assessmentReady =
        ((requiresTest
          ? [
              "Practical Test",
              "Assessment Test",
              "Assessed",
              "Final Interview",
              "Final Evaluation",
            ].includes(a.stage) && test?.result === "Passed"
          : ["Assessed", "Final Interview", "Final Evaluation"].includes(a.stage) &&
            assessment?.result === "Passed") &&
          (!requiresPrac || practical?.result === "Passed")) ||
        (!requiresTest &&
          ["Practical Test", "Assessed", "Final Interview", "Final Evaluation"].includes(a.stage) &&
          (!requiresPrac || practical?.result === "Passed"));
      // A flagged position must pass the final interview before the evaluation.
      // Include the assessment stages once their prerequisites are done —
      // otherwise switching the flag on hides rows that were already waiting.
      const awaitingFinalInterview =
        requiresFinal &&
        finalAssessment?.result !== "Passed" &&
        (["Assessed", "Final Interview"].includes(a.stage) || assessmentReady);
      const ready = finalInterviewPassed && assessmentReady;
      const finalBlockedHint = finalBookingBlocker({
        requiresTest,
        requiresPractical: requiresPrac,
        stage: a.stage,
        initialResult: assessment?.result,
        testResult: test?.result,
        practicalResult: practical?.result,
      });
      return {
        a,
        final: finalEvaluations.find((f) => f.applicantId === a.id),
        offer: offerStateOf(a),
        ready,
        finalAssessment,
        finalInterview,
        requiresFinal,
        awaitingFinalInterview,
        canBookFinal: finalBlockedHint === null,
        finalBlockedHint,
      };
    });
  }, [rows, assessments, assessmentTests, practicalTests, finalEvaluations, interviews]);

  /** One Final Stage queue: interview booking and evaluation state per row. */
  const finalBoardRows = useMemo(
    () =>
      finalStageRows.filter(
        (r) =>
          r.finalInterview ||
          r.awaitingFinalInterview ||
          !!r.final ||
          r.ready ||
          ["Final Interview", "Final Evaluation", "Offer", "Hired"].includes(r.a.stage) ||
          (r.a.stage === "Rejected" && !!r.finalAssessment),
      ),
    [finalStageRows],
  );

  const finalBoardFiltered = useMemo(() => {
    const q = pipelineSearch.trim().toLowerCase();
    return finalBoardRows.filter((r) => {
      if (q && !`${r.a.name} ${r.a.position}`.toLowerCase().includes(q)) return false;
      if (finalPositionFilter !== "all" && r.a.position !== finalPositionFilter) return false;
      if (finalStatusFilter !== "all") {
        const interviewActive =
          !!r.finalInterview && r.finalInterview.status !== "Cancelled";
        const notRecommended =
          r.final?.recommendation === "Not Recommended" ||
          r.offer?.status === "Declined" ||
          (r.offer?.expired ?? false) ||
          r.a.stage === "Rejected";
        if (
          finalStatusFilter === "final_interview" &&
          !(r.a.stage === "Final Interview" || (interviewActive && !r.finalAssessment))
        )
          return false;
        if (
          finalStatusFilter === "awaiting_evaluation" &&
          !(!r.final && !r.awaitingFinalInterview && r.ready)
        )
          return false;
        if (
          finalStatusFilter === "awaiting_offer" &&
          !(r.final && !r.offer?.status && r.final.recommendation !== "Not Recommended")
        )
          return false;
        if (finalStatusFilter === "hired" && r.a.stage !== "Hired") return false;
        if (finalStatusFilter === "not_passed" && !notRecommended) return false;
      }
      return true;
    });
  }, [finalBoardRows, pipelineSearch, finalPositionFilter, finalStatusFilter]);

  const finalBoardSort = useSort<
    (typeof finalBoardRows)[number],
    "name" | "position" | "interview" | "score" | "recommendation" | "status"
  >(
    finalBoardFiltered,
    {
      name: (r) => r.a.name,
      position: (r) => r.a.position,
      interview: (r) =>
        r.finalInterview
          ? `${r.finalInterview.date} ${String(
              parseInterviewTimeToMinutes(r.finalInterview.time) ?? 0,
            ).padStart(4, "0")}`
          : null,
      score: (r) => r.final?.overallScoreRounded ?? r.final?.overallScore ?? null,
      recommendation: (r) => r.final?.recommendation ?? null,
      status: (r) => r.offer?.status ?? r.a.stage,
    },
    { key: "score", dir: "desc" },
  );
  const finalBoardPage = usePagination(finalBoardSort.sorted, finalBoardPageSize);

  const auditActionTypes = Array.from(new Set(auditLog.map((e) => e.actionType))).sort();
  const auditActors = Array.from(new Set(auditLog.map((e) => e.actorName))).sort();

  /**
   * Applicants available in "1. Select Applicant":
   * only accepted ones (Accept &amp; Schedule), no applicant that is already
   * booked, and none that moved past the interview stage (assessment etc.).
   */
  const scheduleApplicantsBase = rows.filter(
    (a) =>
      a.stage === "Accepted" &&
      // Cancelled interviews don't count as booked — the applicant is
      // selectable again for re-booking.
      !interviews.some((i) => matchesInterviewApplicant(i, a) && i.status !== "Cancelled") &&
      !["Assessed", "Offer", "Hired", "Rejected"].includes(a.stage) &&
      (scheduleDept === "all" ||
        displayPositions.find((p) => p.title === a.position)?.department === scheduleDept) &&
      (schedulePosition === "all" || a.position === schedulePosition),
  );

  const scheduleApplicants = [
    ...scheduleApplicantsBase,
    // While rescheduling, the applicant being moved stays selectable even
    // though they already have a booked interview.
    ...(rescheduling
      ? rows.filter(
          (a) =>
            a.name === rescheduling.applicant &&
            (scheduleDept === "all" ||
              displayPositions.find((p) => p.title === a.position)?.department === scheduleDept) &&
            (schedulePosition === "all" || a.position === schedulePosition),
        )
      : []),
    // Safety net: the applicant preselected via "Accept & Schedule" (or the
    // Schedule action) must always be selectable, even when the department /
    // position filter or the booked-interview check would otherwise exclude
    // them (e.g. DB/department name mismatches).
    ...(schedule.applicant
      ? rows.filter((a) => {
          const selected =
            schedule.applicantDbId != null
              ? a.dbId === schedule.applicantDbId
              : schedule.applicantId
                ? a.id === schedule.applicantId
                : a.name === schedule.applicant;
          return selected && !scheduleApplicantsBase.some((b) => b.id === a.id);
        })
      : []),
  ].filter((a, idx, arr) => arr.findIndex((x) => x.id === a.id) === idx);
  /**
   * Interviewer options for "Book an Interview". The seeded hospitality
   * interviewers are kept for their departments/roles, and active system users
   * are appended so the person booked here is also a real assessor account —
   * the interview's Assessor field then auto-selects them (and is required).
   */
  const scheduleInterviewers = useMemo(() => {
    const inDept = (dept: string) => scheduleDept === "all" || dept === scheduleDept;
    const build = (scoped: boolean) => {
      const matches = (dept: string) => (scoped ? inDept(dept) : true);
      const seeded = interviewers.filter((s) => matches(s.department));
      const taken = new Set(seeded.map((s) => s.name.trim().toLowerCase()));
      const users = assessors
        .map((u) => ({
          id: `U${u.system_user_id}`,
          name: (u.full_name ?? "").trim(),
          role: u.department_name ?? "System user",
          department: u.department_name ?? "",
        }))
        .filter((u) => !!u.name && !taken.has(u.name.toLowerCase()) && matches(u.department));
      return [...seeded, ...users];
    };
    // A department may have no designated interviewers (e.g. a freshly added
    // one). Never leave the required Interviewer field empty — fall back to
    // every available interviewer so the booking can still be completed.
    const scoped = build(true);
    return scoped.length > 0 ? scoped : build(false);
  }, [assessors, scheduleDept]);

  /**
   * The applicant open in the View screen — always resolved against the live
   * rows so a finished process (interview / test / practical / final) is
   * reflected immediately in the stepper and section badges without a refresh.
   */
  const viewedApplicant = viewingApplicant
    ? (rows.find((r) => r.id === viewingApplicant.id) ?? viewingApplicant)
    : null;

  /** Latest actor per applicant for the compact "Processed by" column. The
   *  list APIs return newest-first, so the first hit wins. */
  const processedByApplicant = useMemo(() => {
    const map = new Map<string, { interviewer?: string; assessor?: string; evaluator?: string }>();
    const entry = (id: string) => {
      let current = map.get(id);
      if (!current) {
        current = {};
        map.set(id, current);
      }
      return current;
    };
    for (const i of interviews) {
      if (i.applicantId && i.interviewer) entry(i.applicantId).interviewer ??= i.interviewer;
    }
    for (const p of practicalTests) {
      if (p.applicantId && p.assessor) entry(p.applicantId).assessor ??= p.assessor;
    }
    for (const f of finalEvaluations) {
      if (f.applicantId && f.evaluatedBy) entry(f.applicantId).evaluator ??= f.evaluatedBy;
    }
    return map;
  }, [interviews, practicalTests, finalEvaluations]);
  /** Live applicant for the right-side profile panel. */
  const previewApplicantLive = previewApplicant
    ? (rows.find((r) => r.id === previewApplicant.id) ?? previewApplicant)
    : null;
  const previewInterview = previewApplicantLive
    ? (interviews.find(
        (i) => matchesInterviewApplicant(i, previewApplicantLive) && i.status !== "Cancelled",
      ) ?? interviews.find((i) => matchesInterviewApplicant(i, previewApplicantLive)))
    : null;
  const previewAudit = previewApplicantLive
    ? auditLog.filter(
        (e) =>
          e.target.includes(previewApplicantLive.name) ||
          e.target.includes(previewApplicantLive.id) ||
          e.details.includes(previewApplicantLive.name) ||
          e.details.includes(previewApplicantLive.id),
      )
    : [];

  return (
    <div>
      {gateDialog}
      {printDialog}
      {viewedApplicant ? (
        <ApplicantViewScreen
          key={viewedApplicant.id}
          a={viewedApplicant}
          docs={applicantDocs[viewedApplicant.id] ?? []}
          interviews={interviews.filter((i) => matchesInterviewApplicant(i, viewedApplicant))}
          assessments={assessments.filter((x) => x.applicantId === viewedApplicant.id)}
          assessmentTests={assessmentTests.filter((t) => t.applicantId === viewedApplicant.id)}
          practicalTests={practicalTests.filter((t) => t.applicantId === viewedApplicant.id)}
          finalEvaluations={finalEvaluations.filter((f) => f.applicantId === viewedApplicant.id)}
          audit={auditLog.filter(
            (e) =>
              e.target.includes(viewedApplicant.name) ||
              e.target.includes(viewedApplicant.id) ||
              e.details.includes(viewedApplicant.name) ||
              e.details.includes(viewedApplicant.id),
          )}
          passing={passing}
          slotDurationMinutes={slotSettings.intervalMinutes}
          onBack={() => setViewingApplicant(null)}
          onReview={() => openReview(viewedApplicant)}
          onRecomputeRanking={() => recomputeRanking(viewedApplicant)}
          recomputingRanking={recomputingRanking}
          onSchedule={() => {
            setViewingApplicant(null);
            setTab("scheduling");
          }}
          onStartInterview={(round = "Initial") => {
            const iv =
              interviews.find(
                (x) =>
                  matchesInterviewApplicant(x, viewedApplicant) &&
                  (x.round ?? "Initial") === round &&
                  x.status !== "Cancelled",
              ) ??
              interviews.find(
                (x) =>
                  matchesInterviewApplicant(x, viewedApplicant) && (x.round ?? "Initial") === round,
              );
            if (iv?.mode === "Virtual") openZoomRoom(viewedApplicant, round);
            else startInterviewFor(viewedApplicant, round);
          }}
          onScheduleFinalInterview={() => {
            setViewingApplicant(null);
            setSchedule((s) => ({
              ...s,
              applicant: viewedApplicant.name,
              applicantId: viewedApplicant.id,
              applicantDbId: viewedApplicant.dbId ?? null,
              round: "Final",
            }));
            setBookingFocus(true);
            setTab("scheduling");
          }}
          onAcceptAndSchedule={() => {
            // Show the resume screening result first — the review dialog's
            // Accept & schedule continues into the booking form.
            setViewingApplicant(null);
            openReview(viewedApplicant);
          }}
          onRescheduleInterview={(i) => {
            rescheduleInterview(i);
            setViewingApplicant(null);
          }}
          showAcceptInterview={
            viewedApplicant.stage === "Screened" &&
            !interviews.some((i) => matchesInterviewApplicant(i, viewedApplicant)) &&
            !assessments.some((x) => x.applicantId === viewedApplicant.id)
          }
          showScheduleInterview={
            viewedApplicant.stage === "Accepted" &&
            !interviews.some(
              (i) => matchesInterviewApplicant(i, viewedApplicant) && i.status !== "Cancelled",
            )
          }
          showRescheduleInterview={(() => {
            const live = interviews.find(
              (i) => matchesInterviewApplicant(i, viewedApplicant) && i.status !== "Cancelled",
            );
            return (
              !!live &&
              !assessments.some((x) => x.applicantId === viewedApplicant.id) &&
              live.status !== "Cancelled" &&
              !["Hired", "Rejected"].includes(viewedApplicant.stage) &&
              !isInterviewLocked(live)
            );
          })()}
          onStartTest={() => void openAssessmentTest(viewedApplicant)}
          onStartPractical={() => openPractical(viewedApplicant)}
          onCopyTestLink={() => copyApplicantTestLink(viewedApplicant)}
          inviteBusy={inviteBusyId === viewedApplicant.id}
          onStartFinal={() => openFinalEvaluation(viewedApplicant)}
          onViewInterview={(r) => setViewingInterview(r)}
          onViewTest={(t) => setViewingAssessmentTest(t)}
          onViewPractical={(t) => setViewingPractical(t)}
          onViewFinal={(f) => setViewingFinal(f)}
          finalDecided={["Hired", "Rejected"].includes(viewedApplicant.stage)}
          history={viewHistory}
          historyLoading={viewHistoryLoading}
          onOverrideCooldown={overrideViewingCooldown}
          overrideBusy={overrideBusy}
          isSuperAdmin={isSuperAdmin}
          onMoveToStage={(ap) => openMoveToStage(ap)}
          onReopen={(ap) => openReopen(ap)}
          onCorrectHiring={(ap) => openCorrectHiring(ap)}
          onArchive={(ap) => openArchive(ap)}
          onRestore={(ap) => openRestore(ap)}
          onBlock={(ap) => openBlock(ap)}
          onUnblock={(ap) => openUnblock(ap)}
        />
      ) : (
        <>
          <div className="-mx-1 mb-4 space-y-3 px-1 pb-1 pt-1">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center text-primary">
                  <Users className="h-11 w-11 fill-current" strokeWidth={1.25} />
                </span>
                <div>
                  <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-[32px]">
                    Applicant Management
                  </h1>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Track and manage your recruitment process efficiently.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-start">
                <ReportMenu
                  size="sm"
                  label="Generate report"
                  reports={[
                    ...reportOptions.map((option) => ({
                      id: option.id,
                      title: option.title,
                      description: option.description,
                      recordCount: rows.length,
                      build: () => buildApplicantReportData(option),
                    })),
                    {
                      id: "audit",
                      title: "History & Audit",
                      description: "Every recorded action with actor, module and details.",
                      recordCount: auditLog.length,
                      build: () => buildAuditReportData(),
                    },
                  ]}
                />
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Re-apply cooldown settings"
                  title="Re-apply cooldown settings"
                  onClick={() => {
                    setCooldownDraft(String(cooldownDays));
                    setCooldownOpen(true);
                  }}
                >
                  <Settings2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {loading ? (
              <div
                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
                aria-busy="true"
                aria-label="Loading metrics"
              >
                {Array.from({ length: 4 }).map((_, i) => (
                  <div
                    key={`skeleton-metric-${i}`}
                    className="flex items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-3.5"
                  >
                    <Skeleton className="h-12 w-12 rounded-xl" />
                    <div className="space-y-2">
                      <Skeleton className="h-3 w-24" />
                      <Skeleton className="h-5 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  {
                    label: "Total Applicants",
                    value: rows.length,
                    icon: Users,
                    onClick: () => goToApplicants("all"),
                  },
                  {
                    label: "New Applications",
                    value: rows.filter((a) => a.stage === "Screened").length,
                    icon: UserPlus,
                    onClick: goToNewApplicants,
                  },
                  {
                    label: "Perfect for the Job",
                    value: rows.filter((a) => a.status === "fit").length,
                    icon: Trophy,
                    onClick: goToPerfectForJob,
                  },
                  {
                    label: "Today's Interviews",
                    value: interviews.filter(
                      (i) => i.date === TODAY_ISO && i.status !== "Cancelled",
                    ).length,
                    icon: CalendarDays,
                    onClick: goToTodayInterviews,
                  },
                ].map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={m.onClick}
                    className="group flex w-full cursor-pointer items-center gap-4 rounded-xl border border-border/60 bg-card px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <m.icon className="h-6 w-6" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-muted-foreground">
                        {m.label}
                      </span>
                      <span className="mt-1 block font-display text-2xl font-bold leading-none tabular-nums text-foreground">
                        {m.value.toLocaleString()}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}

            <RecruitmentPipelineTracker
              counts={pipelineStageCounts}
              active={
                tab === "screening"
                  ? "screening"
                  : tab === "scheduling"
                    ? "interview"
                    : tab === "assessment"
                      ? "assessment"
                      : tab === "final"
                        ? "final"
                        : "application"
              }
              onSelect={(next) => {
                if (next === "history" && tab !== "history") {
                  setLastTabBeforeHistory(tab);
                }
                setTab(next);
              }}
            />
          </div>

          <Tabs value={tab} onValueChange={setTab}>
            {/* RANKING + TABLE */}
            <TabsContent value="ranking" className=" space-y-6">
              <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
                {/* Upcoming interviews */}
                <Card className="flex flex-col border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                  <CardContent className="flex h-full flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="flex items-center gap-2 font-display text-base font-bold">
                        <CalendarDays className="h-4.5 w-4.5 text-primary" />
                        Upcoming Interviews
                      </h2>
                      <button
                        type="button"
                        onClick={() => setTab("scheduling")}
                        className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        View calendar <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-4 flex flex-1 flex-col gap-2.5">
                      {!loading && upcomingInterviews.length === 0 ? (
                        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border/80 px-4 py-8 text-center">
                          <CalendarClock className="h-7 w-7 text-muted-foreground/60" />
                          <p className="mt-2 text-sm font-medium text-foreground">
                            No upcoming interviews
                          </p>
                          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                            Accept a screened applicant to book their interview from the Interview
                            tab.
                          </p>
                        </div>
                      ) : (
                        upcomingInterviews.slice(0, 3).map((iv, index) => {
                          const d = new Date(`${iv.date}T00:00:00`);
                          const valid = !Number.isNaN(d.getTime());
                          const applicant = rows.find((r) => r.name === iv.applicant);
                          return (
                            <div
                              key={iv.id}
                              className={cn(
                                "flex items-center gap-3 rounded-xl border px-3 py-2.5",
                                index === 0
                                  ? "border-primary/25 bg-primary/[0.045]"
                                  : "border-border/60 bg-card",
                              )}
                            >
                              <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-primary/10 py-1.5">
                                <span className="text-[10px] font-bold uppercase leading-none tracking-[0.18em] text-primary">
                                  {valid
                                    ? d.toLocaleDateString("en-US", { month: "short" })
                                    : iv.date}
                                </span>
                                <span className="mt-0.5 font-display text-xl font-bold leading-none tabular-nums text-primary">
                                  {valid ? String(d.getDate()).padStart(2, "0") : "—"}
                                </span>
                                <span className="mt-1 text-[10px] font-semibold uppercase leading-none tracking-wide text-primary/75">
                                  {valid ? d.toLocaleDateString("en-US", { weekday: "short" }) : ""}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="min-w-0 truncate text-[11px] font-semibold tabular-nums text-muted-foreground">
                                    {iv.time}
                                    {iv.endTime ? ` – ${iv.endTime}` : ""}
                                  </p>
                                  <span className="shrink-0 rounded-md bg-primary-strong px-2 py-0.5 text-[10px] font-semibold leading-4 text-primary-foreground">
                                    {iv.mode === "Virtual" ? "Online" : "On-site"}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => applicant && setPreviewApplicant(applicant)}
                                  disabled={!applicant}
                                  className="mt-1 block max-w-full cursor-pointer truncate text-left text-sm font-semibold leading-tight text-foreground transition-colors hover:text-primary"
                                >
                                  {iv.applicant}
                                </button>
                                <p className="truncate text-xs leading-snug text-muted-foreground">
                                  {iv.position}
                                </p>
                                <p className="mt-0.5 truncate text-[11px] leading-snug text-muted-foreground">
                                  {iv.mode} · {iv.interviewer}
                                </p>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Top candidates */}
                <Card className="flex flex-col border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                  <CardContent className="flex h-full flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 font-display text-base font-bold">
                        <Trophy className="h-4.5 w-4.5 text-primary" />
                        Top 5 Candidates
                      </h3>
                      <button
                        type="button"
                        onClick={() => setTab("screening")}
                        className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline"
                      >
                        View rankings <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <ol className="mt-2 flex flex-1 flex-col justify-center divide-y divide-border/50">
                      {loading
                        ? Array.from({ length: 5 }).map((_, i) => (
                            <li key={`skeleton-top5-${i}`} className="flex items-center gap-3 py-2">
                              <Skeleton className="h-5 w-5 rounded-full" />
                              <Skeleton className="h-8 w-8 rounded-full" />
                              <div className="min-w-0 flex-1 space-y-1">
                                <Skeleton className="h-3.5 w-32" />
                              </div>
                              <Skeleton className="h-4 w-10" />
                            </li>
                          ))
                        : topFiveToday.map((a, i) => (
                            <li
                              key={a.id}
                              className="group flex cursor-pointer items-center gap-2.5 py-2"
                              onClick={() => setPreviewApplicant(a)}
                            >
                              <span
                                className={cn(
                                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                                  i === 0
                                    ? "bg-gold text-gold-foreground"
                                    : i === 1
                                      ? "bg-muted text-foreground"
                                      : i === 2
                                        ? "bg-[#c98a4b] text-white"
                                        : "text-muted-foreground",
                                )}
                              >
                                {i + 1}
                              </span>
                              <Avatar className="h-8 w-8 shrink-0">
                                <AvatarFallback className="bg-secondary text-[11px] font-medium text-foreground">
                                  {initials(a.name)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
                                  {a.name}
                                </p>
                                <div className="mt-1 flex items-center gap-2">
                                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                                    <div
                                      className={cn(
                                        "h-full rounded-full",
                                        i < 3
                                          ? "bg-gradient-to-r from-primary to-[#a8322f]"
                                          : "bg-gradient-to-r from-[#d9852f] to-gold",
                                      )}
                                      style={{ width: `${Math.min(100, a.score)}%` }}
                                    />
                                  </div>
                                  <span className="w-11 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">
                                    {a.score}%
                                  </span>
                                </div>
                              </div>
                            </li>
                          ))}
                      {!loading && topFiveToday.length === 0 && (
                        <li className="flex flex-1 items-center justify-center p-6 text-center text-xs text-muted-foreground">
                          No screened candidates yet. New resumes appear here after ranking.
                        </li>
                      )}
                    </ol>
                  </CardContent>
                </Card>
              </div>

              <Card ref={applicantListRef} className="scroll-mt-28 border-border/70">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h2 className="flex items-center gap-2 font-display text-base font-bold">
                        <Users className="h-4.5 w-4.5 text-primary" />
                        Applicants
                      </h2>
                      {rankingFilter !== "all" && (
                        <Badge
                          variant="outline"
                          className="gap-1 border-primary/30 bg-primary/10 text-primary"
                        >
                          {rankingFilter === "passed" ? "Passed screening" : "Ready to assess"}
                          <button
                            type="button"
                            className="ml-1 hover:opacity-70"
                            onClick={() => setRankingFilter("all")}
                            aria-label="Clear quick filter"
                          >
                            ×
                          </button>
                        </Badge>
                      )}
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                      <div className="relative min-w-[12rem] flex-1 sm:w-72">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search by name, email, or position…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          className="w-full pl-8"
                        />
                      </div>
                      <Select value={positionFilter} onValueChange={setPositionFilter}>
                        <SelectTrigger className="w-[calc(50%-0.25rem)] sm:w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Positions</SelectItem>
                          {displayPositions.map((p) => (
                            <SelectItem key={p.id} value={p.title}>
                              {p.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger className="w-[calc(50%-0.25rem)] sm:w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Status</SelectItem>
                          {(Object.keys(statusMeta) as ApplicantStatus[]).map((k) => (
                            <SelectItem key={k} value={k}>
                              {statusMeta[k].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {(search ||
                        positionFilter !== "all" ||
                        statusFilter !== "all" ||
                        rankingFilter !== "all") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-9 px-2 text-xs text-muted-foreground"
                          onClick={() => {
                            setSearch("");
                            setPositionFilter("all");
                            setStatusFilter("all");
                            setStageFilter("all");
                            setRankingFilter("all");
                          }}
                        >
                          Clear filters
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={showArchivedAndBlocked ? "secondary" : "outline"}
                        className="h-9 gap-1.5 px-3 text-xs"
                        onClick={() => {
                          setShowArchivedAndBlocked((v) => !v);
                          setPipelineResult("all");
                        }}
                        title="Toggle between active applicants and archived/blocked applicants"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {showArchivedAndBlocked
                          ? "Show active applicants"
                          : "Show archived & blocked"}
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3">
                    <ListBody>
                      {/* `min-w` keeps every column readable on phones: the shared
                          Table wrapper already scrolls horizontally, so the table
                          slides instead of squeezing the labels together. */}
                      <Table className="table-fixed text-xs min-w-[980px]">
                        <TableHeader>
                          <TableRow className="border-border/50 hover:bg-transparent">
                            <SortHead
                              sortKey="name"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[22%]"
                            >
                              Applicant
                            </SortHead>
                            <SortHead
                              sortKey="position"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[18%]"
                            >
                              Position
                            </SortHead>
                            <SortHead
                              sortKey="applied"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[16%]"
                            >
                              Applied Date
                            </SortHead>
                            <SortHead
                              sortKey="stage"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[14%]"
                            >
                              Status
                            </SortHead>
                            <TableHead className="hidden w-[14%] lg:table-cell">
                              Processed by
                            </TableHead>
                            <TableHead className="w-[16%] text-center">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loading
                            ? Array.from({ length: 5 }).map((_, i) => (
                                <TableRow key={`skeleton-${i}`}>
                                  <TableCell>
                                    <div className="flex min-w-0 items-center gap-2">
                                      <Skeleton className="h-7 w-7 rounded-full" />
                                      <Skeleton className="h-4 w-40" />
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    <Skeleton className="h-4 w-32" />
                                  </TableCell>
                                  <TableCell>
                                    <Skeleton className="h-4 w-20" />
                                  </TableCell>
                                  <TableCell className="hidden lg:table-cell">
                                    <Skeleton className="h-4 w-28" />
                                  </TableCell>
                                  <TableCell>
                                    <Skeleton className="h-5 w-20 rounded-full" />
                                  </TableCell>
                                  <TableCell>
                                    <Skeleton className="mx-auto h-7 w-16 rounded-full" />
                                  </TableCell>
                                </TableRow>
                              ))
                            : applicantPage.pageItems.map((a) => {
                                const pill = stagePillMeta(a.stage);
                                return (
                                  <TableRow
                                    key={a.id}
                                    data-highlight-id={a.dbId ?? a.id}
                                    className={highlightRowClass(
                                      !!highlightId &&
                                        (String(a.dbId ?? "") === highlightId ||
                                          a.id === highlightId),
                                    )}
                                  >
                                    <TableCell className="max-w-0">
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <Avatar className="h-8 w-8 shrink-0">
                                          <AvatarFallback className="bg-secondary text-[11px]">
                                            {initials(a.name)}
                                          </AvatarFallback>
                                        </Avatar>
                                        <button
                                          type="button"
                                          onClick={() => setPreviewApplicant(a)}
                                          className="truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                                          title={`${a.name} · ${a.email} · ${a.phone}`}
                                        >
                                          {a.name}
                                        </button>
                                      </div>
                                    </TableCell>
                                    <TableCell className="max-w-0">
                                      <p className="truncate" title={a.position}>
                                        {a.position}
                                      </p>
                                    </TableCell>
                                    <TableCell
                                      className="whitespace-nowrap text-muted-foreground"
                                      title={displayAppliedAt(a.appliedAt)}
                                    >
                                      {formatDisplayDate(a.appliedAt).date}
                                    </TableCell>
                                    <TableCell>
                                      <span
                                        className={cn(
                                          "inline-flex whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-semibold",
                                          pill.className,
                                        )}
                                      >
                                        {pill.label}
                                      </span>
                                    </TableCell>
                                  <TableCell className="hidden max-w-0 lg:table-cell">
                                    {(() => {
                                      const actors = processedByApplicant.get(a.id);
                                      if (!actors) {
                                        return <span className="text-muted-foreground">—</span>;
                                      }
                                      return (
                                        <div className="space-y-0.5 text-[0.7rem] leading-tight">
                                          <p className="truncate" title={actors.interviewer ?? undefined}>
                                            <span className="text-muted-foreground">Interview: </span>
                                            {actors.interviewer ?? "—"}
                                          </p>
                                          <p className="truncate" title={actors.assessor ?? undefined}>
                                            <span className="text-muted-foreground">Practical: </span>
                                            {actors.assessor ?? "—"}
                                          </p>
                                          <p className="truncate" title={actors.evaluator ?? undefined}>
                                            <span className="text-muted-foreground">Final: </span>
                                            {actors.evaluator ?? "—"}
                                          </p>
                                        </div>
                                      );
                                    })()}
                                  </TableCell>
                                    <TableCell>
                                      <div className="flex justify-center">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 cursor-pointer whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                          title="Open the full applicant profile"
                                          onClick={() => setViewingApplicant(a)}
                                        >
                                          <Eye className="mr-1 h-3.5 w-3.5" /> View applicants
                                        </Button>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                        </TableBody>
                      </Table>
                    </ListBody>
                    <TablePagination
                      page={applicantPage.page}
                      pageCount={applicantPage.pageCount}
                      from={applicantPage.from}
                      to={applicantPage.to}
                      total={applicantPage.total}
                      label="applicants"
                      showRangeLabel={false}
                      onPageChange={applicantPage.setPage}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* SCREENING */}
            <TabsContent value="screening" className="mt-4 space-y-6">
              <Card className="w-full border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <CardContent className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold">
                      <ScanLine className="h-4.5 w-4.5 text-primary" />
                      Screening Results
                    </h2>
                    <Select value={positionFilter} onValueChange={setPositionFilter}>
                      <SelectTrigger className="h-8 w-44 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Positions</SelectItem>
                        {displayPositions.map((p) => (
                          <SelectItem key={p.id} value={p.title}>
                            {p.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="mt-4 flex flex-col items-center gap-6 lg:flex-row lg:items-center lg:gap-10">
                    <div className="relative flex h-[190px] w-[190px] shrink-0 items-center justify-center">
                      {loading ? (
                        <Skeleton className="h-[180px] w-[180px] rounded-full" />
                      ) : (
                        <>
                          <PieChart width={190} height={190}>
                            <Pie
                              isAnimationActive={false}
                              data={distribution}
                              dataKey="value"
                              nameKey="name"
                              cx={95}
                              cy={95}
                              innerRadius={58}
                              outerRadius={88}
                              paddingAngle={3}
                              cornerRadius={3}
                              labelLine={false}
                            >
                              {distribution.map((d) => (
                                <Cell
                                  key={d.key}
                                  fill={statusChartColor[d.key]}
                                  className="cursor-pointer transition-opacity hover:opacity-80"
                                  onClick={() => goToStatus(d.key)}
                                />
                              ))}
                            </Pie>
                            <RTooltip
                              contentStyle={tooltipStyle}
                              formatter={(value: number | string) => {
                                const n = Number(value);
                                const pct = screenedTotal
                                  ? Math.round((n / screenedTotal) * 100)
                                  : 0;
                                return [`${n} (${pct}%)`, "Resumes"] as [string, string];
                              }}
                            />
                          </PieChart>
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                            <span className="font-display text-2xl font-bold tracking-tight text-foreground">
                              {screeningMatchRate}%
                            </span>
                            <span className="text-[10px] font-medium text-muted-foreground">
                              Match Rate
                            </span>
                            <span className="mt-0.5 text-[10px] text-muted-foreground/80">
                              {screenedTotal.toLocaleString()} resumes
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="grid w-full flex-1 gap-x-10 gap-y-2 sm:grid-cols-2">
                      {distribution.map((d) => {
                        const pct = screenedTotal ? Math.round((d.value / screenedTotal) * 100) : 0;
                        return (
                          <button
                            type="button"
                            key={d.key}
                            title={`Filter by ${d.name}`}
                            onClick={() => goToStatus(d.key)}
                            className="group flex cursor-pointer items-center gap-3 rounded-md px-1 py-2 text-left transition-colors hover:bg-muted/40"
                          >
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ background: statusChartColor[d.key] }}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-3">
                                <span className="truncate text-xs font-medium text-foreground">
                                  {d.name}
                                </span>
                                <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                                  {d.value.toLocaleString()}
                                  <span className="ml-1 font-normal text-muted-foreground">
                                    / {pct}%
                                  </span>
                                </span>
                              </span>
                              <span className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-muted">
                                <span
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    background: statusChartColor[d.key],
                                  }}
                                />
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Screening queue */}
              <Card
                ref={screeningQueueRef}
                className="scroll-mt-28 border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold">
                      <ScanLine className="h-4.5 w-4.5 text-primary" />
                      Screening Queue
                    </h2>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                      <div className="relative min-w-[12rem] flex-1 sm:w-64">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search applicants…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          className="w-full pl-8"
                        />
                      </div>
                      <Select value={positionFilter} onValueChange={setPositionFilter}>
                        <SelectTrigger className="w-[calc(50%-0.25rem)] sm:w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Positions</SelectItem>
                          {displayPositions.map((p) => (
                            <SelectItem key={p.id} value={p.title}>
                              {p.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger className="w-[calc(50%-0.25rem)] sm:w-36">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Status</SelectItem>
                          {(Object.keys(statusMeta) as ApplicantStatus[]).map((k) => (
                            <SelectItem key={k} value={k}>
                              {statusMeta[k].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-3">
                    <ListBody>
                      <Table className="table-fixed text-xs min-w-[760px]">
                        <TableHeader>
                          <TableRow className="border-border/50 hover:bg-transparent">
                            <SortHead
                              sortKey="name"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[28%]"
                            >
                              Applicant
                            </SortHead>
                            <SortHead
                              sortKey="position"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[20%]"
                            >
                              Position
                            </SortHead>
                            <SortHead
                              sortKey="score"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[18%]"
                            >
                              Match Score
                            </SortHead>
                            <SortHead
                              sortKey="status"
                              sort={applicantSort.sort}
                              onSort={applicantSort.toggle}
                              className="w-[18%]"
                            >
                              Screening Status
                            </SortHead>
                            <TableHead className="w-[16%] text-center">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {applicantPage.pageItems.map((a) => (
                            <TableRow key={a.id}>
                              <TableCell className="max-w-0">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <Avatar className="h-8 w-8 shrink-0">
                                    <AvatarFallback className="bg-secondary text-[11px]">
                                      {initials(a.name)}
                                    </AvatarFallback>
                                  </Avatar>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewApplicant(a)}
                                    className="truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                                    title={a.name}
                                  >
                                    {a.name}
                                  </button>
                                </div>
                              </TableCell>
                              <TableCell className="max-w-0">
                                <p className="truncate" title={a.position}>
                                  {a.position}
                                </p>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold tabular-nums">
                                    {a.score}%
                                  </span>
                                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                                    <div
                                      className={cn(
                                        "h-full rounded-full",
                                        a.score >= passing ? "bg-success" : "bg-caution",
                                      )}
                                      style={{ width: `${Math.min(100, a.score)}%` }}
                                    />
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>
                                <span
                                  className={cn(
                                    "inline-flex whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold",
                                    statusMeta[a.status].className,
                                  )}
                                >
                                  {statusMeta[a.status].label}
                                </span>
                              </TableCell>
                              <TableCell>
                                <div className="flex justify-center">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 cursor-pointer whitespace-nowrap rounded-full border-border/80 bg-card px-3 text-[11px]"
                                    onClick={() => openReview(a, true)}
                                  >
                                    <Eye className="mr-1 h-3.5 w-3.5" /> Resume result
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </ListBody>
                    <TablePagination
                      page={applicantPage.page}
                      pageCount={applicantPage.pageCount}
                      from={applicantPage.from}
                      to={applicantPage.to}
                      total={applicantPage.total}
                      label="applicants"
                      showRangeLabel={false}
                      onPageChange={applicantPage.setPage}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* SCHEDULING */}
            <TabsContent value="scheduling" className="mt-4 space-y-6">
              <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
                <InterviewCalendarView
                  scheduleView={scheduleView}
                  setScheduleView={setScheduleView}
                  interviewWeekAnchor={interviewWeekAnchor}
                  setInterviewWeekAnchor={setInterviewWeekAnchor}
                  todayIso={TODAY_ISO}
                  scheduleMonthCells={scheduleMonthCells}
                  interviewWeek={interviewWeek}
                  interviewWeekGrid={interviewWeekGrid}
                  interviews={interviews}
                  rows={rows}
                  interviewOutcomes={interviewOutcomes}
                  weekScrollRef={weekScrollRef}
                  focusedInterviewId={focusedInterviewId}
                  onClearFocus={() => setFocusedInterviewId(null)}
                  onOpenScheduleDialog={() => {
                    setBookingReadOnly(null);
                    setBookingFocus(true);
                  }}
                  onClickInterviewBlock={(iv) => openBookingFromCalendar(iv)}
                />

                <div className="flex flex-col gap-4">
                  <Card className="border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                          <BarChart3 className="h-4 w-4 text-primary" />
                          Interview Overview
                        </h3>
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          All time
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 divide-x divide-border/60">
                        {[
                          {
                            value: interviewOverviewCounts.scheduled,
                            label: "Scheduled",
                            className: "text-primary",
                          },
                          {
                            value: interviewOverviewCounts.completed,
                            label: "Completed",
                            className: "text-gold",
                          },
                          {
                            value: interviewOverviewCounts.pending,
                            label: "Pending",
                            className: "text-primary",
                          },
                        ].map((s) => (
                          <div key={s.label} className="px-1.5 text-center">
                            <p
                              className={cn(
                                "font-display text-xl font-bold leading-none tabular-nums",
                                s.className,
                              )}
                            >
                              {s.value}
                            </p>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">{s.label}</p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="flex flex-1 flex-col border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                    <CardContent className="flex flex-1 flex-col p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                          <CalendarClock className="h-4 w-4 text-primary" />
                          Upcoming Interviews
                        </h3>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                          {upcomingInterviews.length}
                        </span>
                      </div>

                      {upcomingInterviews.length === 0 ? (
                        <p className="mt-3 text-xs text-muted-foreground">
                          No upcoming interviews booked.
                        </p>
                      ) : (
                        <ul className="mt-3 space-y-1">
                          {upcomingInterviews.slice(0, 4).map((iv) => {
                            const d = new Date(`${iv.date}T00:00:00`);
                            const valid = !Number.isNaN(d.getTime());
                            const applicant = rows.find((r) => r.name === iv.applicant);
                            const virtual = iv.mode === "Virtual";
                            return (
                              <li key={iv.id}>
                                <button
                                  type="button"
                                  disabled={!applicant}
                                  onClick={() => applicant && setPreviewApplicant(applicant)}
                                  className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-border/60 hover:bg-muted/30 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <span className="flex w-9 shrink-0 flex-col items-center rounded-md bg-primary/10 py-1">
                                    <span className="text-[10px] font-bold uppercase leading-none tracking-wide text-primary">
                                      {valid
                                        ? d.toLocaleDateString("en-US", { month: "short" })
                                        : iv.date}
                                    </span>
                                    <span className="mt-0.5 font-display text-sm font-bold leading-none tabular-nums text-primary">
                                      {valid ? String(d.getDate()).padStart(2, "0") : "—"}
                                    </span>
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
                                      {iv.applicant}
                                    </span>
                                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                                      {iv.time}
                                      {iv.endTime ? ` – ${iv.endTime}` : ""} ·{" "}
                                      {virtual ? "Online" : "On-site"}
                                    </span>
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>

              {/* BOOK AN INTERVIEW — modal opened by Schedule Interview, Reschedule,
              Accept & Schedule and Re-book. Confirm closes it on success. */}
              <Dialog
                open={bookingFocus}
                onOpenChange={(open) => {
                  setBookingFocus(open);
                  if (!open) setBookingReadOnly(null);
                }}
              >
                <DialogContent className="max-h-[92vh] sm:max-w-3xl [&>div]:overflow-x-hidden">
                  <DialogHeader className="gap-3">
                    <div className="flex items-start gap-3 pr-8">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-strong text-primary-foreground shadow-sm">
                        <CalendarClock className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <DialogTitle className="font-display text-xl font-bold leading-tight sm:text-2xl">
                          {rescheduling && !bookingReadOnly
                            ? "Reschedule interview"
                            : "Book an Interview"}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm leading-relaxed">
                          {bookingReadOnly
                            ? "Locked — view only."
                            : rescheduling
                              ? "Pick a new date and time."
                              : "Fill in who, when, and how."}
                        </DialogDescription>
                      </div>
                    </div>
                  </DialogHeader>

                  {/* Summary — one line, updates as fields are picked */}
                  <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {selectedBookingApplicant?.name || schedule.applicant || "No applicant"}
                    </span>
                    {selectedBookingApplicant ? ` · ${selectedBookingApplicant.position}` : ""}
                    {bookingDateValid
                      ? ` · ${bookingDateObj.toLocaleDateString("en-US", {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })}`
                      : " · No date"}
                    {schedule.time
                      ? ` · ${schedule.time}${schedule.endTime ? `–${schedule.endTime}` : ""}`
                      : " · No time"}
                    {" · "}
                    {schedule.mode === "Virtual"
                      ? "Virtual (Zoom)"
                      : (bookingFacility?.name ?? "On-site")}
                    {schedule.interviewer ? ` · with ${schedule.interviewer}` : ""}
                  </p>

                  {bookingReadOnly && (
                    <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span>
                        Viewing <b>{bookingReadOnly.applicant}</b> ({bookingReadOnly.date} ·{" "}
                        {bookingReadOnly.time}). This interview is{" "}
                        <span className="font-semibold lowercase">{bookingReadOnly.status}</span>{" "}
                        and locked for editing.
                      </span>
                    </div>
                  )}

                  {rescheduling && !bookingReadOnly && (
                    <div className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed text-warning-foreground">
                      <Repeat2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Rescheduling <b>{rescheduling.applicant}</b> from {rescheduling.date} ·{" "}
                        {rescheduling.time} — confirm to update their existing interview.
                      </span>
                    </div>
                  )}

                  <fieldset disabled={!!bookingReadOnly} className="w-full min-w-0 space-y-5">
                    <legend className="sr-only">Interview booking details</legend>

                    {/* Step 1 — Applicant */}
                    <section aria-label="Step 1: Applicant" className="min-w-0 space-y-3">
                      <h3 className="font-display text-sm font-bold">1. Who is coming?</h3>
                      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Department</Label>
                          <Select
                            value={scheduleDept}
                            onValueChange={(v) => {
                              setScheduleDept(v);
                              setSchedulePosition("all");
                              setSchedule((p) => ({
                                ...p,
                                applicant: "",
                                applicantId: "",
                                applicantDbId: null,
                              }));
                              setRescheduling(null);
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="All departments" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">All departments</SelectItem>
                              {displayDepartments.map((d) => (
                                <SelectItem key={d.code} value={d.name}>
                                  <span className="flex items-center gap-2">
                                    {d.name}
                                    {deptHasPosting(d.name) && (
                                      <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success">
                                        Posting
                                      </span>
                                    )}
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Position</Label>
                          <Select
                            value={schedulePosition}
                            onValueChange={(v) => {
                              setSchedulePosition(v);
                              setSchedule((p) => ({
                                ...p,
                                applicant: "",
                                applicantId: "",
                                applicantDbId: null,
                              }));
                              setRescheduling(null);
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="All positions" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">All positions</SelectItem>
                              {displayPositions
                                .filter(
                                  (p) => scheduleDept === "all" || p.department === scheduleDept,
                                )
                                .map((p) => (
                                  <SelectItem key={p.id} value={p.title}>
                                    <span className="flex items-center gap-2">
                                      {p.title}
                                      {activeJobTitles.has(p.title) && (
                                        <span className="rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success">
                                          Posting
                                        </span>
                                      )}
                                    </span>
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Select Applicant</Label>
                        <Select
                          value={
                            schedule.applicantId ||
                            (schedule.applicantDbId != null
                              ? (scheduleApplicants.find((a) => a.dbId === schedule.applicantDbId)
                                  ?.id ?? "")
                              : (scheduleApplicants.find((a) => a.name === schedule.applicant)
                                  ?.id ?? ""))
                          }
                          onValueChange={(v) => {
                            // Preserve the round when changing applicant selection.
                            const picked = rows.find((a) => a.id === v);
                            setSchedule((prev) => ({
                              ...prev,
                              applicant: picked?.name ?? "",
                              applicantId: picked?.id ?? "",
                              applicantDbId: picked?.dbId ?? null,
                            }));
                            if (picked?.name !== rescheduling?.applicant) setRescheduling(null);
                          }}
                        >
                          <SelectTrigger ref={bookSelectRef} className="h-10">
                            <SelectValue placeholder="Select applicant" />
                          </SelectTrigger>
                          <SelectContent>
                            {scheduleApplicants.length === 0 && (
                              <div className="px-2 py-3 text-xs text-muted-foreground">
                                No accepted applicants available in this department.
                              </div>
                            )}
                            {scheduleApplicants.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                {a.name} — {a.position}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </section>

                    {/* Step 2 — Date & time */}
                    <section aria-label="Step 2: Date and time" className="min-w-0 space-y-3">
                      <h3 className="font-display text-sm font-bold">2. When?</h3>

                      <div className="space-y-2">
                          <Label className="text-xs font-semibold">Interview date</Label>
                        <div className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1">
                          {Array.from({ length: 14 }, (_, i) => {
                            const d = new Date();
                            d.setDate(d.getDate() + i);
                            const iso = isoOf(d);
                            const selected = schedule.date === iso;
                            return (
                              <button
                                key={iso}
                                type="button"
                                aria-pressed={selected}
                                aria-label={d.toLocaleDateString("en-US", {
                                  weekday: "long",
                                  month: "long",
                                  day: "numeric",
                                })}
                                onClick={() => {
                                  setSchedule((p) => ({ ...p, date: iso }));
                                  setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                                }}
                                className={cn(
                                  "flex shrink-0 cursor-pointer items-baseline gap-1 rounded-full border px-2.5 py-1.5 text-xs transition-all disabled:cursor-not-allowed disabled:opacity-50",
                                  selected
                                    ? "border-primary bg-primary-strong font-semibold text-primary-foreground shadow-sm"
                                    : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/5",
                                  i === 0 && !selected && "border-primary/30",
                                )}
                              >
                                <span
                                  className={cn(
                                    "font-medium",
                                    !selected && (i === 0 ? "text-primary" : "text-muted-foreground"),
                                  )}
                                >
                                  {i === 0
                                    ? "Today"
                                    : d.toLocaleDateString("en-US", { weekday: "short" })}
                                </span>
                                <span className="font-bold tabular-nums">{d.getDate()}</span>
                              </button>
                            );
                          })}
                        </div>
                        <details className="group">
                          <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold text-primary hover:underline [&::-webkit-details-marker]:hidden">
                            <CalendarDays className="h-3.5 w-3.5" />
                            Pick another date
                            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                          </summary>
                          <Input
                            type="date"
                            aria-label="Interview date"
                            className="mt-2 w-full sm:w-56"
                            value={schedule.date}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) return;
                              setSchedule((p) => ({ ...p, date: val }));
                              const d = new Date(val);
                              if (!isNaN(d.getTime())) {
                                setViewMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                              }
                            }}
                          />
                        </details>
                      </div>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label className="text-xs font-semibold">Time slot</Label>
                          <span className="text-[11px] text-muted-foreground">
                            7 AM – 6 PM · use custom time for other hours
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                          {bookingSlots.map((label) => {
                            const taken = bookingsInSlot(schedule.date, label);
                            const open = Math.max(0, capacityPerSlot - taken);
                            const full = taken >= capacityPerSlot;
                            const selected = schedule.time === label;
                            return (
                              <button
                                key={label}
                                type="button"
                                disabled={full}
                                aria-pressed={selected}
                                aria-label={`${label}, ${full ? "full" : `${open} open`}`}
                                onClick={() => {
                                  const startMins = parseInterviewTimeToMinutes(label);
                                  if (startMins == null) return;
                                  applyCustomRange("start", minutesToInputTime(startMins));
                                }}
                                className={cn(
                                  "flex min-w-0 cursor-pointer items-center justify-between gap-1 overflow-hidden rounded-lg border px-2 py-1.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50",
                                  selected
                                    ? "border-primary bg-primary-strong text-primary-foreground shadow-sm"
                                    : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/5",
                                )}
                              >
                                <span className="text-xs font-semibold tabular-nums">
                                  {label}
                                </span>
                                {full && (
                                  <span
                                    className={cn(
                                      "text-[10px] font-semibold leading-none",
                                      selected ? "text-primary-foreground/80" : "text-destructive",
                                    )}
                                  >
                                    Full
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-semibold">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                            Custom
                          </span>
                          <Input
                            type="time"
                            aria-label="Custom start time"
                            className="h-8 w-32"
                            value={customTime}
                            onChange={(e) => applyCustomRange("start", e.target.value)}
                          />
                          <span className="text-xs text-muted-foreground">to</span>
                          <Input
                            type="time"
                            aria-label="Custom end time"
                            className="h-8 w-32"
                            value={customEnd}
                            onChange={(e) => applyCustomRange("end", e.target.value)}
                          />
                        </div>
                          {((customEnd && !schedule.endTime) ||
                            (customTime && schedule.endTime) ||
                            !customTime) && (
                            <p className="mt-1.5 text-[11px] text-destructive">
                              {customEnd && !schedule.endTime
                                ? customTime
                                  ? "End time can't equal the start time."
                                  : "Enter a start time first."
                                : !customTime
                                  ? "Pick a start time first."
                                  : ""}
                            </p>
                          )}
                      </div>
                    </section>

                    {/* Step 3 — Mode, interviewer & room */}
                    <section aria-label="Step 3: Mode and people" className="min-w-0 space-y-3">
                      <h3 className="font-display text-sm font-bold">3. How & with whom?</h3>

                      <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0" role="group" aria-label="Interview mode">
                        {[
                          {
                            value: "On-site",
                            title: "On-site",
                            sub: "Interview room",
                            Icon: Building2,
                          },
                          {
                            value: "Virtual",
                            title: "Virtual",
                            sub: "Zoom meeting",
                            Icon: Video,
                          },
                        ].map(({ value, title, sub, Icon }) => {
                          const selected = schedule.mode === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setSchedule((prev) => ({
                                  ...prev,
                                  mode: value,
                                  facilityId: value === "Virtual" ? "" : prev.facilityId,
                                }))
                              }
                              className={cn(
                                "relative flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50",
                                selected
                                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                                  : "border-border bg-card hover:border-primary/40 hover:bg-primary/5",
                              )}
                            >
                              <span
                                className={cn(
                                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                                  selected
                                    ? "bg-primary-strong text-primary-foreground"
                                    : "bg-muted text-muted-foreground",
                                )}
                              >
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold leading-tight">
                                  {title}
                                </span>
                                <span className="block truncate text-[11px] text-muted-foreground">
                                  {sub}
                                </span>
                              </span>
                              {selected && (
                                <CheckCircle2 className="absolute right-2 top-2 h-4 w-4 text-primary" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Interviewer</Label>
                          <Select
                            value={schedule.interviewer}
                            onValueChange={(v) =>
                              setSchedule((prev) => ({ ...prev, interviewer: v }))
                            }
                          >
                            <SelectTrigger className="h-10">
                              <SelectValue placeholder="Select interviewer" />
                            </SelectTrigger>
                            <SelectContent>
                              {scheduleInterviewers.map((s) => (
                                <SelectItem key={s.id} value={s.name}>
                                  {s.name} — {s.role}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">
                            {schedule.mode === "On-site" ? "Interview room" : "Facility"}
                          </Label>
                          {schedule.mode === "On-site" ? (
                            <>
                              <Select
                                value={schedule.facilityId}
                                onValueChange={(v) =>
                                  setSchedule((prev) => ({ ...prev, facilityId: v }))
                                }
                              >
                                <SelectTrigger className="h-10">
                                  <SelectValue placeholder="Select facility" />
                                </SelectTrigger>
                                <SelectContent>
                                  {facilities
                                    .filter((f) => f.type === schedule.mode)
                                    .map((f) => {
                                      const booked = facilityBookedInSlot(
                                        f.id,
                                        schedule.date,
                                        schedule.time,
                                      );
                                      return (
                                        <SelectItem key={f.id} value={f.id} disabled={booked}>
                                          <span className="flex items-center gap-2">
                                            {f.name}
                                            <span className="text-[11px] text-muted-foreground">
                                              {booked ? "Booked at this slot" : f.location}
                                            </span>
                                          </span>
                                        </SelectItem>
                                      );
                                    })}
                                </SelectContent>
                              </Select>
                              {(() => {
                                const picked = facilities.find(
                                  (f) => f.id === schedule.facilityId,
                                );
                                return picked ? (
                                  <p className="flex items-start gap-1 text-[11px] leading-relaxed text-muted-foreground">
                                    <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                                    <span>
                                      {picked.location}
                                      {picked.description ? ` · ${picked.description}` : ""}
                                    </span>
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-muted-foreground">
                                    Pick a room that is free at the selected slot.
                                  </p>
                                );
                              })()}
                            </>
                          ) : (
                            <div className="flex h-10 items-center gap-2 rounded-md border border-primary/25 bg-primary/[0.045] px-3 text-xs text-foreground">
                              <Video className="h-3.5 w-3.5 shrink-0 text-primary" />
                              <span className="truncate">
                                Zoom — join links &amp; password emailed
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </section>
                  </fieldset>

                  <DialogFooter className="flex-col gap-3 border-t border-border/60 pt-4 sm:flex-col">
                    {!bookingReadOnly &&
                      (bookingMissingFields.length > 0 ? (
                        <div className="flex w-full flex-wrap items-center justify-center gap-1.5">
                          <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                            {bookingTotalFields - bookingMissingFields.length} of{" "}
                            {bookingTotalFields} picked — still need:
                          </span>
                          {bookingMissingFields.map((field) => (
                            <span
                              key={field}
                              className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning-foreground"
                            >
                              {field}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="flex w-full items-center justify-center gap-1.5 text-center text-xs font-medium text-success">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          All set.
                        </p>
                      ))}
                    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <Button
                        variant="outline"
                        className="h-10 px-5"
                        onClick={() => {
                          setBookingFocus(false);
                          setBookingReadOnly(null);
                        }}
                      >
                        {bookingReadOnly ? "Close" : "Cancel"}
                      </Button>
                      {!bookingReadOnly && (
                        <Button
                          className="h-10 px-5 font-semibold"
                          disabled={bookingMissingFields.length > 0}
                          onClick={confirmSchedule}
                          title={
                            bookingMissingFields.length > 0
                              ? `Please fill in: ${bookingMissingFields.join(", ")}`
                              : undefined
                          }
                        >
                          <Mail className="mr-2 h-4 w-4" />{" "}
                          {schedule.mode === "On-site"
                            ? "Request facility & schedule"
                            : "Schedule interview"}
                        </Button>
                      )}
                    </div>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              {/* Pipeline Overview list — schedule + pipeline actions live here */}
              <Card ref={pipelineListRef} className="scroll-mt-4 border-border/70">
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold">
                      <CalendarClock className="h-4.5 w-4.5 text-primary" />
                      Interview schedule
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search applicant—"
                          value={pipelineSearch}
                          onChange={(e) => setPipelineSearch(e.target.value)}
                          className="w-52 pl-8"
                        />
                      </div>
                      <Select value={pipelinePosition} onValueChange={setPipelinePosition}>
                        <SelectTrigger className="w-48">
                          <SelectValue placeholder="All positions" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All positions</SelectItem>
                          {displayPositions.map((p) => (
                            <SelectItem key={p.id} value={p.title}>
                              {p.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={interviewScheduleFilter} onValueChange={setInterviewScheduleFilter}>
                        <SelectTrigger className="w-40">
                          <SelectValue placeholder="Schedule status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All bookings</SelectItem>
                          <SelectItem value="booked">Booked</SelectItem>
                          <SelectItem value="unscheduled">Unscheduled</SelectItem>
                          <SelectItem value="completed">Completed</SelectItem>
                          <SelectItem value="cancelled">Cancelled</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={interviewRoundFilter} onValueChange={setInterviewRoundFilter}>
                        <SelectTrigger className="w-36">
                          <SelectValue placeholder="All rounds" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All rounds</SelectItem>
                          <SelectItem value="Initial">Initial Round</SelectItem>
                          <SelectItem value="Final">Final Round</SelectItem>
                        </SelectContent>
                      </Select>
                      <Select value={pipelineResult} onValueChange={setPipelineResult}>
                        <SelectTrigger className="w-36">
                          <SelectValue placeholder="Any result" />
                        </SelectTrigger>
                        <SelectContent>
                          {showArchivedAndBlocked ? (
                            <>
                              <SelectItem value="all">Any result</SelectItem>
                              <SelectItem value="blocked">Block</SelectItem>
                              <SelectItem value="archived">Archived</SelectItem>
                            </>
                          ) : (
                            <>
                              <SelectItem value="all">Any result</SelectItem>
                              <SelectItem value="passed">Passed</SelectItem>
                              <SelectItem value="failed">Failed</SelectItem>
                              <SelectItem value="pending">Pending</SelectItem>
                            </>
                          )}
                        </SelectContent>
                      </Select>
                      {pipelineScheduledDate && (
                        <Badge
                          variant="outline"
                          className="h-9 gap-1 rounded-md border-primary/30 bg-primary/10 px-2.5 text-xs text-primary"
                        >
                          Scheduled {pipelineScheduledDate}
                          <button
                            type="button"
                            className="ml-1 cursor-pointer hover:opacity-70"
                            onClick={() => setPipelineScheduledDate(null)}
                            aria-label="Clear the scheduled-day filter"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      )}
                      {(pipelineSearch ||
                        pipelinePosition !== "all" ||
                        interviewScheduleFilter !== "all" ||
                        interviewRoundFilter !== "all" ||
                        pipelineResult !== "all" ||
                        pipelineScheduledDate) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-9 px-2 text-xs"
                          onClick={() => {
                            setPipelineSearch("");
                            setPipelinePosition("all");
                            setPipelineStage("all");
                            setInterviewScheduleFilter("all");
                            setInterviewRoundFilter("all");
                            setPipelineResult("all");
                            setPipelineScheduledDate(null);
                          }}
                        >
                          <X className="mr-1 h-3.5 w-3.5" /> Clear
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 [&_td]:align-top">
                    <ListBody>
                      <Table className="table-fixed text-xs min-w-[920px]">
                        <TableHeader>
                          <TableRow className="border-border/50 hover:bg-transparent">
                            <SortHead
                              sortKey="applicant"
                              sort={pipelineSort.sort}
                              onSort={pipelineSort.toggle}
                              className="w-[24%]"
                            >
                              Applicant
                            </SortHead>
                            <SortHead
                              sortKey="interview"
                              sort={pipelineSort.sort}
                              onSort={pipelineSort.toggle}
                              className="w-[26%]"
                            >
                              Schedule
                            </SortHead>
                            <SortHead
                              sortKey="assessment"
                              sort={pipelineSort.sort}
                              onSort={pipelineSort.toggle}
                              className="w-[18%]"
                            >
                              Result
                            </SortHead>
                            <TableHead className="w-[32%] text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loading && <TableRowsSkeleton cols={4} rows={5} />}
                          {!loading &&
                            pipelinePage.pageItems.map(
                              ({
                                a,
                                interview,
                                liveInterview,
                                assessment,
                                test,
                                practical,
                                final,
                                requiresPrac,
                                requiresTest,
                                needsSchedule,
                                readyForTest,
                                readyForPractical,
                                readyForFinal,
                              }) => {
                                const isHired = a.stage === "Hired";
                                const isRejected = a.stage === "Rejected";
                                const canProgress = !isHired && !isRejected;
                                // 1 · Accept & schedule — any Screened applicant with no
                                // booked interview and no assessment yet can be
                                // accepted straight from the pipeline.
                                const showAccept =
                                  a.stage === "Screened" &&
                                  !liveInterview &&
                                  !interview &&
                                  !assessment &&
                                  canProgress;
                                const showSchedule = needsSchedule && canProgress;
                                // 3 · Re-book — Cancelled interviews stay re-bookable,
                                // and Rejected applicants can be re-booked (with or
                                // without a prior interview) as long as the interview
                                // was never completed (no assessment record).
                                const showRebookCancelled =
                                  !!interview &&
                                  !assessment &&
                                  !isHired &&
                                  interview.status === "Cancelled";
                                const showRebookRejected = isRejected && !isHired && !assessment;
                                const showRebook = showRebookCancelled || showRebookRejected;
                                // Facility verification gate — mirrors the Interview
                                // Scheduling rule that a booking is only confirmed once
                                // its facility request is approved: while approval is
                                // still pending, the interview cannot be started.
                                // Virtual interviews reserve no facility, so the gate
                                // never applies to them.
                                const bookingForFacility = liveInterview ?? interview;
                                const facilityPending =
                                  !!bookingForFacility?.facilityName &&
                                  bookingForFacility.mode === "On-site" &&
                                  (facilityStatuses[bookingForFacility.id] ??
                                    bookingForFacility.facilityStatus) ===
                                    "Waiting for Facility Approval";
                                // 2 · Reschedule — only a still-open booking can
                                // move to a new slot. A completed interview is
                                // final; the assessment test comes next.
                                const showReschedule =
                                  !!liveInterview &&
                                  !assessment &&
                                  canProgress &&
                                  liveInterview.status !== "Cancelled" &&
                                  !isInterviewLocked(liveInterview);
                                /** Interview Schedule action: only pre-interview
                                 *  applicants (or a re-bookable cancelled one). */
                                const canSchedule =
                                  canProgress &&
                                  !assessment &&
                                  (showAccept || showSchedule || showRebook);
                                /** Start Interview — only for a confirmed booking whose day
                                 *  has arrived (or passed) and whose facility is approved. */
                                const canStartInterview =
                                  !!interview &&
                                  !assessment &&
                                  canProgress &&
                                  !facilityPending &&
                                  interview.status !== "Cancelled" &&
                                  interview.status !== "No Show" &&
                                  interview.date <= TODAY_ISO;
                                return (
                                  <TableRow
                                    key={a.id}
                                    data-highlight-id={a.dbId ?? a.id}
                                    className={`hover:bg-muted/30 ${highlightRowClass(
                                      !!highlightId &&
                                        (String(a.dbId ?? "") === highlightId ||
                                          a.id === highlightId),
                                    )}`}
                                  >
                                    <TableCell className="max-w-0">
                                      <div className="flex min-w-0 items-start gap-2">
                                        <Avatar className="h-7 w-7 shrink-0">
                                          <AvatarFallback className="bg-secondary text-[11px]">
                                            {initials(a.name)}
                                          </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <button
                                              type="button"
                                              onClick={() => setPreviewApplicant(a)}
                                              className="truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                                              title={a.name}
                                            >
                                              {a.name}
                                            </button>
                                            {a.isActiveBlocked && (
                                              <Badge
                                                variant="destructive"
                                                className="h-4 px-1 text-[10px] uppercase font-bold tracking-wider"
                                              >
                                                Blocked
                                              </Badge>
                                            )}
                                            {a.isArchived && (
                                              <Badge
                                                variant="secondary"
                                                className="h-4 px-1 text-[10px] uppercase font-medium"
                                              >
                                                Archived
                                              </Badge>
                                            )}
                                          </div>
                                          <p
                                            className="truncate text-muted-foreground"
                                            title={`${a.id} · ${a.position}`}
                                          >
                                            {a.id} · {a.position}
                                          </p>
                                        </div>
                                      </div>
                                    </TableCell>
                                    <TableCell className="max-w-0">
                                      {interview ? (
                                        <>
                                          <p
                                            className="truncate font-medium"
                                            title={`${interview.date} · ${interview.time} · ${interview.mode} · ${interview.interviewer}${interview.facilityName ? ` · ${interview.facilityName}` : ""}`}
                                          >
                                            {interview.date} · {interview.time}
                                          </p>
                                          <p className="truncate text-muted-foreground">
                                            {interview.mode} · {interview.interviewer}
                                          </p>
                                          {interview.facilityName ? (
                                            <p className="truncate text-muted-foreground">
                                              {interview.facilityName}
                                            </p>
                                          ) : null}
                                          {facilityPending &&
                                          !assessment &&
                                          interview.status !== "Cancelled" ? (
                                            <p
                                              className="truncate text-[11px] font-medium text-caution"
                                              title="The facility request for this booking is still awaiting approval — the schedule is confirmed once approved"
                                            >
                                              Awaiting facility approval
                                            </p>
                                          ) : null}
                                        </>
                                      ) : (
                                        <p className="truncate text-muted-foreground">
                                          {needsSchedule && canProgress
                                            ? "Accepted — no date yet"
                                            : a.stage === "Rejected"
                                              ? "Rejected"
                                              : a.stage === "Hired"
                                                ? "Hired"
                                                : "Need to schedule"}
                                        </p>
                                      )}
                                    </TableCell>
                                    <TableCell className="max-w-0">
                                      {(() => {
                                        const verdict = interview
                                          ? interviewOutcomes.get(interview.id)
                                          : undefined;
                                        const label = verdict
                                          ? verdict === "Completed"
                                            ? "Interviewed"
                                            : verdict
                                          : !interview
                                            ? "No interview"
                                            : interview.status === "Cancelled"
                                              ? "Cancelled"
                                              : interview.status === "No Show"
                                                ? "No Show"
                                                : interview.status === "Completed"
                                                  ? "Completed"
                                                  : interview.date === TODAY_ISO
                                                    ? "Scheduled today"
                                                    : "Scheduled";
                                        return (
                                          <>
                                            <span
                                              className={cn(
                                                "inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                                                verdict === "Passed"
                                                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                                  : verdict === "Failed" ||
                                                      interview?.status === "Cancelled" ||
                                                      interview?.status === "No Show"
                                                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                                                    : verdict === "Completed"
                                                      ? "border-border bg-muted/60 text-muted-foreground"
                                                      : "border-primary/40 bg-primary/10 text-primary",
                                              )}
                                            >
                                              {label}
                                            </span>
                                            {assessment ? (
                                              <p className="mt-1 truncate text-muted-foreground">
                                                {assessment.total}% · {assessment.date}
                                              </p>
                                            ) : (
                                              <p className="mt-1 truncate text-muted-foreground">
                                                {interview?.status === "Scheduled"
                                                  ? "Awaiting evaluation"
                                                  : (interview?.status ?? "Not booked yet")}
                                              </p>
                                            )}
                                          </>
                                        );
                                      })()}
                                    </TableCell>
                                    <TableCell>
                                      <div className="flex justify-end">
                                        <div className="grid w-full grid-cols-5 gap-1">
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 w-full cursor-pointer justify-center gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-1 text-[10px]"
                                            disabled={!assessment}
                                            title={
                                              assessment
                                                ? "View interview result"
                                                : "No interview result recorded yet"
                                            }
                                            aria-label="View interview result"
                                            onClick={() =>
                                              assessment && setViewingInterview(assessment)
                                            }
                                          >
                                            <Eye className="h-3 w-3 shrink-0" /> Result
                                          </Button>
                                          <Button
                                            size="sm"
                                            className="h-7 w-full cursor-pointer justify-center gap-1 whitespace-nowrap rounded-full px-1 text-[10px]"
                                            disabled={!canStartInterview}
                                            title={
                                              canStartInterview
                                                ? interview?.mode === "Virtual"
                                                  ? "Start the Zoom interview"
                                                  : "Start the interview"
                                                : "Available on the interview day"
                                            }
                                            aria-label="Start interview"
                                            onClick={() => {
                                              if (!canStartInterview) return;
                                              if (interview?.mode === "Virtual") openZoomRoom(a);
                                              else startInterviewFor(a);
                                            }}
                                          >
                                            {interview?.mode === "Virtual" ? (
                                              <Video className="h-3 w-3 shrink-0" />
                                            ) : (
                                              <Play className="h-3 w-3 shrink-0" />
                                            )}
                                            {interview?.mode === "Virtual" ? "Start Zoom" : "Start"}
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 w-full cursor-pointer justify-center gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-1 text-[10px]"
                                            disabled={!interview}
                                            title={
                                              interview
                                                ? "View the scheduled interview in the calendar"
                                                : "No interview scheduled yet"
                                            }
                                            aria-label="View interview scheduled in the calendar"
                                            onClick={() => viewScheduledInCalendar(a)}
                                          >
                                            <CalendarDays className="h-3 w-3 shrink-0" /> Calendar
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 w-full cursor-pointer justify-center gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-1 text-[10px]"
                                            disabled={
                                              !(showReschedule && liveInterview) &&
                                              !showRebookCancelled
                                            }
                                            title={
                                              showReschedule && liveInterview
                                                ? "Reschedule interview"
                                                : showRebookCancelled && interview
                                                  ? "Re-book the cancelled interview"
                                                  : "No open interview to reschedule"
                                            }
                                            aria-label="Reschedule interview"
                                            onClick={() => {
                                              if (showReschedule && liveInterview)
                                                rescheduleInterview(liveInterview);
                                              else if (showRebookCancelled && interview)
                                                rebookInterview(interview);
                                            }}
                                          >
                                            <Repeat2 className="h-3 w-3 shrink-0" /> Reschedule
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 w-full cursor-pointer justify-center gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-1 text-[10px]"
                                            disabled={!canSchedule}
                                            title={
                                              canSchedule
                                                ? a.stage === "Rejected" ||
                                                  interview?.status === "Cancelled"
                                                  ? "Re-book interview"
                                                  : "Schedule interview"
                                                : "Scheduling is not available for this applicant yet"
                                            }
                                            aria-label="Schedule interview"
                                            onClick={() => {
                                              if (showRebook && interview)
                                                rebookInterview(interview);
                                              else if (showRebook) rebookRejectedApplicant(a);
                                              else if (liveInterview && !isInterviewLocked(liveInterview))
                                                rescheduleInterview(liveInterview);
                                              else acceptAndSchedule(a);
                                            }}
                                          >
                                            <CalendarPlus className="h-3 w-3 shrink-0" /> Schedule
                                          </Button>
                                        </div>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              },
                            )}
                          {!loading && pipelinePage.pageItems.length === 0 && (
                            <TableRow>
                              <TableCell colSpan={4} className="py-10 text-center">
                                <div className="mx-auto max-w-xs space-y-1.5">
                                  <ClipboardCheck className="mx-auto h-6 w-6 text-muted-foreground" />
                                  <p className="text-sm font-semibold">No applicants found</p>
                                  <p className="text-xs text-muted-foreground">
                                    Try a different search or clear the filters above.
                                  </p>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </ListBody>
                    <TablePagination
                      page={pipelinePage.page}
                      pageCount={pipelinePage.pageCount}
                      from={pipelinePage.from}
                      to={pipelinePage.to}
                      total={pipelinePage.total}
                      label="applicants"
                      showRangeLabel={false}
                      onPageChange={pipelinePage.setPage}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ASSESSMENT */}
            <TabsContent value="assessment" className="mt-4 space-y-6">
              <Card className="border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold">
                      <ClipboardCheck className="h-4.5 w-4.5 text-primary" />
                      Assessment Queue
                    </h2>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                      <div className="relative min-w-[12rem] flex-1 sm:w-64">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search applicants…"
                          value={assessmentSearch}
                          onChange={(e) => setAssessmentSearch(e.target.value)}
                          className="w-full pl-8"
                        />
                      </div>
                      <Select value={assessmentDept} onValueChange={setAssessmentDept}>
                        <SelectTrigger className="w-[calc(50%-0.25rem)] sm:w-44">
                          <SelectValue placeholder="All departments" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Positions</SelectItem>
                          {displayDepartments.map((d) => (
                            <SelectItem key={d.code} value={d.name}>
                              {d.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-3">
                    <ListBody>
                      <Table className="table-fixed text-xs min-w-[880px]">
                        <TableHeader>
                          <TableRow className="border-border/50 hover:bg-transparent">
                            <SortHead
                              sortKey="name"
                              sort={assessmentQueueSort.sort}
                              onSort={assessmentQueueSort.toggle}
                              className="w-[24%]"
                            >
                              Applicant
                            </SortHead>
                            <SortHead
                              sortKey="position"
                              sort={assessmentQueueSort.sort}
                              onSort={assessmentQueueSort.toggle}
                              className="w-[17%]"
                            >
                              Position
                            </SortHead>
                            <SortHead
                              sortKey="test"
                              sort={assessmentQueueSort.sort}
                              onSort={assessmentQueueSort.toggle}
                              className="w-[14%]"
                            >
                              Assessment test
                            </SortHead>
                            <SortHead
                              sortKey="practical"
                              sort={assessmentQueueSort.sort}
                              onSort={assessmentQueueSort.toggle}
                              className="w-[14%]"
                            >
                              Practical assessment
                            </SortHead>
                            <TableHead className="w-[31%] text-right">Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {assessmentQueuePage.pageItems.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={5} className="py-10 text-center">
                                <ClipboardCheck className="mx-auto h-7 w-7 text-muted-foreground/50" />
                                <p className="mt-2 text-sm font-medium">
                                  No candidates in the assessment queue
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Candidates appear here once they pass the interview assessment.
                                </p>
                              </TableCell>
                            </TableRow>
                          ) : (
                            assessmentQueuePage.pageItems.map((r) => {
                              const test = r.test;
                              const practical = r.practical;
                              const actionClass =
                                "h-7 cursor-pointer whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]";
                              // Filled primary, matching "Start"/"Start Zoom" in the
                              // interview schedule so the next action stands out.
                              const primaryActionClass =
                                "h-7 cursor-pointer whitespace-nowrap rounded-full px-2.5 text-[11px]";
                              return (
                                <TableRow key={r.a.id}>
                                  <TableCell className="max-w-0">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <Avatar className="h-7 w-7 shrink-0">
                                        <AvatarFallback className="bg-secondary text-[10px]">
                                          {initials(r.a.name)}
                                        </AvatarFallback>
                                      </Avatar>
                                      <button
                                        type="button"
                                        onClick={() => setPreviewApplicant(r.a)}
                                        className="truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                                        title={r.a.name}
                                      >
                                        {r.a.name}
                                      </button>
                                    </div>
                                  </TableCell>
                                  <TableCell className="max-w-0">
                                    <p className="truncate" title={r.a.position}>
                                      {r.a.position}
                                    </p>
                                  </TableCell>
                                  <TableCell>
                                    {test ? (
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-semibold tabular-nums">
                                          {test.total}%
                                        </span>
                                        <span
                                          className={cn(
                                            "rounded-md px-1.5 py-0.5 text-[10px] font-semibold",
                                            test.result === "Failed"
                                              ? "bg-destructive/10 text-destructive"
                                              : "bg-success/15 text-success",
                                          )}
                                        >
                                          {test.result}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">Not taken</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {practical ? (
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-semibold tabular-nums">
                                          {practical.total}%
                                        </span>
                                        <span
                                          className={cn(
                                            "rounded-md px-1.5 py-0.5 text-[10px] font-semibold",
                                            practical.result === "Failed"
                                              ? "bg-destructive/10 text-destructive"
                                              : "bg-success/15 text-success",
                                          )}
                                        >
                                          {practical.result}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">Not taken</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                                      {test ? (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className={actionClass}
                                          onClick={() => setViewingAssessmentTest(test)}
                                        >
                                          <Eye className="h-3 w-3" /> Test result
                                        </Button>
                                      ) : r.requiresTest ? (
                                        <Button
                                          size="sm"
                                          className={primaryActionClass}
                                          disabled={!r.readyForTest || inviteBusyId === r.a.id}
                                          title={
                                            r.readyForTest
                                              ? "Email a no-login test link the applicant opens to answer the test themselves"
                                              : "Not available yet"
                                          }
                                          onClick={() => void copyApplicantTestLink(r.a)}
                                        >
                                          {inviteBusyId === r.a.id ? (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                          ) : (
                                            <Link2 className="h-3 w-3" />
                                          )}{" "}
                                          Email applicant test link
                                        </Button>
                                      ) : null}
                                      {practical ? (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className={actionClass}
                                          onClick={() => setViewingPractical(practical)}
                                        >
                                          <Eye className="h-3 w-3" /> Practical result
                                        </Button>
                                      ) : r.requiresPrac ? (
                                        <Button
                                          size="sm"
                                          className={primaryActionClass}
                                          disabled={!r.readyForPractical}
                                          title={
                                            r.readyForPractical
                                              ? "Record the practical assessment"
                                              : "Not available yet"
                                          }
                                          onClick={() => openPractical(r.a)}
                                        >
                                          <ClipboardCheck className="h-3 w-3" /> Record practical
                                        </Button>
                                      ) : null}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </ListBody>
                    <TablePagination
                      page={assessmentQueuePage.page}
                      pageCount={assessmentQueuePage.pageCount}
                      from={assessmentQueuePage.from}
                      to={assessmentQueuePage.to}
                      total={assessmentQueuePage.total}
                      label="candidates"
                      showRangeLabel={false}
                      onPageChange={assessmentQueuePage.setPage}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* FINAL STAGE: one queue for the final interview and evaluation */}
            <TabsContent value="final" className="mt-4 space-y-6">
              <Card className="border-border/60 bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="flex items-center gap-2 font-display text-base font-bold">
                      <Award className="h-4.5 w-4.5 text-primary" />
                      Final Stage Queue
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-full sm:w-56">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          placeholder="Search applicants…"
                          value={pipelineSearch}
                          onChange={(e) => setPipelineSearch(e.target.value)}
                          className="w-full pl-8"
                        />
                      </div>
                      <Select value={finalPositionFilter} onValueChange={setFinalPositionFilter}>
                        <SelectTrigger className="w-44">
                          <SelectValue placeholder="All positions" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All positions</SelectItem>
                          {displayPositions.map((p) => (
                            <SelectItem key={p.id} value={p.title}>
                              {p.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={finalStatusFilter} onValueChange={setFinalStatusFilter}>
                        <SelectTrigger className="w-44">
                          <SelectValue placeholder="All statuses" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All statuses</SelectItem>
                          <SelectItem value="final_interview">Final Interview</SelectItem>
                          <SelectItem value="awaiting_evaluation">Awaiting Evaluation</SelectItem>
                          <SelectItem value="awaiting_offer">Awaiting Offer</SelectItem>
                          <SelectItem value="hired">Hired</SelectItem>
                          <SelectItem value="not_passed">Not Passed</SelectItem>
                        </SelectContent>
                      </Select>
                      {(pipelineSearch ||
                        finalPositionFilter !== "all" ||
                        finalStatusFilter !== "all") && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-9 px-2 text-xs"
                          onClick={() => {
                            setPipelineSearch("");
                            setFinalPositionFilter("all");
                            setFinalStatusFilter("all");
                          }}
                        >
                          <X className="mr-1 h-3.5 w-3.5" /> Clear
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Final interview bookings and final evaluation results in one table. Flagged
                    positions must pass the final interview before evaluation.
                  </p>

                  <div className="mt-3">
                    <ListBody>
                      <Table className="table-fixed text-xs min-w-[1140px]">
                        <TableHeader>
                          <TableRow className="border-border/50 hover:bg-transparent">
                            <SortHead
                              sortKey="name"
                              sort={finalBoardSort.sort}
                              onSort={finalBoardSort.toggle}
                              className="w-[18%]"
                            >
                              Applicant
                            </SortHead>
                            <SortHead
                              sortKey="position"
                              sort={finalBoardSort.sort}
                              onSort={finalBoardSort.toggle}
                              className="w-[12%]"
                            >
                              Position
                            </SortHead>
                            <SortHead
                              sortKey="interview"
                              sort={finalBoardSort.sort}
                              onSort={finalBoardSort.toggle}
                              className="w-[22%]"
                            >
                              Final Interview
                            </SortHead>
                            <SortHead
                              sortKey="score"
                              sort={finalBoardSort.sort}
                              onSort={finalBoardSort.toggle}
                              className="w-[12%]"
                            >
                              Final Evaluation
                            </SortHead>
                            <SortHead
                              sortKey="status"
                              sort={finalBoardSort.sort}
                              onSort={finalBoardSort.toggle}
                              className="w-[10%]"
                            >
                              Approval
                            </SortHead>
                            <TableHead className="w-[26%] text-center">Action</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {finalBoardPage.pageItems.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={6} className="py-10 text-center">
                                <Award className="mx-auto h-8 w-8 text-muted-foreground/50" />
                                <p className="mt-2 text-sm font-medium">
                                  No candidates in the final stage
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Candidates appear here once the assessment stage is done.
                                </p>
                              </TableCell>
                            </TableRow>
                          ) : (
                            finalBoardPage.pageItems.map((r) => {
                              const interview = r.finalInterview;
                              const score =
                                r.final?.overallScoreRounded ?? r.final?.overallScore ?? null;
                              const notRecommended = r.final?.recommendation === "Not Recommended";
                              const canSendOffer =
                                !!r.final &&
                                !notRecommended &&
                                r.offer === null &&
                                !["Hired", "Rejected"].includes(r.a.stage);
                              const canRespond = r.offer?.status === "Pending" && !r.offer.expired;
                              // Start only inside the booked slot, same rule as the profile.
                              const windowState = interview
                                ? getInterviewWindow(
                                    interview.date,
                                    interview.time,
                                    interviewDurationMinutes(
                                      interview.time,
                                      interview.endTime,
                                      slotSettings.intervalMinutes,
                                    ),
                                    new Date(),
                                  )
                                : "past-day";
                              const interviewActive =
                                !!interview && interview.status !== "Cancelled";
                              return (
                                <TableRow key={r.a.id}>
                                  <TableCell className="max-w-0">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <Avatar className="h-8 w-8 shrink-0">
                                        <AvatarFallback className="bg-secondary text-[11px]">
                                          {initials(r.a.name)}
                                        </AvatarFallback>
                                      </Avatar>
                                      <button
                                        type="button"
                                        onClick={() => setPreviewApplicant(r.a)}
                                        className="truncate text-left font-medium text-foreground hover:text-primary hover:underline"
                                        title={r.a.name}
                                      >
                                        {r.a.name}
                                      </button>
                                    </div>
                                  </TableCell>
                                  <TableCell className="max-w-0">
                                    <p className="truncate" title={r.a.position}>
                                      {r.a.position}
                                    </p>
                                  </TableCell>
                                  <TableCell className="max-w-0">
                                    {r.finalAssessment ? (
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-semibold tabular-nums">
                                          {r.finalAssessment.total}%
                                        </span>
                                        <span
                                          className={cn(
                                            "rounded-md px-1.5 py-0.5 text-[10px] font-semibold",
                                            r.finalAssessment.result === "Failed"
                                              ? "bg-destructive/10 text-destructive"
                                              : "bg-success/15 text-success",
                                          )}
                                        >
                                          {r.finalAssessment.result}
                                        </span>
                                      </div>
                                    ) : interview ? (
                                      <div className="space-y-0.5">
                                        <p className="truncate font-medium text-foreground">
                                          {interview.date} · {interview.time}
                                        </p>
                                        <p className="flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                                          <span className="truncate">
                                            {interview.interviewer || "Unassigned"}
                                          </span>
                                          <span
                                            className={cn(
                                              "shrink-0 rounded px-1 py-px text-[10px] font-semibold",
                                              interview.status === "Completed"
                                                ? "bg-success/15 text-success"
                                                : interview.status === "Cancelled"
                                                  ? "bg-destructive/10 text-destructive"
                                                  : "bg-primary/10 text-primary",
                                            )}
                                          >
                                            {interview.status}
                                          </span>
                                        </p>
                                      </div>
                                    ) : r.requiresFinal ? (
                                      <span className="text-muted-foreground">Not scheduled</span>
                                    ) : (
                                      <span className="text-muted-foreground">Not required</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="max-w-0">
                                    <p className="text-xs font-semibold tabular-nums">
                                      {score != null ? `${score}%` : "—"}
                                    </p>
                                    <p
                                      className="truncate text-[11px] text-muted-foreground"
                                      title={r.final ? r.final.recommendation : "Pending"}
                                    >
                                      {r.final ? r.final.recommendation : "Pending"}
                                    </p>
                                  </TableCell>
                                  <TableCell>
                                    <span
                                      className={cn(
                                        "inline-block max-w-full truncate rounded-md px-2.5 py-1 text-[11px] font-semibold",
                                        r.offer?.status === "Accepted"
                                          ? "bg-success/15 text-success"
                                          : r.offer?.status === "Declined" || r.offer?.expired
                                            ? "bg-destructive/10 text-destructive"
                                            : notRecommended
                                              ? "bg-destructive/10 text-destructive"
                                              : r.offer?.status === "Pending"
                                                ? "bg-gold-soft text-gold"
                                                : r.a.stage === "Final Interview" || interviewActive
                                                  ? "bg-primary/10 text-primary"
                                                  : "bg-muted text-muted-foreground",
                                      )}
                                      title={
                                        r.offer
                                          ? offerStateLabel(r.offer)
                                          : notRecommended
                                            ? "Not passed — recorded as failed"
                                            : r.final
                                              ? "Awaiting offer"
                                              : r.a.stage === "Final Interview" || interviewActive
                                                ? "Final Interview round in progress"
                                                : "Awaiting evaluation"
                                      }
                                    >
                                      {r.offer
                                        ? r.offer.status === "Accepted"
                                          ? "Accepted"
                                          : r.offer.status === "Declined"
                                            ? "Declined"
                                            : r.offer.expired
                                              ? "No Response"
                                              : "Awaiting Applicant"
                                        : notRecommended
                                          ? "Not Passed"
                                          : r.final
                                            ? "Awaiting Offer"
                                            : r.a.stage === "Final Interview" || interviewActive
                                              ? "Final Interview"
                                              : "Pending"}
                                    </span>
                                  </TableCell>
                                  <TableCell>
                                    <div className="flex flex-nowrap items-center justify-end gap-1 whitespace-nowrap">
                                      {r.requiresFinal &&
                                        !r.finalAssessment &&
                                        !["Offer", "Hired", "Rejected"].includes(r.a.stage) &&
                                        (!interview || interview.status === "Cancelled") && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={!r.canBookFinal}
                                            className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                            title={
                                              !r.canBookFinal
                                                ? (r.finalBlockedHint ??
                                                  "Complete the earlier stages first")
                                                : interview
                                                  ? "Re-book the cancelled final interview"
                                                  : "Schedule the final interview for this candidate"
                                            }
                                            onClick={() => {
                                              if (interview) {
                                                rebookInterview(interview);
                                                return;
                                              }
                                              setSchedule((s) => ({
                                                ...s,
                                                applicant: r.a.name,
                                                applicantId: r.a.id,
                                                applicantDbId: r.a.dbId ?? null,
                                                round: "Final",
                                              }));
                                              setBookingFocus(true);
                                              setTab("scheduling");
                                            }}
                                          >
                                            <CalendarPlus className="h-3 w-3" />
                                            {interview ? "Re-book" : "Schedule"}
                                          </Button>
                                        )}

                                      {interviewActive &&
                                        interview.status !== "Completed" &&
                                        !isInterviewLocked(interview) &&
                                        !r.finalAssessment && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                            title="Reschedule the final interview"
                                            onClick={() => rescheduleInterview(interview)}
                                          >
                                            <Repeat2 className="h-3 w-3" /> Reschedule
                                          </Button>
                                        )}

                                      {interviewActive &&
                                        interview.status !== "Completed" &&
                                        !r.finalAssessment &&
                                        windowState === "live" && (
                                          <Button
                                            size="sm"
                                            className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full px-2.5 text-[11px]"
                                            title="Start the final interview now"
                                            onClick={() =>
                                              interview.mode === "Virtual"
                                                ? openZoomRoom(r.a, "Final")
                                                : startInterviewFor(r.a, "Final")
                                            }
                                          >
                                            {interview.mode === "Virtual" ? (
                                              <Video className="h-3 w-3" />
                                            ) : (
                                              <ClipboardCheck className="h-3 w-3" />
                                            )}
                                            {interview.mode === "Virtual"
                                              ? "Start Zoom"
                                              : "Start Interview"}
                                          </Button>
                                        )}

                                      {interviewActive &&
                                        !r.finalAssessment &&
                                        (windowState === "ended" || windowState === "past-day") && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                            title="Record the final interview result"
                                            onClick={() => startInterviewFor(r.a, "Final")}
                                          >
                                            <ClipboardCheck className="h-3 w-3" /> Evaluate
                                          </Button>
                                        )}

                                      {r.finalAssessment && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                          title="View final interview result"
                                          onClick={() => setViewingInterview(r.finalAssessment!)}
                                        >
                                          <Eye className="h-3 w-3" /> View final result
                                        </Button>
                                      )}

                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                        disabled={!r.final}
                                        title={
                                          r.final
                                            ? "View final evaluation result"
                                            : "No final evaluation recorded yet"
                                        }
                                        onClick={() => {
                                          if (r.final) setViewingFinal(r.final);
                                        }}
                                      >
                                        <Eye className="h-3 w-3" /> View result
                                      </Button>

                                      {canRespond ? (
                                        <DropdownMenu>
                                          <DropdownMenuTrigger asChild>
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                              title="Record the applicant's reply"
                                            >
                                              Applicant Decision
                                              <ChevronDown className="h-3 w-3" />
                                            </Button>
                                          </DropdownMenuTrigger>
                                          <DropdownMenuContent align="end" className="w-48">
                                            <DropdownMenuItem onClick={() => openAcceptOffer(r.a)}>
                                              <CheckCircle2 className="mr-2 h-3.5 w-3.5 text-success" />
                                              Accept offer
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                              className="text-destructive focus:text-destructive"
                                              onClick={() => openDeclineOffer(r.a)}
                                            >
                                              <XCircle className="mr-2 h-3.5 w-3.5" />
                                              Decline offer
                                            </DropdownMenuItem>
                                          </DropdownMenuContent>
                                        </DropdownMenu>
                                      ) : !r.final ? (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                          disabled={!r.ready}
                                          title={
                                            r.ready
                                              ? "Complete the final evaluation"
                                              : r.requiresFinal &&
                                                  r.finalAssessment?.result === "Failed"
                                                ? "Final interview failed — this applicant cannot be evaluated"
                                                : r.requiresFinal && !r.finalAssessment
                                                  ? "Final interview must be passed first"
                                                  : "Assessment stage is not finished yet"
                                          }
                                          onClick={() => openFinalEvaluation(r.a)}
                                        >
                                          <ClipboardCheck className="h-3 w-3" /> Complete evaluation
                                        </Button>
                                      ) : canSendOffer ? (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 cursor-pointer gap-1 whitespace-nowrap rounded-full border-border/80 bg-card px-2.5 text-[11px]"
                                          title="Send the offer email to the applicant"
                                          onClick={() => openSendOfferDialog(r.a)}
                                        >
                                          <Send className="h-3 w-3" /> Send offer
                                        </Button>
                                      ) : null}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </ListBody>
                    <TablePagination
                      page={finalBoardPage.page}
                      pageCount={finalBoardPage.pageCount}
                      from={finalBoardPage.from}
                      to={finalBoardPage.to}
                      total={finalBoardPage.total}
                      label="applicants"
                      showRangeLabel={false}
                      onPageChange={finalBoardPage.setPage}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* HISTORY & AUDIT */}
            <TabsContent value="history" className="mt-4 space-y-6">
              <Card className="border-border/70">
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 px-2.5 text-xs"
                        onClick={() => setTab(lastTabBeforeHistory || "overview")}
                      >
                        <ArrowLeft className="h-3.5 w-3.5" /> Back
                      </Button>
                      <h2 className="flex items-center gap-2 font-display text-base font-bold">
                        <History className="h-4.5 w-4.5 text-primary" /> History &amp; Audit
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder="Search activity—"
                          className="w-56 pl-8"
                        />
                      </div>
                      <Select value={auditActionFilter} onValueChange={setAuditActionFilter}>
                        <SelectTrigger className="w-44">
                          <SelectValue placeholder="Action" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All actions</SelectItem>
                          {auditActionTypes.map((a) => (
                            <SelectItem key={a} value={a}>
                              {a}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={auditDeptFilter} onValueChange={setAuditDeptFilter}>
                        <SelectTrigger className="w-48">
                          <SelectValue placeholder="Department" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All departments</SelectItem>
                          {displayDepartments.map((d) => (
                            <SelectItem key={d.code} value={d.name}>
                              {d.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={auditActorFilter} onValueChange={setAuditActorFilter}>
                        <SelectTrigger className="w-44">
                          <SelectValue placeholder="Actor" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All users</SelectItem>
                          {auditActors.map((a) => (
                            <SelectItem key={a} value={a}>
                              {a}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {(auditSearch ||
                        auditActionFilter !== "all" ||
                        auditDeptFilter !== "all" ||
                        auditActorFilter !== "all") && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setAuditSearch("");
                            setAuditActionFilter("all");
                            setAuditDeptFilter("all");
                            setAuditActorFilter("all");
                          }}
                        >
                          Reset
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 overflow-x-auto rounded-md border border-border">
                    <ListBody>
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-secondary/40">
                            <SortHead
                              sortKey="timestamp"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                              className="whitespace-nowrap"
                            >
                              Date &amp; time
                            </SortHead>
                            <SortHead
                              sortKey="actorName"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Performed by
                            </SortHead>
                            <SortHead
                              sortKey="actorPosition"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Position
                            </SortHead>
                            <SortHead
                              sortKey="actorDepartment"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Department
                            </SortHead>
                            <SortHead
                              sortKey="actionType"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Action
                            </SortHead>
                            <SortHead
                              sortKey="target"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Applicant
                            </SortHead>
                            <SortHead
                              sortKey="module"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Module
                            </SortHead>
                            <SortHead
                              sortKey="details"
                              sort={auditSort.sort}
                              onSort={auditSort.toggle}
                            >
                              Details
                            </SortHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {auditLoading && <TableRowsSkeleton cols={8} rows={5} />}
                          {!auditLoading &&
                            auditPage.pageItems.map((e) => (
                              <TableRow key={e.id}>
                                <TableCell className="whitespace-nowrap text-xs">
                                  <span className="font-medium">{e.date}</span>
                                  <span className="block text-muted-foreground">{e.time}</span>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-sm font-medium">
                                  {e.actorName}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                  {e.actorPosition}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                  {e.actorDepartment}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  <Badge
                                    variant="outline"
                                    className={auditBadgeClass(e.actionType)}
                                  >
                                    {e.actionType}
                                  </Badge>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-sm">
                                  {e.target}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                  {e.module}
                                </TableCell>
                                <TableCell className="min-w-[18rem] text-xs text-muted-foreground">
                                  {e.details}
                                </TableCell>
                              </TableRow>
                            ))}
                          {!auditLoading && auditLog.length === 0 && (
                            <TableRow>
                              <TableCell
                                colSpan={8}
                                className="py-10 text-center text-sm text-muted-foreground"
                              >
                                No audit history yet. Activity will appear here as you screen
                                applicants, book interviews, and complete assessments.
                              </TableCell>
                            </TableRow>
                          )}
                          {!auditLoading &&
                            auditLog.length > 0 &&
                            auditSort.sorted.length === 0 && (
                              <TableRow>
                                <TableCell
                                  colSpan={8}
                                  className="py-10 text-center text-sm text-muted-foreground"
                                >
                                  No activity matches your filters.
                                </TableCell>
                              </TableRow>
                            )}
                        </TableBody>
                      </Table>
                    </ListBody>
                    <TablePagination
                      page={auditPage.page}
                      pageCount={auditPage.pageCount}
                      from={auditPage.from}
                      to={auditPage.to}
                      total={auditPage.total}
                      label="log entries"
                      onPageChange={auditPage.setPage}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* Re-apply cooldown settings — same gear pattern as Recruitment's Screening setup */}
      <Dialog open={cooldownOpen} onOpenChange={setCooldownOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Re-apply cooldown</DialogTitle>
            <DialogDescription>
              Failed applicants may re-apply for any open position after this many days. Decliners
              (offer declined) are always welcome back — no waiting period.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="cooldown-days">Waiting period (days)</Label>
            <Input
              id="cooldown-days"
              type="number"
              min={1}
              max={365}
              value={cooldownDraft}
              onChange={(e) => setCooldownDraft(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCooldownOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={cooldownSaving}
              onClick={() => {
                const n = Number(cooldownDraft);
                if (!Number.isFinite(n) || n < 1 || n > 365) {
                  toast.error("Enter a waiting period between 1 and 365 days.");
                  return;
                }
                setCooldownSaving(true);
                settingsApi
                  .upsert("recruitment.reapply_cooldown_days", n)
                  .then(() => {
                    setCooldownDays(n);
                    setCooldownOpen(false);
                    toast.success(`Re-apply cooldown set to ${n} day(s).`);
                  })
                  .catch((err: unknown) =>
                    toast.error(
                      (err as { message?: string })?.message ||
                        "Unable to save the cooldown. Please try again.",
                    ),
                  )
                  .finally(() => setCooldownSaving(false));
              }}
            >
              {cooldownSaving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* APPLICANT PROFILE — right-side drawer opened by clicking any applicant
          name in a stage table. Maroon header, identity + match score, a
          clickable five-stage rail (current stage selected first) and
          Stage / Documents / Activity tabs. "View" still opens the whole record. */}
      <Dialog
        open={!!previewApplicantLive}
        onOpenChange={(open) => {
          if (!open) setPreviewApplicant(null);
        }}
      >
        <DialogContent className="left-auto right-0 top-0 flex h-full max-h-full w-full max-w-[460px] translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-l p-0 duration-200 data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-[460px] [&>button]:hidden">
          {previewApplicantLive &&
            (() => {
              const a = previewApplicantLive;
              const requiresFinal = requiresFinalInterview(a.position, a.requiresFinalInterview);
              const maxStage = requiresFinal ? 4 : 3;
              const initialIv =
                interviews.find(
                  (i) =>
                    matchesInterviewApplicant(i, a) &&
                    (i.round ?? "Initial") === "Initial" &&
                    i.status !== "Cancelled",
                ) ??
                interviews.find(
                  (i) => matchesInterviewApplicant(i, a) && (i.round ?? "Initial") === "Initial",
                );
              const finalIv =
                interviews.find(
                  (i) =>
                    matchesInterviewApplicant(i, a) &&
                    i.round === "Final" &&
                    i.status !== "Cancelled",
                ) ?? interviews.find((i) => matchesInterviewApplicant(i, a) && i.round === "Final");
              const stageIndex = Math.min(
                profileStageIndexWithBooking(a, requiresFinal, !!finalIv),
                maxStage,
              );
              const activeStage = profileStage ?? stageIndex;
              const iv = initialIv;
              const assessment = assessments.find(
                (x) => x.applicantId === a.id && (x.round ?? "Initial") === "Initial",
              );
              const finalAssessment = assessments.find(
                (x) => x.applicantId === a.id && x.round === "Final",
              );
              const test = assessmentTests.find((t) => t.applicantId === a.id);
              const practical = practicalTests.find((t) => t.applicantId === a.id);
              const final = finalEvaluations.find((f) => f.applicantId === a.id);
              const requiresTest = requiresAssessment(a.position, a.requiresAssessment);
              const requiresPrac = requiresPractical(a.position, a.requiresPractical);
              const finalBlockedHint = finalBookingBlocker({
                requiresTest,
                requiresPractical: requiresPrac,
                stage: a.stage,
                initialResult: assessment?.result,
                testResult: test?.result,
                practicalResult: practical?.result,
              });
              const readyForTest =
                requiresTest &&
                (a.stage === "Assessment Test" ||
                  (a.stage === "Assessed" && assessment?.result === "Passed"));
              const readyForPractical =
                requiresPrac &&
                (a.stage === "Practical Test" ||
                  (requiresTest
                    ? (a.stage === "Assessment Test" || a.stage === "Assessed") &&
                      test?.result === "Passed"
                    : a.stage === "Assessed" && assessment?.result === "Passed"));
              const finalInterviewPassed = !requiresFinal || finalAssessment?.result === "Passed";
              const readyForFinal =
                finalInterviewPassed &&
                (((requiresTest
                  ? [
                      "Practical Test",
                      "Assessment Test",
                      "Assessed",
                      "Final Interview",
                      "Final Evaluation",
                    ].includes(a.stage) && test?.result === "Passed"
                  : ["Assessed", "Final Interview", "Final Evaluation"].includes(a.stage) &&
                    assessment?.result === "Passed") &&
                  (!requiresPrac || practical?.result === "Passed")) ||
                  (!requiresTest &&
                    ["Practical Test", "Assessed", "Final Interview", "Final Evaluation"].includes(
                      a.stage,
                    ) &&
                    (!requiresPrac || practical?.result === "Passed")));
              const stageTitles = (
                requiresFinal ? APPLICANT_PROFILE_STEPS_WITH_FINAL : APPLICANT_PROFILE_STEPS
              ).map((s) => s.label);
              const qualification =
                a.status === "fit"
                  ? "Qualified"
                  : a.status === "other-role"
                    ? "Other Role"
                    : a.status === "credential"
                      ? "Credential Issue"
                      : "Not Fit";
              const interviewDate = iv
                ? (() => {
                    const d = new Date(`${iv.date}T00:00:00`);
                    return Number.isNaN(d.getTime())
                      ? iv.date
                      : d.toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        });
                  })()
                : null;
              return (
                <>
                  <div className="flex items-center justify-between gap-3 bg-primary-strong px-5 py-3.5 text-primary-foreground">
                    <DialogTitle className="font-display text-xl font-semibold tracking-wide text-primary-foreground">
                      Applicant Profile
                    </DialogTitle>
                    <DialogDescription className="sr-only">
                      Applicant profile for {a.name}
                    </DialogDescription>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setViewingApplicant(a);
                          setPreviewApplicant(null);
                        }}
                        aria-label="Open full applicant profile"
                        title="Open full applicant profile"
                        className="flex cursor-pointer items-center gap-1 rounded-md bg-primary-foreground/15 px-2 py-1 text-[11px] font-semibold text-primary-foreground transition-colors hover:bg-primary-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/60"
                      >
                        <Maximize2 className="h-3.5 w-3.5" /> Full view
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewApplicant(null)}
                        aria-label="Close applicant panel"
                        className="shrink-0 cursor-pointer rounded-md p-1 text-primary-foreground/85 transition-colors hover:bg-primary-foreground/15 hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/60"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto bg-muted/15">
                    <div className="flex items-center gap-3.5 px-5 pt-5">
                      <Avatar className="h-16 w-16 shrink-0 border-2 border-card shadow-sm">
                        <AvatarFallback className="bg-secondary font-display text-lg font-semibold text-secondary-foreground">
                          {initials(a.name)}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-lg font-bold leading-tight text-foreground">
                          {a.name}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {a.position} · {a.id}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                              statusMeta[a.status].className,
                            )}
                          >
                            {qualification}
                          </span>
                        </div>
                      </div>

                      <div className="w-[92px] shrink-0 rounded-xl border border-gold/30 bg-gold-soft/40 px-2.5 py-2 text-center">
                        <p className="flex items-center justify-center gap-1 text-[10px] font-semibold text-muted-foreground">
                          <Target className="h-3 w-3 text-gold" /> Match
                        </p>
                        <p
                          className={cn(
                            "mt-0.5 font-display text-2xl font-bold leading-none tabular-nums",
                            a.score >= passing ? "text-success" : "text-caution",
                          )}
                        >
                          {a.score}%
                        </p>
                      </div>
                    </div>

                    {/* Administrative actions — same applicant-wide strip as the
                        full profile, so both profile surfaces stay in sync. */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-y border-border/60 bg-muted/20 px-4 py-2.5">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        <Sliders className="h-3.5 w-3.5 text-primary" /> Administrative Actions
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isSuperAdmin && a.stage !== "Rejected" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1.5 text-xs cursor-pointer"
                            onClick={() => void openMoveToStage(a)}
                          >
                            <ArrowRightCircle className="h-3.5 w-3.5 text-primary" /> Move stage
                          </Button>
                        )}
                        {isSuperAdmin && a.stage === "Rejected" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1.5 text-xs text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer"
                            onClick={() => openReopen(a)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Reopen application
                          </Button>
                        )}
                        {isSuperAdmin &&
                          (a.stage === "Hired" ||
                            a.stage === "Offer" ||
                            (a.status as string) === "hired") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1.5 text-xs text-amber-600 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                              onClick={() => openCorrectHiring(a)}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" /> Correct hiring
                            </Button>
                          )}
                        {!a.isArchived ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1.5 text-xs text-muted-foreground cursor-pointer"
                            onClick={() => openArchive(a)}
                          >
                            <Archive className="h-3.5 w-3.5" /> Archive
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1.5 text-xs text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer"
                            onClick={() => openRestore(a)}
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" /> Restore
                          </Button>
                        )}
                        {isSuperAdmin &&
                          (!a.isActiveBlocked ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1.5 text-xs text-destructive border-destructive/30 hover:bg-destructive/10 cursor-pointer"
                              onClick={() => openBlock(a)}
                            >
                              <Ban className="h-3.5 w-3.5" /> Block
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1.5 text-xs text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer"
                              onClick={() => openUnblock(a)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Lift restriction
                            </Button>
                          ))}
                      </div>
                    </div>

                    <div className="mt-5 px-4">
                      <ProfileStageRail
                        stageIndex={stageIndex}
                        activeStage={activeStage}
                        onSelect={setProfileStage}
                        showFinalInterview={requiresFinal}
                      />
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-1 px-4">
                      {[
                        { key: "stage" as const, label: "Stage", icon: CalendarDays },
                        { key: "documents" as const, label: "Profile", icon: FileText },
                        { key: "activity" as const, label: "Activity", icon: History },
                      ].map((tab) => {
                        const TabIcon = tab.icon;
                        const active = profileTab === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setProfileTab(tab.key)}
                            aria-pressed={active}
                            className={cn(
                              "flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-semibold transition-colors",
                              active
                                ? "border-primary bg-primary-strong text-primary-foreground"
                                : "border-border bg-card text-foreground hover:bg-muted/60",
                            )}
                          >
                            <TabIcon className="h-3.5 w-3.5" />
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    {profileTab === "stage" && (
                      <div className="mt-4 space-y-3 px-4 pb-6">
                        <div className="flex items-center justify-between gap-2 px-1">
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {stageTitles[activeStage]}
                          </p>
                          {activeStage === stageIndex ? (
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                              Current stage
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setProfileStage(null)}
                              className="cursor-pointer text-[10px] font-semibold text-primary hover:underline"
                            >
                              Back to current
                            </button>
                          )}
                        </div>

                        {activeStage === 0 && (
                          <div className="rounded-xl border border-border/70 bg-card p-4">
                            <div className="flex items-center justify-between gap-2">
                              <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                  <ScanLine className="h-4 w-4" />
                                </span>
                                Screening result
                              </p>
                              <span
                                className={cn(
                                  "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                                  statusMeta[a.status].className,
                                )}
                              >
                                {statusMeta[a.status].label}
                              </span>
                            </div>

                            <div className="mt-3 flex items-end justify-between gap-3">
                              <p className="font-display text-3xl font-bold leading-none tabular-nums text-foreground">
                                {a.score}%
                              </p>
                              <p className="pb-1 text-[11px] text-muted-foreground">
                                Score to job requirements
                              </p>
                            </div>

                            {a.breakdown.length > 0 ? (
                              <div className="mt-3 space-y-2">
                                {a.breakdown.slice(0, 4).map((b, i) => (
                                  <div key={`${b.criterion}-${i}`}>
                                    <div className="flex items-baseline justify-between gap-3 text-[11px]">
                                      <span className="truncate text-muted-foreground">
                                        {b.criterion}
                                      </span>
                                      <span className="font-semibold tabular-nums text-foreground">
                                        {b.score}%
                                      </span>
                                    </div>
                                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                                      <div
                                        className="h-full rounded-full bg-primary"
                                        style={{
                                          width: `${Math.min(100, Math.max(0, b.score))}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-3 rounded-lg border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                                No criteria breakdown recorded.
                              </p>
                            )}

                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                              <span>
                                Applied{" "}
                                <b className="font-semibold text-foreground">
                                  {formatDisplayDate(a.appliedAt).date}
                                </b>
                              </span>
                              <span>
                                Source <b className="font-semibold text-foreground">{a.source}</b>
                              </span>
                            </div>
                          </div>
                        )}

                        {activeStage === 1 && (
                          <>
                            {iv ? (
                              <div className="rounded-xl border border-border/70 bg-card p-4">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                      <Users className="h-4 w-4" />
                                    </span>
                                    Interview
                                  </p>
                                  <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-[10px] font-semibold text-gold">
                                    {iv.status}
                                  </span>
                                </div>

                                <div className="mt-3 flex items-center gap-2 rounded-lg bg-primary/[0.045] px-3 py-2.5">
                                  <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
                                  <p className="text-sm font-semibold text-foreground">
                                    {interviewDate} · {iv.time}
                                  </p>
                                </div>

                                <dl className="mt-2 space-y-1.5 text-[11px]">
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Interviewer</dt>
                                    <dd className="truncate font-medium text-foreground">
                                      {iv.interviewer}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Mode</dt>
                                    <dd className="font-medium text-foreground">{iv.mode}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Location</dt>
                                    <dd className="truncate font-medium text-foreground">
                                      {iv.mode === "Virtual"
                                        ? "Online meeting"
                                        : (iv.facilityName ?? "To be assigned")}
                                    </dd>
                                  </div>
                                </dl>

                                <div className="mt-3 grid gap-2">
                                  {iv.mode === "Virtual" && iv.zoomJoinUrl && (
                                    <Button asChild className="w-full">
                                      <a href={iv.zoomJoinUrl} target="_blank" rel="noreferrer">
                                        <Video className="h-4 w-4" /> Join Meeting
                                      </a>
                                    </Button>
                                  )}
                                  <Button
                                    variant="outline"
                                    className="w-full border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
                                    disabled={isInterviewLocked(iv)}
                                    onClick={() => {
                                      rescheduleInterview(iv);
                                      setPreviewApplicant(null);
                                    }}
                                  >
                                    <CalendarPlus className="h-4 w-4" /> Reschedule Interview
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="rounded-xl border border-dashed border-border bg-card p-4 text-center">
                                <CalendarDays className="mx-auto h-6 w-6 text-muted-foreground/60" />
                                <p className="mt-2 text-sm font-semibold text-foreground">
                                  No interview scheduled
                                </p>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  {applicantNextStep(a, false)}
                                </p>
                                {(a.stage === "Screened" || a.stage === "Accepted") && (
                                  <Button
                                    className="mt-3 w-full"
                                    onClick={() => {
                                      setPreviewApplicant(null);
                                      if (a.stage === "Screened") openReview(a);
                                      else acceptAndSchedule(a);
                                    }}
                                  >
                                    <CalendarPlus className="h-4 w-4" /> Schedule Interview
                                  </Button>
                                )}
                              </div>
                            )}

                            {assessment && (
                              <div className="rounded-xl border border-border/70 bg-card p-4">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                      <ClipboardCheck className="h-4 w-4" />
                                    </span>
                                    Interview result
                                  </p>
                                  <span
                                    className={cn(
                                      "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                                      assessment.result === "Passed"
                                        ? "bg-success/15 text-success"
                                        : "bg-destructive/10 text-destructive",
                                    )}
                                  >
                                    {assessment.result}
                                  </span>
                                </div>

                                <div className="mt-3 flex items-end justify-between gap-3">
                                  <p className="font-display text-3xl font-bold leading-none tabular-nums text-foreground">
                                    {assessment.total}%
                                  </p>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1.5 text-xs"
                                    onClick={() => {
                                      setViewingInterview(assessment);
                                      setPreviewApplicant(null);
                                    }}
                                  >
                                    <Eye className="h-3.5 w-3.5" /> View result
                                  </Button>
                                </div>

                                {assessment.remarks && (
                                  <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                    {assessment.remarks}
                                  </p>
                                )}
                              </div>
                            )}
                          </>
                        )}

                        {activeStage === 2 && (
                          <div className="space-y-3">
                            {[
                              {
                                key: "test" as const,
                                label: "Assessment test",
                                icon: ClipboardCheck,
                                required: requiresTest,
                                ready: readyForTest,
                                score: test?.total ?? null,
                                result: test?.result ?? null,
                                lockedHint: "Unlocks once the interview assessment is passed.",
                                onView: test
                                  ? () => {
                                      setViewingAssessmentTest(test);
                                      setPreviewApplicant(null);
                                    }
                                  : null,
                                onRecord: () => {
                                  setPreviewApplicant(null);
                                  void openAssessmentTest(a);
                                },
                                onSendLink: () => void copyApplicantTestLink(a),
                              },
                              {
                                key: "practical" as const,
                                label: "Practical assessment",
                                icon: Wrench,
                                required: requiresPrac,
                                ready: readyForPractical,
                                score: practical?.total ?? null,
                                result: practical?.result ?? null,
                                lockedHint: requiresTest
                                  ? "Unlocks once the assessment test is passed."
                                  : "Unlocks once the interview assessment is passed.",
                                onView: practical
                                  ? () => {
                                      setViewingPractical(practical);
                                      setPreviewApplicant(null);
                                    }
                                  : null,
                                onRecord: () => {
                                  setPreviewApplicant(null);
                                  openPractical(a);
                                },
                                onSendLink: null,
                              },
                            ].map((row) => {
                              const RowIcon = row.icon;
                              const recorded = row.score != null;
                              return (
                                <div
                                  key={row.key}
                                  className="rounded-xl border border-border/70 bg-card p-4"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                        <RowIcon className="h-4 w-4" />
                                      </span>
                                      {row.label}
                                    </p>
                                    <span
                                      className={cn(
                                        "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                                        row.result === "Passed"
                                          ? "bg-success/15 text-success"
                                          : row.result === "Failed"
                                            ? "bg-destructive/10 text-destructive"
                                            : !row.required
                                              ? "bg-muted text-muted-foreground"
                                              : row.ready
                                                ? "bg-gold-soft text-gold"
                                                : "bg-muted text-muted-foreground",
                                      )}
                                    >
                                      {row.result ??
                                        (!row.required
                                          ? "Not required"
                                          : row.ready
                                            ? "Ready"
                                            : "Locked")}
                                    </span>
                                  </div>

                                  <div className="mt-3 flex items-end justify-between gap-3">
                                    <p
                                      className={cn(
                                        "font-display text-3xl font-bold leading-none tabular-nums",
                                        row.result === "Failed"
                                          ? "text-destructive"
                                          : "text-foreground",
                                      )}
                                    >
                                      {recorded ? `${row.score}%` : "—"}
                                    </p>
                                    <p className="pb-1 text-[11px] text-muted-foreground">
                                      {recorded ? "Score" : "Not recorded"}
                                    </p>
                                  </div>

                                  <div className="mt-3 grid gap-2">
                                    {recorded && row.onView && (
                                      <Button
                                        variant="outline"
                                        className="w-full border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
                                        onClick={row.onView}
                                      >
                                        <Eye className="h-4 w-4" /> View result
                                      </Button>
                                    )}
                                    {!recorded &&
                                      row.required &&
                                      row.ready &&
                                      row.key !== "test" && (
                                        <Button className="w-full" onClick={row.onRecord}>
                                          <RowIcon className="h-4 w-4" /> Record practical
                                          assessment
                                        </Button>
                                      )}
                                    {!recorded && row.required && row.ready && row.onSendLink && (
                                      <Button
                                        variant="outline"
                                        className="w-full border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
                                        disabled={inviteBusyId === a.id}
                                        onClick={row.onSendLink}
                                        title="Email a no-login test link the applicant opens to answer the test themselves (also copies it)"
                                      >
                                        {inviteBusyId === a.id ? (
                                          <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                          <Link2 className="h-4 w-4" />
                                        )}
                                        Email applicant test link
                                      </Button>
                                    )}
                                    {!recorded && (!row.required || !row.ready) && (
                                      <p className="rounded-lg border border-dashed border-border px-3 py-2 text-center text-[11px] leading-relaxed text-muted-foreground">
                                        {row.required
                                          ? row.lockedHint
                                          : `Not required for ${a.position}.`}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {requiresFinal && activeStage === 3 && (
                          <>
                            {finalIv ? (
                              <div className="rounded-xl border border-border/70 bg-card p-4">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                      <Users className="h-4 w-4" />
                                    </span>
                                    Final Interview
                                  </p>
                                  <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-[10px] font-semibold text-gold">
                                    {finalIv.status}
                                  </span>
                                </div>

                                <div className="mt-3 flex items-center gap-2 rounded-lg bg-primary/[0.045] px-3 py-2.5">
                                  <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
                                  <p className="text-sm font-semibold text-foreground">
                                    {finalIv.date} · {finalIv.time}
                                  </p>
                                </div>

                                <dl className="mt-2 space-y-1.5 text-[11px]">
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Interviewer</dt>
                                    <dd className="truncate font-medium text-foreground">
                                      {finalIv.interviewer}
                                    </dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Mode</dt>
                                    <dd className="font-medium text-foreground">{finalIv.mode}</dd>
                                  </div>
                                  <div className="flex justify-between gap-3">
                                    <dt className="text-muted-foreground">Location</dt>
                                    <dd className="truncate font-medium text-foreground">
                                      {finalIv.mode === "Virtual"
                                        ? "Online meeting"
                                        : (finalIv.facilityName ?? "To be assigned")}
                                    </dd>
                                  </div>
                                </dl>

                                <div className="mt-3 grid gap-2">
                                  {finalIv.mode === "Virtual" && finalIv.zoomJoinUrl && (
                                    <Button asChild className="w-full">
                                      <a
                                        href={finalIv.zoomJoinUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        <Video className="h-4 w-4" /> Join Meeting
                                      </a>
                                    </Button>
                                  )}
                                  <Button
                                    variant="outline"
                                    className="w-full border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
                                    disabled={isInterviewLocked(finalIv)}
                                    onClick={() => {
                                      rescheduleInterview(finalIv);
                                      setPreviewApplicant(null);
                                    }}
                                  >
                                    <CalendarPlus className="h-4 w-4" /> Reschedule Final Interview
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="rounded-xl border border-dashed border-border bg-card p-4 text-center">
                                <CalendarDays className="mx-auto h-6 w-6 text-muted-foreground/60" />
                                <p className="mt-2 text-sm font-semibold text-foreground">
                                  No final interview scheduled
                                </p>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  Second-round panel interview for this position.
                                </p>
                                <Button
                                  className="mt-3 w-full"
                                  disabled={finalBlockedHint !== null}
                                  title={finalBlockedHint ?? "Schedule the Final Interview"}
                                  onClick={() => {
                                    setPreviewApplicant(null);
                                    setSchedule((s) => ({
                                      ...s,
                                      applicant: a.name,
                                      applicantId: a.id,
                                      applicantDbId: a.dbId ?? null,
                                      round: "Final",
                                    }));
                                    setBookingFocus(true);
                                    setTab("scheduling");
                                  }}
                                >
                                  <CalendarPlus className="h-4 w-4" /> Schedule Final Interview
                                </Button>
                                {finalBlockedHint && (
                                  <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                                    {finalBlockedHint}
                                  </p>
                                )}
                              </div>
                            )}

                            {finalAssessment && (
                              <div className="rounded-xl border border-border/70 bg-card p-4">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                      <ClipboardCheck className="h-4 w-4" />
                                    </span>
                                    Final interview result
                                  </p>
                                  <span
                                    className={cn(
                                      "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                                      finalAssessment.result === "Passed"
                                        ? "bg-success/15 text-success"
                                        : "bg-destructive/10 text-destructive",
                                    )}
                                  >
                                    {finalAssessment.result}
                                  </span>
                                </div>

                                <div className="mt-3 flex items-end justify-between gap-3">
                                  <p className="font-display text-3xl font-bold leading-none tabular-nums text-foreground">
                                    {finalAssessment.total}%
                                  </p>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 gap-1.5 text-xs"
                                    onClick={() => {
                                      setViewingInterview(finalAssessment);
                                      setPreviewApplicant(null);
                                    }}
                                  >
                                    <Eye className="h-3.5 w-3.5" /> View result
                                  </Button>
                                </div>

                                {finalAssessment.remarks && (
                                  <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                    {finalAssessment.remarks}
                                  </p>
                                )}
                              </div>
                            )}
                          </>
                        )}

                        {activeStage === (requiresFinal ? 4 : 3) && (
                          <>
                            {final ? (
                              <div className="rounded-xl border border-border/70 bg-card p-4">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold-soft text-gold">
                                      <Award className="h-4 w-4" />
                                    </span>
                                    Final evaluation
                                  </p>
                                  <span
                                    className={cn(
                                      "rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
                                      final.recommendation === "Recommended for Hire"
                                        ? "bg-primary/10 text-primary"
                                        : final.recommendation === "For Another Position"
                                          ? "bg-gold-soft text-gold"
                                          : "bg-destructive/10 text-destructive",
                                    )}
                                  >
                                    {final.recommendation}
                                  </span>
                                </div>

                                {final.overallRemarks && (
                                  <p className="mt-3 rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                                    {final.overallRemarks}
                                  </p>
                                )}
                                <p className="mt-2 text-[11px] text-muted-foreground">
                                  Evaluated {final.date}
                                </p>
                              </div>
                            ) : readyForFinal ? (
                              <div className="rounded-xl border border-border/70 bg-card p-4">
                                <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold-soft text-gold">
                                    <Award className="h-4 w-4" />
                                  </span>
                                  Final evaluation
                                </p>
                                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                                  Every required stage is complete. Record the whole-process verdict
                                  and the hiring recommendation.
                                </p>
                                <Button
                                  className="mt-3 w-full"
                                  onClick={() => {
                                    setPreviewApplicant(null);
                                    openFinalEvaluation(a);
                                  }}
                                >
                                  <ClipboardCheck className="h-4 w-4" /> Complete final evaluation
                                </Button>
                              </div>
                            ) : (
                              <div className="rounded-xl border border-dashed border-border bg-card p-4 text-center">
                                <Award className="mx-auto h-6 w-6 text-muted-foreground/60" />
                                <p className="mt-2 text-sm font-semibold text-foreground">
                                  No final evaluation yet
                                </p>
                                <p className="mt-1 text-[11px] text-muted-foreground">
                                  {applicantNextStep(a, !!iv)}
                                </p>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {profileTab === "documents" && (
                      <div className="mt-4 space-y-4 px-4 pb-6">
                        <div className="rounded-xl border border-border/70 bg-card p-4">
                          <p className="text-xs font-semibold text-foreground">Contact</p>
                          <dl className="mt-2 space-y-2 text-[11px]">
                            {[
                              { icon: User, label: "Full Name", value: a.name },
                              { icon: Mail, label: "Email", value: a.email },
                              { icon: Phone, label: "Phone", value: a.phone },
                              {
                                icon: MapPin,
                                label: "Address",
                                value: a.address ?? "Not provided",
                              },
                              {
                                icon: CalendarDays,
                                label: "Applied",
                                value: formatDisplayDate(a.appliedAt).date,
                              },
                              { icon: Briefcase, label: "Source", value: a.source },
                            ].map((row) => {
                              const RowIcon = row.icon;
                              return (
                                <div key={row.label} className="flex items-start gap-2.5">
                                  <RowIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                  <dt className="w-16 shrink-0 text-muted-foreground">
                                    {row.label}
                                  </dt>
                                  <dd className="min-w-0 flex-1 break-words font-medium text-foreground">
                                    {row.value}
                                  </dd>
                                </div>
                              );
                            })}
                          </dl>
                        </div>

                        <ApplicantDocumentsCard
                          docs={previewDocs}
                          loading={previewDocsLoading}
                          resumeUrl={a.resumeUrl}
                          resumeOriginalName={a.resumeOriginalName}
                          resumeDate={formatDisplayDate(a.appliedAt).date}
                        />
                      </div>
                    )}

                    {profileTab === "activity" && (
                      <div className="mt-4 space-y-4 px-4 pb-6">
                        <ApplicationHistorySection
                          history={previewHistory}
                          loading={previewHistoryLoading}
                        />

                        <ActivityTimelineSection
                          appliedAtLabel={formatDisplayDate(a.appliedAt).date}
                          source={a.source}
                          audit={previewAudit}
                          compact
                          initialLimit={8}
                        />
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>

      {/* REPORTS DIALOG — predefined reports now export directly from the header
          MultiReportMenu dropdown (same secure function as Export org chart). The
          History tab's audit export below keeps its own password gate. */}

      <SecureExportDialog
        open={csvOpen}
        onOpenChange={(o) => {
          if (!csvBusy) {
            setCsvOpen(o);
            if (!o) setCsvPending(null);
          }
        }}
        reportTitle="History & Audit Report — Applicant Management"
        formatLabel={
          !csvPending
            ? ""
            : csvPending.format === "pdf"
              ? "PDF"
              : csvPending.format === "docx"
                ? "DOCX"
                : csvPending.format === "excel"
                  ? "Excel"
                  : "CSV"
        }
        busy={csvBusy}
        onConfirm={confirmCsvExport}
      />

      {/* REVIEW DIALOG — resume screening result */}

      {/* RECOMMENDED POSITION PICKER — "Recommend to other Position" from the
          Final Evaluation dialog. The chosen post is recorded on the final
          evaluation and the offer email is sent for it (7-day response
          window), exactly like a "Passed" recommendation. */}
      <Dialog open={!!recommendFor} onOpenChange={(o) => !o && setRecommendFor(null)}>
        <DialogContent className="sm:max-w-md">
          {recommendFor && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">
                  Recommend to another position
                </DialogTitle>
                <DialogDescription>
                  {recommendFor.name} will be evaluated as "For Another Position" — the offer email
                  is sent for the chosen position and the applicant has 7 days to respond.
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-[50vh] space-y-2 overflow-y-auto">
                {dbJobPosts
                  .filter(
                    (j) =>
                      j.status === "Open" &&
                      j.active !== false &&
                      Number(j.vacancies ?? 1) - Number(j.filled_count ?? 0) > 0,
                  )
                  .map((j) => (
                    <label
                      key={j.job_post_id}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm transition-colors",
                        String(recommendJobPostId) === String(j.job_post_id)
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/40",
                      )}
                    >
                      <input
                        type="radio"
                        name="recommendPosition"
                        className="accent-primary"
                        checked={String(recommendJobPostId) === String(j.job_post_id)}
                        onChange={() => setRecommendJobPostId(String(j.job_post_id))}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{j.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {j.department ?? "—"}
                        </span>
                      </span>
                    </label>
                  ))}
                {dbJobPosts.filter(
                  (j) =>
                    j.status === "Open" &&
                    j.active !== false &&
                    Number(j.vacancies ?? 1) - Number(j.filled_count ?? 0) > 0,
                ).length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No open positions with vacant slots right now.
                  </p>
                ) : null}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setRecommendFor(null)}>
                  Cancel
                </Button>
                <Button
                  disabled={!recommendJobPostId}
                  onClick={() =>
                    askConfirm({
                      title: "Recommend this candidate for another position?",
                      description: `${recommendFor.name} will be evaluated as "For Another Position" for ${
                        dbJobPosts.find((j) => String(j.job_post_id) === String(recommendJobPostId))
                          ?.title ?? "the chosen position"
                      } — the offer email will be sent with a 7-day response window.`,
                      confirmLabel: "Yes, recommend & send offer",
                      onConfirm: () =>
                        void saveFinalEvaluation("For Another Position", recommendJobPostId),
                    })
                  }
                >
                  <Send className="mr-1.5 h-4 w-4" /> Recommend &amp; send offer
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Interview cancellation confirmation */}
      <Dialog open={!!cancelInterview} onOpenChange={(o) => !o && setCancelInterview(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel this interview?</DialogTitle>
            <DialogDescription>
              {cancelInterview
                ? `${cancelInterview.applicant}'s interview on ${cancelInterview.date} — ${cancelInterview.time} will be marked as Cancelled and kept in the schedule list with its label.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelInterview(null)}>
              Keep interview
            </Button>
            <Button variant="destructive" onClick={performCancelInterview}>
              Yes, cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Global confirmation for every pass / fail / save / recommend / reject
          decision — opened by askConfirm(...) so a committing action can never
          fire on a single stray click. */}
      <AlertDialog
        open={!!pendingConfirm}
        onOpenChange={(o) => {
          if (!o) setPendingConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{pendingConfirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{pendingConfirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={cn(
                pendingConfirm?.destructive
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : undefined,
              )}
              onClick={() => {
                const action = pendingConfirm?.onConfirm;
                setPendingConfirm(null);
                void action?.();
              }}
            >
              {pendingConfirm?.confirmLabel ?? "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!review} onOpenChange={(o) => !o && closeReview()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[95vw] w-[95vw] lg:max-w-[1500px]">
          {review && (
            <>
              <DialogHeader>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-strong text-primary-foreground">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="font-display text-xl">
                      Resume Screening Result
                    </DialogTitle>
                    <DialogDescription className="mt-0.5">
                      AI-powered analysis and matching based on job requirements. This result is
                      used for your evaluation and decision support.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Applicant strip — avatar, role, status + resume file actions */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4">
                <Avatar className="h-12 w-12 shrink-0">
                  <AvatarFallback className="bg-primary-strong text-base font-semibold text-primary-foreground">
                    {initials(review.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-lg font-semibold leading-tight">
                      {review.name}
                    </p>
                    <Badge variant="outline" className={statusMeta[review.status]?.className}>
                      {statusMeta[review.status]?.label ?? review.status}
                    </Badge>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      <Users className="h-3.5 w-3.5 text-primary" /> {review.position}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" /> Applied:{" "}
                      {displayAppliedAt(review.appliedAt)}
                    </span>
                  </p>
                </div>
                {review.resumeUrl && (
                  <div className="flex items-center gap-2.5 rounded-lg border border-border/70 px-3 py-2">
                    <ScreeningDocIcon docType="resume" label="RES" />
                    <div className="min-w-0 max-w-52">
                      <p
                        className="truncate text-xs font-semibold"
                        title={review.resumeOriginalName || undefined}
                      >
                        {review.resumeOriginalName ||
                          `${review.name.replace(/\s+/g, "_")}_Resume.pdf`}
                      </p>
                      <p className="text-[11px] text-muted-foreground">PDF · Resume</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => window.open(review.resumeUrl!, "_blank", "noopener")}
                    >
                      <Eye className="mr-1 h-3 w-3" /> View
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => window.open(review.resumeUrl!, "_blank", "noopener")}
                    >
                      <Download className="mr-1 h-3 w-3" /> Download
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                {(() => {
                  const vm = screeningViewModel(review);
                  const detail = vm.detail;
                  const verification = vm.verification;
                  const docsChecked =
                    (verification?.verified_count ?? 0) +
                    (verification?.discrepancy_count ?? 0) +
                    (verification?.unable_count ?? 0);
                  const stages = [
                    {
                      value: "extraction",
                      label: "Extraction",
                      result: detail ? "Parsed" : "Not run",
                      ok: Boolean(detail),
                    },
                    {
                      value: "recognition",
                      label: "Recognition",
                      result: `${vm.skills.length} skills · ${vm.recognizedRoles.length} roles`,
                      ok:
                        vm.skills.length > 0 &&
                        vm.unrecognizedRoles.length === 0 &&
                        vm.unrecognizedCertifications.length === 0,
                    },
                    {
                      value: "matching",
                      label: "Matching",
                      result: `${vm.matched.length}/${vm.rows.length}`,
                      ok: vm.rows.length > 0 && vm.missing.length === 0,
                    },
                    {
                      value: "documents",
                      label: "Documents",
                      result:
                        docsChecked > 0
                          ? `${verification?.verified_count ?? 0}/${docsChecked}`
                          : "None",
                      ok: docsChecked > 0 && (verification?.discrepancy_count ?? 0) === 0,
                    },
                  ];

                  return (
                    <>
                      <ScreeningModalSummary
                        status={review.status}
                        score={vm.score}
                        matchedCount={vm.matched.length}
                        missingCount={vm.missing.length}
                        yearsExperience={vm.yearsExperience}
                        educationLabel={vm.educationLabel}
                      />
                      <ScreeningStageStepper events={detail?.stage_events} autoplay />
                      <Tabs
                        defaultValue="extraction"
                        value={reviewTab}
                        onValueChange={(v) => setReviewTab(v as any)}
                        className="w-full space-y-4"
                      >
                        <TabsList className="grid h-auto w-full grid-cols-2 gap-2 bg-transparent p-0 sm:grid-cols-4">
                          {stages.map((stage, i) => (
                            <TabsTrigger
                              key={stage.value}
                              value={stage.value}
                              className="flex h-auto w-full flex-col items-start justify-start gap-1 whitespace-normal rounded-lg border border-border bg-card px-2.5 py-2 text-left shadow-none data-[state=active]:border-primary/40 data-[state=active]:bg-primary/5 data-[state=active]:shadow-none cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                <span
                                  className={cn(
                                    "flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
                                    stage.ok
                                      ? "bg-success text-success-foreground"
                                      : "bg-muted-foreground/20 text-muted-foreground",
                                  )}
                                >
                                  {i + 1}
                                </span>
                                {stage.label}
                              </span>
                              <span
                                className={cn(
                                  "w-full truncate text-xs font-semibold",
                                  stage.ok ? "text-success" : "text-foreground",
                                )}
                                title={stage.result}
                              >
                                {stage.result}
                              </span>
                            </TabsTrigger>
                          ))}
                        </TabsList>

                        <TabsContent value="extraction" className="mt-0">
                          <ResumeInfoPanel
                            title="Extracted Information"
                            variant="modal"
                            focus="profile"
                            skills={vm.skills}
                            recognizedRoles={vm.recognizedRoles}
                            unrecognizedRoles={vm.unrecognizedRoles}
                            workExperience={vm.workExperience}
                            education={vm.education}
                            experienceYears={vm.yearsExperience}
                            certifications={vm.certifications}
                            personalInfo={vm.personalInfo}
                            skillsRecognized={vm.skillsRecognized}
                            unrecognizedCertifications={vm.unrecognizedCertifications}
                          />
                        </TabsContent>

                        <TabsContent value="recognition" className="mt-0">
                          <ResumeInfoPanel
                            title="Recognized Entities"
                            variant="modal"
                            focus="entities"
                            skills={vm.skills}
                            recognizedRoles={vm.recognizedRoles}
                            unrecognizedRoles={vm.unrecognizedRoles}
                            workExperience={vm.workExperience}
                            education={vm.education}
                            experienceYears={vm.yearsExperience}
                            certifications={vm.certifications}
                            personalInfo={vm.personalInfo}
                            skillsRecognized={vm.skillsRecognized}
                            unrecognizedCertifications={vm.unrecognizedCertifications}
                          />
                        </TabsContent>

                        <TabsContent value="matching" className="mt-0 space-y-4">
                          <ScreeningVerificationImpact
                            verification={vm.verification}
                            resumeScore={vm.resumeScore}
                            score={vm.score}
                            onRecompute={() => recomputeRanking(review)}
                            recomputing={recomputingRanking}
                          />

                          <RequirementMatchPanel
                            rows={vm.rows}
                            experienceMinYears={vm.experienceMinYears}
                          />
                        </TabsContent>

                        <TabsContent value="documents" className="mt-0 space-y-4">
                          <ScreeningSupportDocsGrid
                            key={review.id}
                            title="Supporting Document Verification"
                            subtitle="Uploaded documents compared field-by-field against the claims in the applicant's resume."
                            showResume={false}
                            resumeName={review.resumeOriginalName || "Resume / CV"}
                            resumeSub={`PDF · Screened at ${Math.round(vm.score)}%`}
                            onOpenResume={
                              review.resumeUrl
                                ? () => window.open(review.resumeUrl!, "_blank", "noopener")
                                : undefined
                            }
                            docs={Object.values(reviewDocVerifications || {})}
                            loading={reviewDocsLoading}
                            reverifyingId={reverifyingDocId}
                            onView={(d) =>
                              window.open(
                                applicantDocumentsApi.fileUrl(d.applicant_document_id),
                                "_blank",
                                "noopener",
                              )
                            }
                            onDownload={(d) =>
                              window.open(
                                applicantDocumentsApi.fileUrl(d.applicant_document_id, true),
                                "_blank",
                                "noopener",
                              )
                            }
                            onReverify={reverifyDocument}
                            onOverride={(d) => {
                              setOverrideDocFor(d);
                              setOverrideDocReason("Manually reviewed and verified by HR.");
                            }}
                          />

                          <ScreeningResumeDocsMatchDetail
                            docs={Object.values(reviewDocVerifications || {})}
                            loading={reviewDocsLoading}
                            resumeName={vm.personalInfo.name ?? review.name}
                            resumeEducation={vm.education}
                            resumeCertifications={vm.certifications}
                          />

                          {detail?.alternative_job && (
                            <div className="rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm">
                              <p className="font-medium text-warning-foreground">
                                Recommended alternative: {detail.alternative_job.title} (
                                {Math.round(detail.alternative_job.alternative_match_score ?? 0)}
                                %)
                              </p>
                              {detail.alternative_job.reason && (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {detail.alternative_job.reason}
                                </p>
                              )}
                            </div>
                          )}
                        </TabsContent>
                      </Tabs>
                    </>
                  );
                })()}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {reviewReadOnly ? (
                  <>
                    <ReportUnrecognizedDialog
                      entries={unrecognizedEntriesFrom(
                        screeningViewModel(review),
                        review.screening_detail,
                      )}
                      applicantName={review.name}
                      triggerLabel="Report unrecognized entries"
                    />
                    <Button variant="outline" onClick={closeReview}>
                      Close
                    </Button>
                  </>
                ) : isActionLocked(review) ? (
                  <>
                    {review.stage === "Accepted" && (
                      <Button
                        variant="outline"
                        className="w-full justify-center sm:ml-auto sm:w-auto"
                        onClick={() => acceptAndSchedule(review)}
                      >
                        <CalendarPlus className="mr-2 h-4 w-4" /> Schedule interview
                      </Button>
                    )}
                    <p className="flex w-full items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                      <Info className="h-4 w-4 shrink-0" />
                      This applicant is already at the{" "}
                      <span className="font-semibold text-foreground">{review.stage}</span> stage —
                      {review.stage === "Accepted"
                        ? " use Schedule interview to book them in."
                        : " no further accept, reject or referral actions can be taken here."}
                    </p>
                  </>
                ) : (
                  <>
                    <ReportUnrecognizedDialog
                      entries={unrecognizedEntriesFrom(
                        screeningViewModel(review),
                        review.screening_detail,
                      )}
                      applicantName={review.name}
                      triggerLabel="Report unrecognized entries"
                    />
                    <Button variant="outline" onClick={() => openRefer(review)}>
                      <Repeat2 className="mr-2 h-4 w-4" /> Refer to other position
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        reject(review);
                        closeReview();
                      }}
                    >
                      <XCircle className="mr-2 h-4 w-4" /> Reject
                    </Button>
                    <Button onClick={() => acceptAndSchedule(review)}>
                      <CheckCircle2 className="mr-2 h-4 w-4" /> Accept &amp; schedule
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* REFER DIALOG */}
      <Dialog open={!!referring} onOpenChange={(o) => !o && setReferring(null)}>
        <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-lg">
          {referring && (
            <>
              <DialogHeader className="shrink-0">
                <DialogTitle className="font-display text-2xl">Refer to Other Position</DialogTitle>
                <DialogDescription>
                  Open vacancies ranked by how well {referring.name}&apos;s resume screening
                  entities (skills, certificates, roles, education, experience) match the job post
                  requirements — strongest match first. Vacancies with no matched requirement are
                  hidden unless you choose to show all.
                </DialogDescription>
              </DialogHeader>

              <RadioGroup
                value={referTarget}
                onValueChange={setReferTarget}
                className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden py-1 pr-1"
              >
                {visibleReferralCandidates.map(
                  ({ post, fit, openSeats, department, salaryBand }, idx) => (
                    <label
                      key={post.job_post_id}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors",
                        referTarget === post.title
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/40",
                      )}
                    >
                      <RadioGroupItem value={post.title} className="mt-1" />
                      <span className="flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          {post.title}
                          {idx === 0 && fit.score > 0 && (
                            <Badge className="bg-gold text-gold-foreground">Best match</Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[11px]",
                              fit.score >= 60
                                ? "border-success/40 bg-success/10 text-success"
                                : fit.score >= 30
                                  ? "border-warning/40 bg-warning/10 text-warning-foreground"
                                  : "border-border bg-muted text-muted-foreground",
                            )}
                          >
                            {fit.score}% resume match
                          </Badge>
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {department} — {openSeats} seat(s) open — {salaryBand}
                        </span>
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          {fit.total > 0
                            ? `${fit.matched.length}/${fit.total} requirements matched (${fit.source})${
                                fit.notes.length > 0 ? ` · ${fit.notes.join(" · ")}` : ""
                              }`
                            : "No requirement entities configured for this job post yet."}
                        </span>
                      </span>
                    </label>
                  ),
                )}
                {visibleReferralCandidates.length === 0 && (
                  <p className="rounded-md border border-dashed border-border bg-muted/20 p-4 text-center text-sm text-muted-foreground">
                    {referralCandidates.length === 0
                      ? "There are no other open vacancies to refer this applicant to."
                      : `${referring.name}'s screening entities do not match any open vacancy. Tick "Show all open vacancies" below to pick one manually.`}
                  </p>
                )}
              </RadioGroup>

              {referralCandidates.length > matchingReferralCandidates.length && (
                <label className="flex shrink-0 cursor-pointer items-center gap-2 pt-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={showAllReferrals}
                    onChange={(e) => setShowAllReferrals(e.target.checked)}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  Show all open vacancies (
                  {referralCandidates.length - matchingReferralCandidates.length} with no matched
                  requirements)
                </label>
              )}

              <DialogFooter className="shrink-0 border-t border-border pt-4">
                <Button variant="outline" onClick={() => setReferring(null)}>
                  Cancel
                </Button>
                <Button disabled={!referTarget} onClick={() => confirmRefer(referTarget)}>
                  Confirm referral
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* INTERVIEW DIALOG — wider layout, comments on the right (On-site / non-Zoom path;
          Virtual-today uses the landscape Zoom room below instead) */}
      <Dialog open={!!evaluating && !zoomRoom} onOpenChange={(o) => !o && setEvaluating(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto overflow-x-hidden sm:max-w-4xl">
          {evaluating && (
            <>
              <DialogHeader className="min-w-0">
                <DialogTitle className="font-display text-2xl">Interview</DialogTitle>
                <DialogDescription
                  className="min-w-0 max-w-full break-words"
                  style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
                >
                  {evaluating.name} — {evaluating.position}
                </DialogDescription>
              </DialogHeader>
              {/* The on-site interview form — identical markup to the Zoom
                  room's scorecard (shared InterviewEvaluationForm). */}
              <InterviewEvaluationForm
                criteria={assessmentCriteria}
                assessors={assessors}
                assessor={evalAssessor}
                onAssessorChange={setEvalAssessor}
                date={evalDateTime}
                onDateChange={setEvalDateTime}
                scores={evalScores}
                onScoreChange={(c, v) => setEvalScores((p) => ({ ...p, [c]: v }))}
                comments={evalComments}
                onCommentChange={(c, v) => setEvalComments((p) => ({ ...p, [c]: v }))}
                remarks={evalRemarks}
                onRemarksChange={setEvalRemarks}
                onRequestPassed={() =>
                  askConfirm({
                    title: "Mark this interview as Passed?",
                    description: `${evaluating.name}'s interview will be saved with a Passed verdict and the candidate will advance to the ${evalRound === "Final" ? "final evaluation" : "assessment test"} stage.`,
                    confirmLabel: "Yes, mark Passed",
                    onConfirm: () => saveAssessment("Passed"),
                  })
                }
                onRequestFailed={() =>
                  askConfirm({
                    title: "Mark this interview as Failed?",
                    description: `${evaluating.name}'s interview will be saved with a Failed verdict. Reject now to start the ${cooldownDays}-day re-apply cooldown, or allow a retake to keep the pipeline open.`,
                    confirmLabel: "Reject & start cooldown",
                    destructive: true,
                    onConfirm: async () => {
                      await saveAssessment("Failed");
                      // The save already moved the stage to Rejected, which is
                      // itself a locked stage — force the rejection record.
                      await reject(evaluating, { force: true });
                      toast.warning(
                        `Re-apply cooldown started — ${evaluating.name} may re-apply after ${cooldownDays} day(s).`,
                      );
                    },
                  })
                }
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ZOOM INTERVIEW ROOM — the applicant's face and the scorecard are the
          only two things on screen. Invitation links and the transcript live
          behind collapsible drawers so nothing competes with the call.
          Opens from "Start Zoom Interview" for Virtual interviews inside
          their slot window. */}
      <Dialog open={!!zoomRoom} onOpenChange={(o) => !o && requestCloseZoomRoom()}>
        <DialogContent
          className="flex max-h-[94vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl lg:h-[var(--zoom-room-h)] lg:max-w-[92vw] xl:max-w-[min(1600px,92vw)]"
          style={
            {
              // Size the room so the video stage lands on a true 16:9 —
              // otherwise the tall pane letterboxes the meeting into a
              // small strip with dead black bands. 66px covers the header
              // row; the scorecard column (clamped so it never starves
              // the video) plus the dialog border is what the video pane
              // has left over.
              "--zoom-room-h":
                "calc(66px + min(calc((min(1600px, 92vw) - clamp(400px, 36vw, 520px) - 2px) * 0.5625), calc(94vh - 66px)))",
            } as CSSProperties
          }
        >
          {zoomRoom && (
            <>
              {/* Compact header — identity on the left, actions on the right. */}
              <DialogHeader className="min-w-0 flex-row items-center justify-between gap-3 space-y-0 border-b border-border px-5 py-3 pr-12">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                    {zoomRoom.applicant.name
                      .split(" ")
                      .map((w) => w[0])
                      .filter(Boolean)
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div className="min-w-0">
                    <DialogTitle className="truncate font-display text-xl">
                      {zoomRoom.applicant.name}
                    </DialogTitle>
                    <DialogDescription className="min-w-0 truncate text-xs">
                      {zoomRoom.applicant.position} · {zoomRoom.interview.time} · Virtual ·{" "}
                      {currentStaffName || zoomRoom.interview.interviewer || "You"}
                    </DialogDescription>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="hidden items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success sm:flex">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
                    </span>
                    Live
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setZoomInviteOpen((v) => !v)}
                    aria-expanded={zoomInviteOpen}
                  >
                    <Link2 className="mr-1.5 h-3.5 w-3.5" /> Invite
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setZoomNotesOpen((v) => !v)}
                    aria-expanded={zoomNotesOpen}
                  >
                    <FileText className="mr-1.5 h-3.5 w-3.5" /> Notes
                    {zoomNotes.trim().length > 0 && zoomNotes === zoomNotesSaved && (
                      <span
                        className="ml-1.5 rounded-full bg-primary-strong px-1.5 text-[11px] font-bold text-primary-foreground"
                        title="Notes saved"
                      >
                        ✓
                      </span>
                    )}
                    {zoomNotes.trim().length > 0 && zoomNotes !== zoomNotesSaved && (
                      <span
                        className="ml-1.5 rounded-full bg-gold px-1.5 text-[11px] font-bold text-primary-foreground"
                        title="Unsaved notes"
                      >
                        !
                      </span>
                    )}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={requestCloseZoomRoom}>
                    <PhoneOff className="mr-1.5 h-3.5 w-3.5" /> Leave
                  </Button>
                </div>
              </DialogHeader>

              {/* Body — video stage + scorecard side by side, both panes
                  scroll independently so the dialog itself never scrolls. */}
              <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_clamp(400px,36vw,520px)]">
                {/* LEFT — the meeting fills the pane edge to edge. */}
                <div className="order-1 flex min-h-0 flex-col bg-black">
                  <div className="relative flex min-h-[300px] flex-1 items-center justify-center">
                    {/* REAL embedded Zoom meeting, chromeless: no card, gray
                        header, or border — just the meeting filling the pane.
                        Falls back to local camera preview + Join link when
                        SDK keys are missing. */}
                    <div className="relative aspect-video w-full max-h-full">
                      <ZoomEmbeddedMeeting
                        ref={zoomEmbedRef}
                        // A reschedule mints a new meeting; remount so the
                        // previous iframe leaves that room before the new one
                        // is joined (otherwise two accounts/rooms collide).
                        key={`${zoomRoom.interview.dbId ?? "draft"}:${
                          zoomRoom.interview.zoomMeetingId ?? "no-meeting"
                        }`}
                        interviewDbId={zoomRoom.interview.dbId ?? null}
                        joinUrl={zoomRoom.interview.zoomJoinUrl ?? null}
                        userName={
                          currentStaffName ||
                          zoomRoom.interview.interviewer ||
                          zoomRoom.applicant.name
                        }
                        onStateChange={handleZoomEmbedState}
                        onChatMessage={handleZoomChatMessage}
                        onChatHistory={handleZoomChatHistory}
                        onChatError={(m) => setZoomChatError(m)}
                        onNotice={(m) => toast.error(m)}
                        onSelfState={handleZoomSelfState}
                        fill
                      />
                    </div>
                    {zoomEmbed.status === "fallback" && (
                      <video
                        ref={attachZoomPreview}
                        muted
                        playsInline
                        className="h-full w-full bg-black object-cover"
                      />
                    )}
                  </div>

                  {/* Call controls — mic / speaker / camera / chat stay one
                      tap away even when the embedded meeting's own toolbar
                      crops in a short window (or the SDK is in fallback).
                      Live meetings drive the Zoom SDK; the fallback preview
                      toggles the local camera directly. */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-background px-4 py-2.5">
                    <Button
                      size="sm"
                      variant={zoomMicOn ? "outline" : "destructive"}
                      onClick={toggleZoomMic}
                      title={zoomMicOn ? "Mute your microphone" : "Unmute your microphone"}
                    >
                      {zoomMicOn ? (
                        <Mic className="h-3.5 w-3.5" />
                      ) : (
                        <MicOff className="h-3.5 w-3.5" />
                      )}
                      {zoomMicOn ? "Mute" : "Unmute"}
                    </Button>
                    <Button
                      size="sm"
                      variant={zoomCamOn ? "outline" : "destructive"}
                      onClick={toggleZoomCam}
                      title={zoomCamOn ? "Stop your camera" : "Start your camera (video preview)"}
                    >
                      {zoomCamOn ? (
                        <Video className="h-3.5 w-3.5" />
                      ) : (
                        <VideoOff className="h-3.5 w-3.5" />
                      )}
                      {zoomCamOn ? "Stop video" : "Start video"}
                    </Button>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button size="sm" variant="outline" title="Speaker & audio settings">
                          <Volume2 className="h-3.5 w-3.5" /> Speaker
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-72 space-y-2.5 p-3 text-xs">
                        <p className="font-semibold text-foreground">Speaker & microphone</p>
                        <p className="text-muted-foreground">
                          Zoom plays meeting audio through your system's current speaker. Play a
                          test tone to check it, or open the meeting's audio menu to switch
                          microphone or speaker.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" onClick={playZoomSpeakerTest}>
                            <Volume2 className="mr-1.5 h-3.5 w-3.5" /> Test speaker
                          </Button>
                          <Button
                            size="sm"
                            onClick={openZoomAudioSettings}
                            disabled={zoomEmbed.status !== "live"}
                          >
                            <Sliders className="mr-1.5 h-3.5 w-3.5" /> Zoom audio settings
                          </Button>
                        </div>
                      </PopoverContent>
                    </Popover>
                    <Button
                      size="sm"
                      variant={zoomChatOpen ? "secondary" : "outline"}
                      onClick={toggleZoomChat}
                      className="ml-auto"
                      title="Meeting chat"
                      aria-expanded={zoomChatOpen}
                    >
                      <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Chat
                      {zoomChatUnread > 0 && (
                        <span className="ml-1.5 rounded-full bg-primary-strong px-1.5 text-[11px] font-bold text-primary-foreground">
                          {zoomChatUnread > 9 ? "9+" : zoomChatUnread}
                        </span>
                      )}
                    </Button>
                  </div>

                  {/* Chat drawer — transcript + composer bridged to the
                      embedded Zoom meeting chat (sendChat / chat-on-message),
                      with a rolling history buffer so nothing is lost when
                      the drawer is closed. */}
                  {zoomChatOpen && (
                    <div className="flex max-h-[38vh] min-h-0 shrink-0 flex-col border-t border-border bg-background">
                      <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-2">
                        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <MessageSquare className="h-3.5 w-3.5" /> Meeting chat
                          {zoomChatMessages.length > 0 && (
                            <span className="font-normal normal-case tracking-normal">
                              · {zoomChatMessages.length}
                            </span>
                          )}
                        </p>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2"
                          onClick={() => setZoomChatOpen(false)}
                          aria-label="Close chat"
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      {zoomEmbed.status !== "live" ? (
                        <p className="px-4 py-3 text-xs text-muted-foreground">
                          Chat turns on once the embedded Zoom meeting is connected — the applicant
                          can also use the Join link above.
                        </p>
                      ) : (
                        <>
                          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
                            {zoomChatMessages.length === 0 && (
                              <p className="text-xs text-muted-foreground">
                                No messages yet — say hello to the applicant.
                              </p>
                            )}
                            {zoomChatMessages.map((m) => (
                              <div
                                key={m.id}
                                className={
                                  "flex flex-col " + (m.self ? "items-end" : "items-start")
                                }
                              >
                                <div
                                  className={
                                    "max-w-[85%] rounded-lg px-2.5 py-1.5 text-xs " +
                                    (m.self
                                      ? "bg-primary-strong text-primary-foreground"
                                      : "bg-muted text-foreground")
                                  }
                                >
                                  {!m.self && (
                                    <p className="mb-0.5 text-[11px] font-semibold text-muted-foreground">
                                      {m.sender}
                                    </p>
                                  )}
                                  <p className="whitespace-pre-wrap break-words">{m.text}</p>
                                </div>
                                <span className="mt-0.5 text-[10px] text-muted-foreground">
                                  {new Date(m.time).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </div>
                            ))}
                          </div>
                          {zoomChatError && (
                            <p className="px-4 pb-1 text-[11px] text-destructive">
                              {zoomChatError}
                            </p>
                          )}
                          <div className="flex items-center gap-2 border-t border-border px-4 py-2">
                            <Input
                              value={zoomChatDraft}
                              onChange={(e) => setZoomChatDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                  e.preventDefault();
                                  sendZoomChatMessage();
                                }
                              }}
                              placeholder="Message the meeting…"
                              className="h-8 text-xs"
                              aria-label="Meeting chat message"
                            />
                            <Button
                              size="sm"
                              onClick={sendZoomChatMessage}
                              disabled={zoomChatDraft.trim() === ""}
                            >
                              <Send className="mr-1.5 h-3.5 w-3.5" /> Send
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Invitation drawer — the applicant already has this by
                      email, so it stays collapsed until someone asks. */}
                  {zoomInviteOpen && (
                    <div className="shrink-0 space-y-2 border-t border-border bg-background px-4 py-3 text-xs">
                      <p className="font-semibold text-foreground">
                        Zoom meeting — also emailed to {zoomRoom.applicant.name}
                      </p>
                      {zoomRoom.interview.zoomJoinUrl ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="shrink-0 font-medium text-foreground">Join:</span>
                          <a
                            href={zoomRoom.interview.zoomJoinUrl}
                            target="_blank"
                            rel="noreferrer"
                            title={zoomRoom.interview.zoomJoinUrl}
                            className="min-w-0 flex-1 break-all text-primary underline underline-offset-2"
                          >
                            {zoomRoom.interview.zoomJoinUrl}
                          </a>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 shrink-0 px-2"
                            aria-label="Copy join link"
                            onClick={() =>
                              copyZoomText(zoomRoom.interview.zoomJoinUrl ?? "", "Join link")
                            }
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" asChild className="h-7 shrink-0 px-2">
                            <a
                              href={zoomRoom.interview.zoomJoinUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="mr-1 h-3 w-3" /> Open in Zoom
                            </a>
                          </Button>
                        </div>
                      ) : (
                        <p className="text-muted-foreground">
                          Join link generates on booking — reschedule to Virtual to regenerate.
                        </p>
                      )}
                      {zoomRoom.interview.zoomContinueUrl && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="shrink-0 font-medium text-foreground">Continue:</span>
                          <a
                            href={zoomRoom.interview.zoomContinueUrl}
                            target="_blank"
                            rel="noreferrer"
                            title={zoomRoom.interview.zoomContinueUrl}
                            className="min-w-0 flex-1 break-all text-primary underline underline-offset-2"
                          >
                            {zoomRoom.interview.zoomContinueUrl}
                          </a>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 shrink-0 px-2"
                            aria-label="Copy continue link"
                            onClick={() =>
                              copyZoomText(
                                zoomRoom.interview.zoomContinueUrl ?? "",
                                "Continue link",
                              )
                            }
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                      {zoomRoom.interview.zoomPassword && (
                        <p className="flex flex-wrap items-center gap-2 text-foreground">
                          <span className="font-medium">Password:</span>
                          <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-foreground">
                            {zoomRoom.interview.zoomPassword}
                          </code>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5"
                            aria-label="Copy password"
                            onClick={() =>
                              copyZoomText(zoomRoom.interview.zoomPassword ?? "", "Password")
                            }
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* RIGHT — the interview form. Same component, same layout
                    and same controls as the on-site "Start Interview"
                    dialog, so scoring a candidate feels identical whether
                    they walked in or joined over Zoom. */}
                <div className="order-2 flex min-h-0 flex-col border-l border-border bg-background">
                  <div className="shrink-0 border-b border-border px-4 py-2">
                    <p className="font-display text-xl">Interview</p>
                    <p className="text-sm text-muted-foreground">
                      {zoomRoom.applicant.name} — {zoomRoom.applicant.position}
                    </p>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
                    <InterviewEvaluationForm
                      criteria={assessmentCriteria}
                      assessors={assessors}
                      assessor={evalAssessor}
                      onAssessorChange={setEvalAssessor}
                      date={evalDateTime}
                      onDateChange={setEvalDateTime}
                      scores={evalScores}
                      onScoreChange={(c, v) => setEvalScores((p) => ({ ...p, [c]: v }))}
                      comments={evalComments}
                      onCommentChange={(c, v) => setEvalComments((p) => ({ ...p, [c]: v }))}
                      remarks={evalRemarks}
                      onRemarksChange={setEvalRemarks}
                      onRequestPassed={() =>
                        askConfirm({
                          title: "Mark this interview as Passed?",
                          description: `${zoomRoom.applicant.name}'s interview will be saved with a Passed verdict and the candidate will advance to the ${evalRound === "Final" ? "final evaluation" : "assessment test"} stage.`,
                          confirmLabel: "Yes, mark Passed",
                          onConfirm: () => saveAssessment("Passed"),
                        })
                      }
                      onRequestFailed={() =>
                        askConfirm({
                          title: "Mark this interview as Failed?",
                          description: `${zoomRoom.applicant.name}'s interview will be saved with a Failed verdict.`,
                          confirmLabel: "Yes, mark Failed",
                          destructive: true,
                          onConfirm: () => saveAssessment("Failed"),
                        })
                      }
                      stickyFooter
                    />
                  </div>
                </div>
              </div>

              {/* NOTES drawer — interviewer notes saved to the interview record.
                  Capped height with its own scroll so opening Notes never pushes
                  the video/scorecard out of the dialog (Image 1 fix). */}
              {zoomNotesOpen && (
                <div className="flex max-h-[42vh] shrink-0 flex-col border-t border-border bg-background">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <FileText className="h-3.5 w-3.5" /> Interview Notes
                      {zoomNotes.trim().length > 0 && (
                        <span className="font-normal normal-case tracking-normal">
                          · {zoomNotes.trim().length.toLocaleString()} chars
                        </span>
                      )}
                      {zoomNotes.trim().length > 0 && (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal",
                            zoomNotes === zoomNotesSaved
                              ? "bg-success/15 text-success"
                              : "bg-gold/20 text-gold-foreground",
                          )}
                          title={
                            zoomNotes === zoomNotesSaved
                              ? "These notes are saved to the interview record"
                              : "These notes have unsaved changes — click Save"
                          }
                        >
                          {zoomNotes === zoomNotesSaved ? "Saved" : "Unsaved"}
                        </span>
                      )}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant={zoomNotesSaving ? "outline" : "default"}
                        onClick={handleSaveZoomNotes}
                        disabled={zoomNotesSaving || zoomNotes.trim() === ""}
                      >
                        {zoomNotesSaving ? (
                          <>
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Saving…
                          </>
                        ) : (
                          <>
                            <Save className="mr-1.5 h-3.5 w-3.5" /> Save
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => copyZoomText(zoomNotes, "Interview notes")}
                        disabled={zoomNotes.trim() === ""}
                      >
                        <Copy className="mr-1 h-3 w-3" /> Copy
                      </Button>
                    </div>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    <Textarea
                      className="min-h-[180px] resize-y text-sm"
                      value={zoomNotes}
                      onChange={(e) => setZoomNotes(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                          e.preventDefault();
                          void handleSaveZoomNotes();
                        }
                      }}
                      placeholder="Type your interview notes here… (Ctrl+S to save)"
                      aria-label="Interview notes"
                    />
                    <p className="mt-2 text-xs text-muted-foreground">
                      Notes are saved to the interview record and reload next time you open this
                      room. Use <kbd className="px-1.5 py-0.5 rounded bg-muted border">Ctrl+S</kbd>{" "}
                      or click Save.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Leaving the Zoom room ends the meeting on the host side — the
          applicant is disconnected too — so confirm before closing. */}
      <AlertDialog open={zoomLeaveConfirm} onOpenChange={setZoomLeaveConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>End this Zoom interview?</AlertDialogTitle>
            <AlertDialogDescription>
              Leaving the meeting will <strong>end the Zoom interview for everyone</strong>,
              including {zoomRoom?.applicant.name ?? "the applicant"}. Any unsaved interview notes
              or scores will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay in meeting</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                void closeZoomRoom();
              }}
            >
              Leave &amp; end meeting
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ASSESSMENT TEST RUNNER — candidate-facing quiz (mock data, auto-checked) */}
      <Dialog
        open={!!testingTest}
        onOpenChange={(o) => {
          if (!o) closeAssessmentTest();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {testingTest &&
            (() => {
              const totalQ = testQuestionSet.length;
              const current = testQuestionSet[testStep]!;
              const answeredCount = testQuestionSet.filter(
                (_, idx) => testAnswers[idx] != null,
              ).length;
              const isLast = testStep === totalQ - 1;
              const allAnswered = answeredCount === totalQ;
              const mins = Math.floor(Math.max(0, testTimeLeft) / 60);
              const secs = Math.max(0, testTimeLeft) % 60;
              const timeLabel = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
              const progressPct = Math.round(((testStep + 1) / totalQ) * 100);
              return (
                <>
                  {/* Top bar: progress + timer */}
                  <div className="flex items-center gap-3">
                    <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-xs font-medium">
                      {testStep + 1}/{totalQ}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-success transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                    <span className="ml-auto flex shrink-0 items-center gap-1.5 text-sm font-semibold">
                      <Hourglass className="h-4 w-4" /> {timeLabel}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-muted-foreground">
                    {testingTest.name} — {testingTest.position} · {testTitle} · Passing{" "}
                    {testPassing}% · {answeredCount}/{totalQ} answered — auto-checked when all are
                    answered.
                  </p>

                  {/* Question */}
                  <div className="mt-4 space-y-2">
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      Question <Volume2 className="h-3.5 w-3.5" />
                    </p>
                    <h3 className="text-sm font-bold">{current.title}</h3>
                    <p className="text-sm leading-relaxed">{current.scenario}</p>
                    <p className="pt-1 text-xs text-muted-foreground">Select one</p>
                  </div>

                  {/* Options */}
                  <div className="mt-2 space-y-2.5">
                    {current.options.map((opt, optIdx) => {
                      const selected = testAnswers[testStep] === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => selectTestOption(testStep, optIdx)}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors",
                            selected
                              ? "border-primary bg-primary/5"
                              : "border-border hover:border-primary/50",
                          )}
                        >
                          <span
                            className={cn(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                              selected ? "border-primary" : "border-muted-foreground",
                            )}
                          >
                            {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
                          </span>
                          <span className="flex-1">{opt}</span>
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            Press {optIdx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => clearTestAnswer(testStep)}
                    className="mt-2 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    Clear answer
                  </button>

                  {/* Bottom bar */}
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <HelpCircle className="h-4 w-4" />
                      <span className="hidden sm:inline">Press 1–4 to select an answer</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={testStep === 0}
                        onClick={() => setTestStep((s) => Math.max(0, s - 1))}
                      >
                        <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Prev
                      </Button>
                      {!isLast ? (
                        <Button size="sm" onClick={() => setTestStep((s) => s + 1)}>
                          Next <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={!allAnswered}
                          title={
                            allAnswered
                              ? "Auto-check now"
                              : `Answer all questions first (${totalQ - answeredCount} remaining)`
                          }
                          onClick={() =>
                            askConfirm({
                              title: "Submit the assessment test?",
                              description: `${testingTest.name}'s answers will be auto-checked and the result recorded. Answers cannot be changed after this.`,
                              confirmLabel: "Yes, submit test",
                              onConfirm: () => saveAssessmentTest(),
                            })
                          }
                        >
                          Finish — auto-check <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  {!allAnswered && (
                    <p className="mt-2 text-right text-xs text-muted-foreground">
                      {totalQ - answeredCount} question(s) left — the test auto-checks once all are
                      answered.
                    </p>
                  )}
                </>
              );
            })()}
        </DialogContent>
      </Dialog>

      {/* PRACTICAL ASSESSMENT DIALOG — expanded, same layout as the Interview dialog */}
      <Dialog open={!!testingPractical} onOpenChange={(o) => !o && setTestingPractical(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto overflow-x-hidden sm:max-w-4xl">
          {testingPractical && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">Practical Assessment</DialogTitle>
                <DialogDescription>
                  {testingPractical.name} — {testingPractical.position}. Hands-on practical
                  assessment based on the position; the assessor records it as Passed or Failed.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                {/* Practical task — a fixed title for the position; HR does not
                    edit it, only the criteria scoring below is filled in. */}
                <div className="space-y-1.5">
                  <Label>Practical task</Label>
                  <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm font-medium">
                    {practicalTask}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Fixed title for this position — it cannot be changed.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>
                      Practical Assessment Assessor <span className="text-destructive">*</span>
                    </Label>
                    <Select value={practicalAssessor} onValueChange={setPracticalAssessor}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        {assessors.map((u) => (
                          <SelectItem key={u.system_user_id} value={String(u.system_user_id)}>
                            {u.full_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Date</Label>
                    <Input
                      type="date"
                      value={practicalDate}
                      onChange={(e) => setPracticalDate(e.target.value)}
                    />
                  </div>
                </div>

                {/* Practical criteria per position — same bordered 3-column
                    layout as the Interview dialog (criterion / rate / comments) */}
                <div className="overflow-hidden rounded-md border border-border">
                  <div className="grid grid-cols-1 gap-2 border-b border-border bg-muted/40 px-4 py-2 md:grid-cols-[1fr_130px_1fr] md:gap-4">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Criterion
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Rate
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Comments
                    </span>
                  </div>
                  {practicalCriteria.map((c, idx) => (
                    <div
                      key={idx}
                      className={
                        "grid grid-cols-1 gap-3 px-4 py-3 md:grid-cols-[1fr_130px_1fr] md:items-stretch md:gap-4" +
                        (idx > 0 ? " border-t border-border" : "")
                      }
                    >
                      <span className="flex text-sm font-medium md:items-center">
                        {c.criterion}
                      </span>
                      <Select
                        value={String(practicalScores[String(idx)] ?? 4)}
                        onValueChange={(v) =>
                          setPracticalScores((p) => ({ ...p, [String(idx)]: Number(v) }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[5, 4, 3, 2, 1].map((n) => (
                            <SelectItem key={n} value={String(n)}>
                              {n} / 5
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Textarea
                        rows={2}
                        className="min-h-[60px]"
                        value={practicalComments[String(idx)] ?? ""}
                        onChange={(e) =>
                          setPracticalComments((p) => ({
                            ...p,
                            [String(idx)]: e.target.value,
                          }))
                        }
                        placeholder={`Comments for ${c.criterion.toLowerCase()}—`}
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label>Overall Evaluation</Label>
                  <Textarea
                    rows={3}
                    value={practicalRemarks}
                    onChange={(e) => setPracticalRemarks(e.target.value)}
                    placeholder="Overall evaluation of the practical assessment"
                  />
                </div>

                <div className="rounded-md border border-border p-3">
                  <p className="text-xs font-semibold text-muted-foreground">Computed score</p>
                  <p className="font-display text-3xl font-semibold text-primary">
                    {(() => {
                      // Same 1-5 rating scale as the interview — percentage of
                      // the maximum (criteria count × 5).
                      const count = practicalCriteria.length || 1;
                      const earned = practicalCriteria.reduce(
                        (t, _, idx) => t + (practicalScores[String(idx)] ?? 4),
                        0,
                      );
                      return Math.round((earned / (count * 5)) * 100);
                    })()}
                    %
                  </p>
                </div>
              </div>
              <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                <span className="text-xs font-semibold text-muted-foreground">
                  Assessor Verdict:
                </span>
                <Button
                  variant="outline"
                  className="border-success/40 text-success hover:bg-success/10 hover:text-success"
                  onClick={() =>
                    askConfirm({
                      title: "Mark the practical assessment as Passed?",
                      description: `${testingPractical.name}'s practical assessment will be saved with a Passed verdict.`,
                      confirmLabel: "Yes, mark Passed",
                      onConfirm: () => savePractical("Passed"),
                    })
                  }
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Passed
                </Button>
                <Button
                  variant="outline"
                  className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() =>
                    askConfirm({
                      title: "Mark the practical assessment as Failed?",
                      description: `${testingPractical.name}'s practical assessment will be saved with a Failed verdict.`,
                      confirmLabel: "Yes, mark Failed",
                      destructive: true,
                      onConfirm: () => savePractical("Failed"),
                    })
                  }
                >
                  <XCircle className="mr-1.5 h-4 w-4" /> Failed
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* FINAL EVALUATION DIALOG — 3-section layout like the Review Screening
          dialog: (1) candidate basics + system-calculated total score,
          (2) preview of every process result, (3) bottom split with the HR
          decision (Passed / Not Passed / Recommend) on the left and the
          applicant's offer reply (Accept / Decline) on the right. */}
      <Dialog open={!!finalizing} onOpenChange={(o) => !o && setFinalizing(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto overflow-x-hidden sm:max-w-7xl">
          {finalizing && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">Final Evaluation</DialogTitle>
                <DialogDescription>
                  {finalizing.name} — {finalizing.position}. The total score is calculated from the
                  completed processes; HR makes the final decision and records the applicant's
                  reply.
                </DialogDescription>
              </DialogHeader>

              {(() => {
                const snap = finalSnapshotFor(finalizing);
                const preview = finalPreview;
                const practicalRequired = preview?.practical_required ?? snap.practicalRequired;
                const assessmentRequired =
                  (preview as any)?.assessment_required ?? snap.assessmentRequired ?? true;
                const finalInterviewRequired =
                  preview?.final_interview_required ?? snap.finalInterviewRequired ?? false;
                const screening = preview?.scores.screening_score ?? snap.screeningScore;
                const interview = preview?.scores.interview_score ?? snap.interviewScore;
                const finalInterviewScore = finalInterviewRequired
                  ? (preview?.scores.final_interview_score ?? snap.finalInterviewScore ?? null)
                  : null;
                const assessment = assessmentRequired
                  ? (preview?.scores.assessment_test_score ?? snap.testScore)
                  : null;
                const practical = preview
                  ? preview.scores.practical_test_score
                  : snap.practicalScore;
                const interviewResult =
                  (preview?.scores.interview_result as PassFail | null | undefined) ??
                  snap.interviewResult ??
                  null;
                const finalInterviewResult = finalInterviewRequired
                  ? ((preview?.scores.final_interview_result as PassFail | null | undefined) ??
                    snap.finalInterviewResult ??
                    null)
                  : null;
                const assessmentResult =
                  (preview?.scores.assessment_test_result as PassFail | null | undefined) ??
                  snap.testResult ??
                  null;
                const practicalResult = preview
                  ? ((preview.scores.practical_test_result as PassFail | null | undefined) ?? null)
                  : (snap.practicalResult ?? null);
                const overall = preview?.overall_score_rounded ?? preview?.overall_score ?? null;
                const breakdown =
                  (preview?.score_breakdown as FinalScoreBreakdownItem[] | undefined) ?? null;
                const reqs = preview?.requirements ?? null;
                const interviewOk = reqs
                  ? reqs.interview_passed
                  : snap.interviewResult === "Passed";
                const finalInterviewOk = finalInterviewRequired
                  ? reqs?.final_interview_passed != null
                    ? Boolean(reqs.final_interview_passed)
                    : finalInterviewResult === "Passed"
                  : true;
                const assessmentOk = reqs ? reqs.assessment_passed : snap.testResult === "Passed";
                const practicalOk = reqs
                  ? reqs.practical === "passed"
                  : practicalRequired
                    ? snap.practicalResult === "Passed"
                    : true;
                const statusBadge = (ok: boolean, label: string) => (
                  <Badge
                    variant="outline"
                    className={
                      ok
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-destructive/40 bg-destructive/10 text-destructive"
                    }
                  >
                    {label}
                  </Badge>
                );
                return (
                  <div className="space-y-3">
                    {/* 1 · Candidate basics + system-calculated total score */}
                    {finalEvalTopSection({
                      applicant: finalizing,
                      overallScore: overall,
                      breakdown,
                      loading: finalPreviewLoading,
                      screeningScore: screening,
                      screeningApplicable: preview?.screening_applicable ?? true,
                      interviewScore: interview,
                      finalInterviewRequired,
                      finalInterviewScore,
                      assessmentScore: assessment,
                      assessmentRequired,
                      practicalScore: practical,
                      practicalRequired,
                    })}

                    {/* 2 · Preview of every process result */}
                    {finalEvalProcessPreview({
                      applicant: finalizing,
                      screeningScore: screening,
                      screeningStatus: preview?.scores.screening_status ?? snap.screeningStatus,
                      screeningApplicable: preview?.screening_applicable ?? true,
                      interviewScore: interview,
                      interviewResult,
                      finalInterviewRequired,
                      finalInterviewScore,
                      finalInterviewResult,
                      assessmentRequired,
                      assessmentScore: assessment,
                      assessmentResult,
                      practicalRequired,
                      practicalScore: practical,
                      practicalResult,
                    })}

                    {/* Offer state — updates after a Passed / Recommend decision */}
                    {finalEvalOfferBanner(finalizing, null)}

                    {/* 3 · Bottom split — HR decision (left) / applicant reply (right) */}
                    <div className="space-y-3 rounded-lg border border-border/70 bg-card p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-muted-foreground">
                          Decision &amp; response
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {statusBadge(
                            interviewOk,
                            `${finalInterviewRequired ? "Initial Interview" : "Interview"} ${interviewOk ? "Passed" : "Not Passed"}`,
                          )}
                          {finalInterviewRequired &&
                            statusBadge(
                              finalInterviewOk,
                              `Final Interview ${finalInterviewOk ? "Passed" : "Not Passed"}`,
                            )}
                          {assessmentRequired ? (
                            statusBadge(
                              assessmentOk,
                              `Assessment Test ${assessmentOk ? "Passed" : "Not Passed"}`,
                            )
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-border text-muted-foreground"
                            >
                              Assessment Test Not Required
                            </Badge>
                          )}
                          {practicalRequired ? (
                            statusBadge(
                              practicalOk,
                              `Practical Test ${practicalOk ? "Passed" : "Not Passed"}`,
                            )
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-border text-muted-foreground"
                            >
                              Practical Test Not Required
                            </Badge>
                          )}
                        </div>
                      </div>
                      {preview && !preview.calculation_complete && (
                        <p className="text-xs text-destructive">
                          Scores incomplete — the total score cannot be calculated yet.
                        </p>
                      )}
                      {preview && preview.blocking_verification_issues > 0 && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                            <span>
                              {preview.blocking_verification_issues} document verification
                              discrepanc
                              {preview.blocking_verification_issues === 1 ? "y" : "ies"} detected
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                            You can resolve this in Supporting Documents (via Manual Override) or
                            proceed to recommend for hire by acknowledging the warning.
                          </p>
                        </div>
                      )}
                      <div className="grid gap-3 rounded-lg border border-border/70 bg-muted/20 p-3 md:grid-cols-[minmax(0,240px)_minmax(0,170px)_minmax(0,1fr)]">
                        <div className="space-y-1.5">
                          <Label>
                            Evaluated by <span className="text-destructive">*</span>
                          </Label>
                          <Select value={finalAssessor} onValueChange={setFinalAssessor}>
                            <SelectTrigger>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              {assessors.map((u) => (
                                <SelectItem key={u.system_user_id} value={String(u.system_user_id)}>
                                  {u.full_name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Date</Label>
                          <Input
                            type="date"
                            value={finalDate}
                            onChange={(e) => setFinalDate(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>
                            Evaluator Remarks <span className="text-destructive">*</span>{" "}
                            <span className="text-xs font-normal text-muted-foreground">
                              (required for Not Passed)
                            </span>
                          </Label>
                          <Textarea
                            rows={2}
                            value={finalRemarks}
                            onChange={(e) => setFinalRemarks(e.target.value)}
                            placeholder="Summary of the whole process — reason for the decision…"
                          />
                        </div>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-border/70 p-3">
                          {finalEvalDecisionActions()}
                        </div>
                        <div className="rounded-lg border border-border/70 p-3">
                          {finalEvalResponseActions(finalizing, false)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <DialogFooter className="flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-end">
                <Button variant="outline" onClick={() => setFinalizing(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* VIEW FINAL EVALUATION DIALOG — the same 3-section Final Evaluation
          layout in review mode: the recorded decision on the left, the
          applicant's offer reply (Accept / Decline applicant) on the right. */}
      <Dialog open={!!viewingFinal} onOpenChange={(o) => !o && setViewingFinal(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto overflow-x-hidden sm:max-w-7xl">
          {viewingFinal &&
            (() => {
              const row = viewingFinal;
              const linked = rows.find((x) => x.id === row.applicantId);
              const a: Applicant =
                linked ??
                ({
                  id: row.applicantId,
                  name: row.name,
                  position: row.position,
                  status: "fit",
                  stage: "Final Evaluation",
                  email: "",
                  phone: "",
                  appliedAt: "",
                  score: 0,
                  source: "Online Portal",
                  entities: [],
                  breakdown: [],
                  flags: [],
                  summary: "",
                  jobId: "",
                } as Applicant);
              const assessmentRequired = requiresAssessment(a.position, a.requiresAssessment);
              const finalInterviewRequired =
                row.finalInterviewRequired ??
                requiresFinalInterview(a.position, a.requiresFinalInterview);
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="font-display text-2xl">Final Evaluation</DialogTitle>
                    <DialogDescription>
                      {row.name} — {row.position} · evaluated {row.date}
                      {row.evaluatedBy ? ` by ${row.evaluatedBy}` : ""}. The recorded decision
                      is locked; the applicant's offer reply is recorded on the right.
                    </DialogDescription>
                  </DialogHeader>

                  {/* 1 · Candidate basics + system-calculated total score */}
                  {finalEvalTopSection({
                    applicant: a,
                    overallScore: row.overallScoreRounded ?? row.overallScore ?? null,
                    breakdown: row.scoreBreakdown ?? null,
                    screeningScore: row.screeningScore,
                    screeningApplicable:
                      row.scoreBreakdown?.find((b) => b.key === "screening")?.applied ?? true,
                    interviewScore: row.interviewScore,
                    finalInterviewRequired,
                    finalInterviewScore: row.finalInterviewScore ?? null,
                    assessmentScore: row.assessmentTestScore,
                    assessmentRequired,
                    practicalScore: row.practicalTestScore,
                    practicalRequired: row.practicalRequired,
                  })}

                  {/* 2 · Preview of every process result */}
                  {finalEvalProcessPreview({
                    applicant: a,
                    screeningScore: row.screeningScore,
                    screeningStatus: row.screeningStatus,
                    screeningApplicable:
                      row.scoreBreakdown?.find((b) => b.key === "screening")?.applied ?? true,
                    interviewScore: row.interviewScore,
                    interviewResult: row.interviewResult ?? null,
                    finalInterviewRequired,
                    finalInterviewScore: row.finalInterviewScore ?? null,
                    finalInterviewResult: row.finalInterviewResult ?? null,
                    assessmentRequired,
                    assessmentScore: row.assessmentTestScore,
                    assessmentResult: row.assessmentTestResult ?? null,
                    practicalRequired: row.practicalRequired,
                    practicalScore: row.practicalTestScore,
                    practicalResult: row.practicalTestResult ?? null,
                    finalEvaluationRow: row,
                  })}

                  {/* Offer state — 7-day response window / recorded reply */}
                  {finalEvalOfferBanner(a, row.recommendation)}

                  {/* 3 · Bottom split — recorded decision (left) / reply (right) */}
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2 rounded-lg border border-border/70 bg-card p-3">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Recorded decision
                      </p>
                      <p
                        className={cn(
                          "font-display text-lg font-semibold",
                          row.recommendation === "Recommended for Hire"
                            ? "text-success"
                            : row.recommendation === "For Another Position"
                              ? "text-warning"
                              : "text-destructive",
                        )}
                      >
                        {row.recommendation}
                      </p>
                      {row.recommendation === "For Another Position" &&
                        row.recommendedPositionTitle && (
                          <p className="text-sm">
                            Recommended Position:{" "}
                            <span className="font-medium">{row.recommendedPositionTitle}</span>
                          </p>
                        )}
                      <p className="text-xs text-muted-foreground">
                        Evaluated by{" "}
                        {row.evaluatedBy ??
                          assessors.find(
                            (u) => String(u.system_user_id) === String(row.evaluatedById),
                          )?.full_name ??
                          "—"}{" "}
                        · {row.date}
                      </p>
                      {row.overallRemarks && (
                        <p className="text-sm text-muted-foreground">{row.overallRemarks}</p>
                      )}
                    </div>
                    <div className="rounded-lg border border-border/70 bg-card p-3">
                      {finalEvalResponseActions(a, true)}
                    </div>
                  </div>

                  <DialogFooter>
                    <Button variant="outline" onClick={() => setViewingFinal(null)}>
                      Close
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>

      {/* RECORD ACCEPTANCE — captures how the reply arrived + the start-of-work
          date that anchors New Hire Onboarding. */}
      <Dialog open={!!acceptOfferFor} onOpenChange={(o) => !o && setAcceptOfferFor(null)}>
        <DialogContent className="sm:max-w-md">
          {acceptOfferFor && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">Record acceptance</DialogTitle>
                <DialogDescription>
                  {acceptOfferFor.name} accepted the offer for {acceptOfferFor.position}. Record how
                  the reply arrived and the start-of-work date — it becomes the day-count anchor for
                  New Hire Onboarding ("Days of Work").
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>
                    Applicant replied via <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={offerResponseChannel}
                    onValueChange={(v) => setOfferResponseChannel(v as OfferResponseChannel)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Email, SMS, call or in person" />
                    </SelectTrigger>
                    <SelectContent>
                      {OFFER_RESPONSE_CHANNELS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Note (optional)</Label>
                  <Textarea
                    rows={2}
                    value={offerResponseNote}
                    onChange={(e) => setOfferResponseNote(e.target.value)}
                    placeholder="e.g. called the front desk on 19 Oct, 3:12 PM"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>
                    Start of work date <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="date"
                    value={acceptOfferDate}
                    onChange={(e) => setAcceptOfferDate(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setAcceptOfferFor(null)}
                  disabled={offerActionBusy}
                >
                  Cancel
                </Button>
                <Button
                  disabled={!acceptOfferDate || !offerResponseChannel || offerActionBusy}
                  onClick={() => {
                    if (!acceptOfferDate || !offerResponseChannel) return;
                    void acceptApplicantOffer(
                      acceptOfferFor,
                      acceptOfferDate,
                      offerResponseChannel,
                      offerResponseNote,
                    );
                  }}
                >
                  {offerActionBusy ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  )}
                  Record acceptance &amp; send to onboarding
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* RESOLVE DOCUMENT DISCREPANCY (HR OVERRIDE) */}
      <Dialog open={!!overrideDocFor} onOpenChange={(o) => !o && setOverrideDocFor(null)}>
        <DialogContent className="sm:max-w-md">
          {overrideDocFor && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-display text-xl">
                  <ShieldCheck className="h-5 w-5 text-primary" /> Resolve Document Discrepancy
                </DialogTitle>
                <DialogDescription>
                  Override the discrepancy for{" "}
                  <span className="font-medium text-foreground">
                    {overrideDocFor.title ||
                      overrideDocFor.original_name ||
                      `Document #${overrideDocFor.applicant_document_id}`}
                  </span>
                  . This changes the status to Verified and removes the blocking issue so the
                  applicant can be hired.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2">
                {overrideDocFor.verification_result?.summary && (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                    <span className="font-semibold">Detected Issue: </span>
                    {overrideDocFor.verification_result.summary}
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>HR Resolution Note / Justification (optional)</Label>
                  <Textarea
                    rows={3}
                    value={overrideDocReason}
                    onChange={(e) => setOverrideDocReason(e.target.value)}
                    placeholder="e.g. Confirmed employment dates directly with previous employer HR."
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setOverrideDocFor(null)}
                  disabled={overrideDocBusy}
                >
                  Cancel
                </Button>
                <Button
                  disabled={overrideDocBusy}
                  onClick={() =>
                    void overrideDocumentDiscrepancy(overrideDocFor, overrideDocReason)
                  }
                >
                  {overrideDocBusy ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  )}
                  Confirm &amp; Mark Verified
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* RECORD DECLINE — captures how the reply arrived before failing the
          candidate (no onboarding record is created). */}
      <Dialog open={!!declineOfferFor} onOpenChange={(o) => !o && setDeclineOfferFor(null)}>
        <DialogContent className="sm:max-w-md">
          {declineOfferFor && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">Record decline</DialogTitle>
                <DialogDescription>
                  {declineOfferFor.name} declined the offer. This records the applicant as Failed in
                  the Pipeline Overview — no onboarding record is created.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>
                    Applicant replied via <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={offerResponseChannel}
                    onValueChange={(v) => setOfferResponseChannel(v as OfferResponseChannel)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Email, SMS, call or in person" />
                    </SelectTrigger>
                    <SelectContent>
                      {OFFER_RESPONSE_CHANNELS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Note (optional)</Label>
                  <Textarea
                    rows={2}
                    value={offerResponseNote}
                    onChange={(e) => setOfferResponseNote(e.target.value)}
                    placeholder="e.g. emailed on 19 Oct asking for a later start"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setDeclineOfferFor(null)}
                  disabled={offerActionBusy}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={!offerResponseChannel || offerActionBusy}
                  onClick={() => {
                    if (!offerResponseChannel) return;
                    void declineApplicantOffer(
                      declineOfferFor,
                      offerResponseChannel,
                      offerResponseNote,
                    );
                  }}
                >
                  {offerActionBusy ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <XCircle className="mr-1.5 h-4 w-4" />
                  )}
                  Record decline
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* VIEW INTERVIEW RESULT DIALOG */}
      <FinalEvaluationFullResultDialog
        target={fullResultTarget}
        onClose={() => setFullResultTarget(null)}
      />

      <Dialog open={!!viewingInterview} onOpenChange={(o) => !o && setViewingInterview(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {viewingInterview && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">
                  Interview Result — {viewingInterview.name}
                </DialogTitle>
                <DialogDescription>
                  {viewingInterview.position} — interviewed {viewingInterview.date}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Total score</p>
                    <p className="font-display text-3xl font-semibold text-primary">
                      {viewingInterview.total}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={
                        viewingInterview.outcome === "Recommended"
                          ? "border-success/30 bg-success/15 text-success"
                          : viewingInterview.outcome === "Hold"
                            ? "border-warning/40 bg-warning/20 text-warning-foreground"
                            : "border-destructive/30 bg-destructive/10 text-destructive"
                      }
                    >
                      {viewingInterview.outcome}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        viewingInterview.result === "Passed"
                          ? "border-success/40 bg-success/10 text-success"
                          : "border-destructive/40 bg-destructive/10 text-destructive"
                      }
                    >
                      {viewingInterview.result}
                    </Badge>
                  </div>
                </div>
                <div className="overflow-hidden rounded-md border border-border">
                  <div className="grid grid-cols-1 gap-2 border-b border-border bg-muted/40 px-4 py-2 md:grid-cols-[1fr_80px_1fr] md:gap-4">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Category
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Rate
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Comments
                    </span>
                  </div>
                  {assessmentCriteria.map((c, idx) => (
                    <div
                      key={c}
                      className={
                        "grid grid-cols-1 gap-1 px-4 py-2.5 md:grid-cols-[1fr_80px_1fr] md:gap-4" +
                        (idx > 0 ? " border-t border-border" : "")
                      }
                    >
                      <span className="text-sm font-medium">{c}</span>
                      <span className="text-sm text-muted-foreground">
                        {viewingInterview.scores[c] != null
                          ? `${viewingInterview.scores[c]} / 5`
                          : "—"}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {viewingInterview.comments?.[c] || "—"}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs font-semibold text-muted-foreground">Overall Evaluation</p>
                  <p className="text-sm text-muted-foreground">{viewingInterview.remarks}</p>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingInterview(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* VIEW ASSESSMENT TEST RESULT DIALOG */}
      <Dialog
        open={!!viewingAssessmentTest}
        onOpenChange={(o) => !o && setViewingAssessmentTest(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          {viewingAssessmentTest && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">
                  Assessment Test Result — {viewingAssessmentTest.name}
                </DialogTitle>
                <DialogDescription>
                  {viewingAssessmentTest.title} — {viewingAssessmentTest.position} ·{" "}
                  {viewingAssessmentTest.date}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Score result</p>
                    <p className="font-display text-3xl font-semibold text-primary">
                      {viewingAssessmentTest.total}%
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Passing score: {viewingAssessmentTest.passing}% ·{" "}
                      {
                        viewingAssessmentTest.questions.filter(
                          (q, idx) => (viewingAssessmentTest.scores[String(idx)] ?? 0) >= q.points,
                        ).length
                      }
                      /{viewingAssessmentTest.questions.length} correct
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      viewingAssessmentTest.result === "Passed"
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-destructive/40 bg-destructive/10 text-destructive"
                    }
                  >
                    {viewingAssessmentTest.result}
                  </Badge>
                </div>
              </div>
              <DialogFooter className="sm:justify-between">
                <Button
                  variant="outline"
                  className="sm:mr-auto"
                  onClick={() => setViewingTestAnswers(viewingAssessmentTest)}
                >
                  <Eye className="mr-1.5 h-3.5 w-3.5" /> View Test & Answer
                </Button>
                <Button variant="outline" onClick={() => setViewingAssessmentTest(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* VIEW PRACTICAL RESULT DIALOG */}
      <Dialog open={!!viewingPractical} onOpenChange={(o) => !o && setViewingPractical(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {viewingPractical && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">
                  Practical Assessment Result — {viewingPractical.name}
                </DialogTitle>
                <DialogDescription>
                  {viewingPractical.position} — {viewingPractical.taskTitle} ·{" "}
                  {viewingPractical.date}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Computed score</p>
                    <p className="font-display text-3xl font-semibold text-primary">
                      {viewingPractical.total}%
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      viewingPractical.result === "Passed"
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-destructive/40 bg-destructive/10 text-destructive"
                    }
                  >
                    {viewingPractical.result}
                  </Badge>
                </div>
                {viewingPractical.assessor && (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium">Assessed by:</span>{" "}
                    {viewingPractical.assessor}
                  </p>
                )}
                <div className="overflow-hidden rounded-md border border-border">
                  <div className="grid grid-cols-[1fr_64px_1fr] gap-2 border-b border-border bg-muted/40 px-3 py-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Criterion
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Rate
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Comments
                    </span>
                  </div>
                  {viewingPractical.criteria.map((c, idx) => (
                    <div
                      key={idx}
                      className={
                        "grid grid-cols-[1fr_64px_1fr] gap-2 px-3 py-2.5" +
                        (idx > 0 ? " border-t border-border" : "")
                      }
                    >
                      <span className="min-w-0 text-sm font-medium">{c.criterion}</span>
                      <span className="text-sm text-muted-foreground">
                        {viewingPractical.scores[String(idx)] ?? 0} / {c.maxPoints}
                      </span>
                      <span className="min-w-0 break-words text-xs text-muted-foreground">
                        {c.comment || "—"}
                      </span>
                    </div>
                  ))}
                </div>
                {viewingPractical.remarks && (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium">Overall evaluation:</span>{" "}
                    {viewingPractical.remarks}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingPractical(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* TEST & ANSWERS REVIEW DIALOG */}
      <Dialog open={!!viewingTestAnswers} onOpenChange={(o) => !o && setViewingTestAnswers(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          {viewingTestAnswers &&
            (() => {
              const row = viewingTestAnswers;
              const picked = testAnswerMap[row.id] ?? {};
              return (
                <>
                  <DialogHeader>
                    <DialogTitle className="font-display text-2xl">
                      Test & Answers — {row.name}
                    </DialogTitle>
                    <DialogDescription>
                      {row.title} — {row.position} · {row.date} · {row.total}% ({row.result})
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-3">
                    {row.questions.map((q, idx) => {
                      const options = q.options ?? [];
                      const correctIndex = q.correct_index ?? -1;
                      return (
                        <div key={idx} className="rounded-md border border-border p-3">
                          <p className="text-sm font-semibold">
                            Q{idx + 1}. {q.title || q.question}
                          </p>
                          {q.scenario && (
                            <p className="mt-0.5 text-xs text-muted-foreground">{q.scenario}</p>
                          )}
                          {options.length > 0 && (
                            <div className="mt-2 space-y-1.5">
                              {options.map((opt, optIdx) => {
                                const isCorrect = optIdx === correctIndex;
                                const isPicked = picked[idx] === optIdx;
                                return (
                                  <div
                                    key={optIdx}
                                    className={cn(
                                      "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs",
                                      isCorrect
                                        ? "border-success/50 bg-success/10"
                                        : isPicked
                                          ? "border-destructive/50 bg-destructive/10"
                                          : "border-border",
                                    )}
                                  >
                                    <span className="flex-1">{opt}</span>
                                    {isCorrect && (
                                      <Badge
                                        variant="outline"
                                        className="border-success/40 bg-success/10 text-success"
                                      >
                                        Correct answer
                                      </Badge>
                                    )}
                                    {isPicked && !isCorrect && (
                                      <Badge
                                        variant="outline"
                                        className="border-destructive/40 bg-destructive/10 text-destructive"
                                      >
                                        Your answer
                                      </Badge>
                                    )}
                                    {isPicked && isCorrect && (
                                      <Badge
                                        variant="outline"
                                        className="border-success/40 bg-success/10 text-success"
                                      >
                                        Your answer
                                      </Badge>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {(row.scores[String(idx)] ?? 0) >= q.points ? (
                            <p className="mt-1.5 text-xs font-medium text-success">Correct</p>
                          ) : (
                            <p className="mt-1.5 text-xs font-medium text-destructive">Wrong</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setViewingTestAnswers(null)}>
                      Close
                    </Button>
                  </DialogFooter>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>
      {/* Function 2: Move to Specific Stage Dialog */}
      <Dialog
        open={!!moveToStageFor}
        onOpenChange={(open) => {
          if (!open) setMoveToStageFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightCircle className="h-5 w-5 text-primary" />
              Move to Specific Stage
            </DialogTitle>
            <DialogDescription>
              Administratively adjust {moveToStageFor?.name}&apos;s stage in the recruitment
              pipeline.
            </DialogDescription>
          </DialogHeader>

          {moveToStageFor?.stage === "Rejected" ? (
            <div className="space-y-4 py-2">
              <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <p className="font-semibold flex items-center gap-1.5">
                  <XCircle className="h-4 w-4" /> Applicant is currently Rejected
                </p>
                <p className="mt-1 text-muted-foreground">
                  Move to Stage is not permitted for rejected candidates. To reconsider or
                  re-evaluate this candidate, please use &quot;Reopen Application&quot;.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setMoveToStageFor(null)}>
                  Close
                </Button>
                <Button
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => {
                    const applicant = moveToStageFor;
                    setMoveToStageFor(null);
                    if (applicant) openReopen(applicant);
                  }}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Switch to Reopen Application
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-xs">
                <span className="text-muted-foreground">Current Stage:</span>
                <Badge variant="outline" className="font-semibold text-foreground">
                  {moveToStageFor?.stage}
                </Badge>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Target Stage</Label>
                <Select
                  value={moveToStageTarget}
                  onValueChange={(v) => setMoveToStageTarget(v as ReturnTargetStage)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select target stage" />
                  </SelectTrigger>
                  <SelectContent>
                    {RETURN_TARGET_STAGES.filter((s) => s.value !== "Offer").map((s) => {
                      const curIdx = APPLICANT_STAGE_ORDER[moveToStageFor?.stage ?? ""] ?? 0;
                      const tgtIdx = APPLICANT_STAGE_ORDER[s.value] ?? 0;
                      const relation =
                        s.value === moveToStageFor?.stage
                          ? " — current stage"
                          : tgtIdx < curIdx
                            ? " — rollback"
                            : " — advance";
                      return (
                        <SelectItem
                          key={s.value}
                          value={s.value}
                          disabled={s.value === moveToStageFor?.stage}
                        >
                          {s.label}
                          {relation}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              {(() => {
                const curIdx = APPLICANT_STAGE_ORDER[moveToStageFor?.stage ?? ""] ?? 0;
                const tgtIdx = APPLICANT_STAGE_ORDER[moveToStageTarget] ?? 0;

                if (tgtIdx < curIdx) {
                  return (
                    <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                      <p className="font-medium flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5" /> Rollback Notice:
                      </p>
                      <p className="mt-0.5">
                        Moving backward to <strong>{moveToStageTarget}</strong> will reset the
                        results recorded for that stage and every later stage, so the applicant
                        repeats the process cleanly.
                      </p>
                    </div>
                  );
                } else if (tgtIdx > curIdx) {
                  return (
                    <div className="rounded-md border border-blue-500/30 bg-blue-500/10 p-2.5 text-xs text-blue-800 dark:text-blue-200">
                      <p className="font-medium flex items-center gap-1">
                        <Info className="h-3.5 w-3.5" /> Advance Notice:
                      </p>
                      <p className="mt-0.5">
                        Moving forward to <strong>{moveToStageTarget}</strong> requires that all
                        prior stages (screening, interview, and test assessments) were completed and
                        passed.
                      </p>
                    </div>
                  );
                }
                return (
                  <div className="rounded-md border bg-muted/30 p-2.5 text-xs text-muted-foreground">
                    Candidate is already at {moveToStageTarget}. Choose a different target stage to
                    move.
                  </div>
                );
              })()}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reason for moving stage *</Label>
                <Textarea
                  rows={3}
                  placeholder="Explain why this applicant is being administratively moved..."
                  value={moveToStageReason}
                  onChange={(e) => setMoveToStageReason(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Minimum 5 characters. Logged in audit trail with Super Admin attribution.
                </p>
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={moveToStageBusy}
                  onClick={() => setMoveToStageFor(null)}
                >
                  Cancel
                </Button>
                <Button
                  disabled={
                    moveToStageBusy ||
                    moveToStageReason.trim().length < 5 ||
                    moveToStageTarget === moveToStageFor?.stage
                  }
                  onClick={() => void confirmMoveToStage()}
                >
                  {moveToStageBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Confirm Move
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Function 3: Reopen Application Dialog */}
      <Dialog
        open={!!reopenFor}
        onOpenChange={(open) => {
          if (!open) setReopenFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-emerald-600" />
              Reopen Application
            </DialogTitle>
            <DialogDescription>
              Reconsider {reopenFor?.name} ({reopenFor?.id}) by returning them to an eligible
              pipeline stage.
            </DialogDescription>
          </DialogHeader>

          {reopenFor?.isActiveBlocked ? (
            <div className="space-y-4 py-2">
              <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <p className="font-semibold flex items-center gap-1.5">
                  <Ban className="h-4 w-4" /> Applicant is Blocked
                </p>
                <p className="mt-1 text-muted-foreground">
                  This applicant has an active recruitment restriction. You must unblock them before
                  reopening their application.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setReopenFor(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs">
                <span className="text-muted-foreground">Rejected at:</span>
                <span className="font-semibold text-destructive flex items-center gap-1">
                  <XCircle className="h-3.5 w-3.5" />
                  {reopenFor?.rejectedAtStage || "Screening"}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Resume Application at Stage</Label>
                <Select
                  value={reopenTarget}
                  onValueChange={(v) => setReopenTarget(v as ReturnTargetStage)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select target stage" />
                  </SelectTrigger>
                  <SelectContent>
                    {(() => {
                      const allowed =
                        reopenFor?.allowedReturnStages && reopenFor.allowedReturnStages.length > 0
                          ? reopenFor.allowedReturnStages
                          : ["Screened", "Accepted"];
                      return RETURN_TARGET_STAGES.filter((s) => allowed.includes(s.value)).map(
                        (s) => (
                          <SelectItem key={s.value} value={s.value}>
                            {s.label}
                          </SelectItem>
                        ),
                      );
                    })()}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  The stage where the applicant failed is included so it can be retaken. Later
                  stages stay excluded until the applicant qualifies.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reason for Reopening *</Label>
                <Textarea
                  rows={3}
                  placeholder="Explain the justification for reconsidering this candidate..."
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Minimum 5 characters. Stamped in the audit log and lifts the 30-day cooldown.
                </p>
              </div>

              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />{" "}
                  Result history will be reset
                </p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px]">
                  <li>
                    The recorded result at the selected stage is deleted, including its score,
                    answers and assessment records.
                  </li>
                  <li>The applicant must retake that stage; no previous result carries over.</li>
                  <li>Later stages are cleared too, and the 30-day cooldown is lifted.</li>
                </ul>
              </div>

              <DialogFooter>
                <Button variant="outline" disabled={reopenBusy} onClick={() => setReopenFor(null)}>
                  Cancel
                </Button>
                <Button
                  className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  disabled={reopenBusy || reopenReason.trim().length < 5}
                  onClick={() => void confirmReopen()}
                >
                  {reopenBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Confirm Reopen
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Function 4: Correct Hiring Decision Dialog */}
      <Dialog
        open={!!correctHiringFor}
        onOpenChange={(open) => {
          if (!open) setCorrectHiringFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              Correct Hiring Decision
            </DialogTitle>
            <DialogDescription>
              Correct hiring outcome for {correctHiringFor?.name} ({correctHiringFor?.id}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Correction Reason Type</Label>
              <Select
                value={correctHiringType}
                onValueChange={(v) =>
                  setCorrectHiringType(v as "mistaken_hire" | "no_show" | "reneged")
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select reason type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no_show">
                    Candidate No-Show (Didn't attend start date)
                  </SelectItem>
                  <SelectItem value="reneged">Reneged Offer (Accepted then declined)</SelectItem>
                  <SelectItem value="mistaken_hire">
                    Mistaken Hire (Erroneously marked as hired)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Detailed Reason & Audit Notes *</Label>
              <Textarea
                rows={3}
                placeholder="Explain the background for correcting this hiring decision..."
                value={correctHiringReason}
                onChange={(e) => setCorrectHiringReason(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Minimum 5 characters. Reverts stage to Rejected and releases the job vacancy slot.
              </p>
            </div>
            <div className="flex items-center space-x-2 pt-1">
              <Checkbox
                id="apply-cooldown-check"
                checked={correctHiringCooldown}
                onCheckedChange={(c) => setCorrectHiringCooldown(!!c)}
              />
              <Label htmlFor="apply-cooldown-check" className="text-xs font-normal cursor-pointer">
                Apply standard 30-day re-apply cooldown waiting period
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={correctHiringBusy}
              onClick={() => setCorrectHiringFor(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={correctHiringBusy || correctHiringReason.trim().length < 5}
              onClick={() => void confirmCorrectHiring()}
            >
              {correctHiringBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Correct Decision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Function 5: Archive Applicant Dialog */}
      <Dialog
        open={!!archiveFor}
        onOpenChange={(open) => {
          if (!open) setArchiveFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Archive className="h-5 w-5 text-muted-foreground" />
              Archive Applicant
            </DialogTitle>
            <DialogDescription>
              Archive {archiveFor?.name} ({archiveFor?.id}) to hide from active pipeline views.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Archive Reason / Note (Optional)</Label>
              <Textarea
                rows={2}
                placeholder="Optional notes explaining why this applicant is being archived..."
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
              />
            </div>
            <div className="rounded-md border border-muted bg-muted/40 p-2.5 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Archive Details:</p>
              <p className="mt-0.5">
                Archived applicants do not appear in normal list views unless "Show archived &
                blocked" is toggled. No historical evaluations, test results, or documents are
                deleted.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={archiveBusy} onClick={() => setArchiveFor(null)}>
              Cancel
            </Button>
            <Button disabled={archiveBusy} onClick={() => void confirmArchive()}>
              {archiveBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Archive Applicant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Function 6: Restore Applicant Dialog */}
      <Dialog
        open={!!restoreFor}
        onOpenChange={(open) => {
          if (!open) setRestoreFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArchiveRestore className="h-5 w-5 text-emerald-600" />
              Restore Applicant
            </DialogTitle>
            <DialogDescription>
              Restore {restoreFor?.name} ({restoreFor?.id}) back to the active recruitment list.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Restore Note (Optional)</Label>
              <Textarea
                rows={2}
                placeholder="Optional notes for un-archiving this applicant..."
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={restoreBusy} onClick={() => setRestoreFor(null)}>
              Cancel
            </Button>
            <Button disabled={restoreBusy} onClick={() => void confirmRestore()}>
              {restoreBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Restore Applicant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Function 7: Block Applicant Dialog */}
      <Dialog
        open={!!blockFor}
        onOpenChange={(open) => {
          if (!open) setBlockFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ban className="h-5 w-5 text-destructive" />
              Block Applicant (Recruitment Restriction)
            </DialogTitle>
            <DialogDescription>
              Restrict {blockFor?.name} ({blockFor?.email}) from applying or participating in
              recruitment.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Restriction Scope</Label>
              <Select
                value={blockScope}
                onValueChange={(v) => setBlockScope(v as "all_jobs" | "specific_job")}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select restriction scope" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_jobs">All Positions (Universal Restriction)</SelectItem>
                  <SelectItem value="specific_job">
                    This Position Only ({blockFor?.position})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Expiration Date (Optional)</Label>
              <Input
                type="date"
                value={blockExpiresAt}
                onChange={(e) => setBlockExpiresAt(e.target.value)}
                placeholder="YYYY-MM-DD"
              />
              <p className="text-[11px] text-muted-foreground">
                Leave blank for an indefinite restriction until manually lifted.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Reason for Restriction *</Label>
              <Textarea
                rows={3}
                placeholder="Provide a justified reason for blocking this applicant (e.g. misconduct, fraudulent application)..."
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Minimum 5 characters. Rejection alone does not warrant blocking.
              </p>
            </div>
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
              <p className="font-semibold">Restriction Policy:</p>
              <p className="mt-0.5">
                Future applications matching this candidate (by email, phone, name, or address) will
                be blocked immediately upon submission.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={blockBusy} onClick={() => setBlockFor(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={blockBusy || blockReason.trim().length < 5}
              onClick={() => void confirmBlock()}
            >
              {blockBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Block Applicant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Function 8: Unblock Applicant Dialog */}
      <Dialog
        open={!!unblockFor}
        onOpenChange={(open) => {
          if (!open) setUnblockFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Lift Recruitment Restriction (Unblock)
            </DialogTitle>
            <DialogDescription>
              Remove recruitment restrictions for {unblockFor?.name} ({unblockFor?.email}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Reason for Lifting Restriction *</Label>
              <Textarea
                rows={3}
                placeholder="Explain why this restriction is being lifted..."
                value={unblockReason}
                onChange={(e) => setUnblockReason(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Minimum 5 characters. Restriction history is retained in audit logs.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={unblockBusy} onClick={() => setUnblockFor(null)}>
              Cancel
            </Button>
            <Button
              disabled={unblockBusy || unblockReason.trim().length < 5}
              onClick={() => void confirmUnblock()}
            >
              {unblockBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Lift Restriction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send Wage Offer Dialog */}
      <Dialog
        open={!!sendingOfferFor}
        onOpenChange={(open) => {
          if (!open) setSendingOfferFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" />
              Send Offer with Wage
            </DialogTitle>
            <DialogDescription>
              Send the offer email to {sendingOfferFor?.name} with a monthly wage amount.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {sendingOfferFor?.offerSalaryBand && (
              <div className="rounded-md border bg-muted/30 p-3 text-xs">
                <p className="font-semibold mb-1">Salary Band for {sendingOfferFor.position}</p>
                <p className="text-muted-foreground">
                  PHP {sendingOfferFor.offerSalaryBand.min.toLocaleString()} - PHP{" "}
                  {sendingOfferFor.offerSalaryBand.max.toLocaleString()} per month
                </p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Monthly Wage (PHP) *</Label>
              <Input
                type="number"
                placeholder="Enter monthly wage amount"
                value={offerSalary}
                onChange={(e) => setOfferSalary(e.target.value)}
                min="0"
                step="1000"
              />
              <p className="text-[11px] text-muted-foreground">
                Required. The monthly wage offered to the applicant.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Additional Details (Optional)</Label>
              <Textarea
                rows={3}
                placeholder="Any additional offer details or terms..."
                value={offerDetails}
                onChange={(e) => setOfferDetails(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={sendOfferBusy}
              onClick={() => setSendingOfferFor(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={sendOfferBusy || !offerSalary || Number(offerSalary) <= 0}
              onClick={async () => {
                if (!sendingOfferFor) return;
                setSendOfferBusy(true);
                const success = await sendOfferEmail(
                  sendingOfferFor,
                  Number(offerSalary),
                  offerDetails || undefined,
                );
                setSendOfferBusy(false);
                if (success) {
                  setSendingOfferFor(null);
                  syncAfterStageChange();
                }
              }}
            >
              {sendOfferBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Send Offer Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Counter Offer Dialog */}
      <Dialog
        open={!!recordingCounterFor}
        onOpenChange={(open) => {
          if (!open) setRecordingCounterFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-amber-600" />
              Record Counter-Offer
            </DialogTitle>
            <DialogDescription>
              Record a counter-offer from {recordingCounterFor?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {recordingCounterFor?.offerSalary && (
              <div className="rounded-md border bg-muted/30 p-3 text-xs">
                <p className="font-semibold mb-1">Current Offer</p>
                <p className="text-muted-foreground">
                  PHP {recordingCounterFor.offerSalary.toLocaleString()} per month
                </p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Counter Amount (PHP) *</Label>
              <Input
                type="number"
                placeholder="Enter counter-offer amount"
                value={counterAmount}
                onChange={(e) => setCounterAmount(e.target.value)}
                min="0"
                step="1000"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Note (Optional)</Label>
              <Textarea
                rows={3}
                placeholder="Any notes about this counter-offer..."
                value={counterNote}
                onChange={(e) => setCounterNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={recordCounterBusy}
              onClick={() => setRecordingCounterFor(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={recordCounterBusy || !counterAmount || Number(counterAmount) <= 0}
              onClick={async () => {
                if (!recordingCounterFor?.dbId) return;
                setRecordCounterBusy(true);
                try {
                  const saved = await applicantsApi.recordCounter(recordingCounterFor.dbId, {
                    amount: Number(counterAmount),
                    ...(counterNote ? { note: counterNote } : {}),
                  });
                  applyOfferResult(saved);
                  toast.success("Counter-offer recorded");
                  setRecordingCounterFor(null);
                  syncAfterStageChange();
                } catch (e: any) {
                  toast.error(e?.message || "Failed to record counter-offer");
                } finally {
                  setRecordCounterBusy(false);
                }
              }}
            >
              {recordCounterBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Record Counter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Decide Counter Offer Dialog */}
      <Dialog
        open={!!decidingCounterFor}
        onOpenChange={(open) => {
          if (!open) setDecidingCounterFor(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-primary" />
              Decide on Counter-Offer
            </DialogTitle>
            <DialogDescription>
              Accept or reject the counter-offer from {decidingCounterFor?.applicant.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {decidingCounterFor && (
              <div className="rounded-md border bg-muted/30 p-3 text-xs space-y-2">
                <div>
                  <p className="font-semibold">Counter Amount</p>
                  <p className="text-muted-foreground">
                    PHP {decidingCounterFor.negotiation.amount.toLocaleString()} per month
                  </p>
                </div>
                {decidingCounterFor.negotiation.note && (
                  <div>
                    <p className="font-semibold">Applicant Note</p>
                    <p className="text-muted-foreground">{decidingCounterFor.negotiation.note}</p>
                  </div>
                )}
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Decision Note (Optional)</Label>
              <Textarea
                rows={3}
                placeholder="Any notes about this decision..."
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={decideCounterBusy}
              onClick={() => setDecidingCounterFor(null)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={decideCounterBusy}
              onClick={async () => {
                if (!decidingCounterFor) return;
                setDecideCounterBusy(true);
                try {
                  const saved = await applicantsApi.decideCounter(
                    decidingCounterFor.applicant.dbId!,
                    decidingCounterFor.negotiation.offer_negotiation_id,
                    {
                      decision: "reject",
                      ...(decisionNote ? { note: decisionNote } : {}),
                    },
                  );
                  applyOfferResult(saved);
                  toast.success("Counter-offer rejected");
                  setDecidingCounterFor(null);
                  syncAfterStageChange();
                } catch (e: any) {
                  toast.error(e?.message || "Failed to reject counter-offer");
                } finally {
                  setDecideCounterBusy(false);
                }
              }}
            >
              {decideCounterBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Reject
            </Button>
            <Button
              disabled={decideCounterBusy}
              onClick={async () => {
                if (!decidingCounterFor) return;
                setDecideCounterBusy(true);
                try {
                  const saved = await applicantsApi.decideCounter(
                    decidingCounterFor.applicant.dbId!,
                    decidingCounterFor.negotiation.offer_negotiation_id,
                    {
                      decision: "accept",
                      ...(decisionNote ? { note: decisionNote } : {}),
                    },
                  );
                  applyOfferResult(saved);
                  toast.success("Counter-offer accepted! Wage updated.");
                  setDecidingCounterFor(null);
                  syncAfterStageChange();
                } catch (e: any) {
                  toast.error(e?.message || "Failed to accept counter-offer");
                } finally {
                  setDecideCounterBusy(false);
                }
              }}
            >
              {decideCounterBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Accept
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
