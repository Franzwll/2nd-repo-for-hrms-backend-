import {
  Award,
  Bot,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FolderOpen,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/**
 * One distinct icon per employee ESS page, matched to the admin module
 * header marks (Applicant Management, Recruitment Management, New Hire
 * Onboarding, Employee Records, ESS Management, User Management,
 * Audit Logs): solid filled silhouettes with small punched-out holes
 * (negative space) instead of plain outline or fully filled shapes.
 *
 * The lucide map below drives the small sidebar sub-items; the custom
 * filled marks drive the large page headers.
 */
export const essPageIcons = {
  attendance: CalendarClock,
  payroll: Wallet,
  performance: TrendingUp,
  documents: FolderOpen,
  feed: Award,
  request: ClipboardList,
  ai: Bot,
  onboarding: ClipboardCheck,
} satisfies Record<string, LucideIcon>;

export type EssPageIconKey = keyof typeof essPageIcons;

function AttendanceIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <rect x="7.3" y="2.4" width="1.9" height="4.4" rx="0.95" />
      <rect x="14.8" y="2.4" width="1.9" height="4.4" rx="0.95" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6 5h12a2.5 2.5 0 0 1 2.5 2.5v11.5a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 19V7.5A2.5 2.5 0 0 1 6 5Zm-.5 4.3h13v1.5h-13V9.3Zm9.8 2.6a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8Z"
      />
      <rect x="14.65" y="12.9" width="1.3" height="3" />
      <rect x="15.3" y="15.15" width="3" height="1.3" />
      <circle cx="15.3" cy="15.8" r="1.05" />
    </svg>
  );
}

function PayrollIcon() {
  // Filled Wallet artwork as supplied: solid body with flap slit hole
  // at top, stepped top-right corner, pocket tab with dot hole.
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <path d="M19 7V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h13a2 2 0 0 0 2-2v-2h-4a3 3 0 0 1 0-6h4V9a2 2 0 0 0-2-2ZM6 5h11v2H6a1 1 0 0 1 0-2Z" />
      <path d="M17 12a2 2 0 0 0 0 4h4v-4h-4Zm1 2.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Z" />
    </svg>
  );
}

function PerformanceIcon() {
  // Sidebar TrendingUp glyph at its native coordinates, drawn as a
  // thick solid band so it reads as a filled mark.
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <path
        d="m22 7-8.5 8.5-5-5L2 17"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16 7h6v6"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DocumentsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11 fill-current" aria-hidden="true">
      {/* Clean open folder back & tab — same construction as Employee Records */}
      <path d="M4 4a2 2 0 0 0-2 2v11.2l1.65-5.35A2.5 2.5 0 0 1 6.04 10H20V7.5a2 2 0 0 0-2-2h-6.76a2 2 0 0 1-1.42-.59l-.4-.4A2 2 0 0 0 8 4H4Z" />
      {/* Bold angled front flap */}
      <path d="M6.04 11.5a1 1 0 0 0-.96.71l-1.92 6.23A1.5 1.5 0 0 0 4.58 20.5h14.62a1.5 1.5 0 0 0 1.45-1.14l1.68-6.72A1 1 0 0 0 21.38 11.5H6.04Z" />
    </svg>
  );
}

function FeedIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <path d="M8.2 14.8 5.2 21.6l3.4-1.5 2.6 1.8.6-5.7-3.6-1.4Z" />
      <path d="M15.8 14.8l3 6.8-3.4-1.5-2.6 1.8-.6-5.7 3.6-1.4Z" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 3.6a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4Zm0 2.8 1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1 1-2.4Z"
      />
    </svg>
  );
}

function RequestIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M7.5 5h9a2 2 0 0 1 2 2v12.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm1 4.5h7v1.6h-7V9.5Zm0 3.5h7v1.6h-7V13Zm0 3.5h4.5v1.6H8.5v-1.6Z"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11 2.3h2a2 2 0 0 1 2 2v.2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2V4.3a2 2 0 0 1 2-2Zm-.2 1.1h2.4v1.2h-2.4V3.4Z"
      />
    </svg>
  );
}

function AiIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-.7 3h1.4v3h-1.4v-3Zm-8.7 7h1.4v4H2.6a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1Zm17.8 0h1.4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-1.4v-4ZM7.5 7.5h9A3.5 3.5 0 0 1 20 11v5a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16v-5a3.5 3.5 0 0 1 3.5-3.5ZM9 11.45a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7Zm6 0a1.35 1.35 0 1 0 0 2.7 1.35 1.35 0 0 0 0-2.7ZM9.6 16h4.8v1.6H9.6V16Z"
      />
    </svg>
  );
}

function OnboardingIcon() {
  // Filled version of the sidebar ClipboardCheck glyph at its native
  // proportions: full-width board, centered clip with slot hole, and a
  // small check punched out at the sidebar check's exact coordinates.
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6 5h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm3.64 8.36L11 14.72l3.36-3.36 1.28 1.28L11 17.28l-2.64-2.64 1.28-1.28Z"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10 2h4a2 2 0 0 1 2 2v.5a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm.6 1.3h2.8a.8.8 0 0 1 0 1.6h-2.8a.8.8 0 0 1 0-1.6Z"
      />
    </svg>
  );
}

/** Large solid page-header mark with punched holes, for the h-14 w-14 slot. */
export function EssPageHeaderIcon({ page }: { page: EssPageIconKey }) {
  switch (page) {
    case "attendance":
      return <AttendanceIcon />;
    case "payroll":
      return <PayrollIcon />;
    case "performance":
      return <PerformanceIcon />;
    case "documents":
      return <DocumentsIcon />;
    case "feed":
      return <FeedIcon />;
    case "request":
      return <RequestIcon />;
    case "ai":
      return <AiIcon />;
    case "onboarding":
      return <OnboardingIcon />;
  }
}
