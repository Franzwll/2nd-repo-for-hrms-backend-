import { Badge } from "@/components/ui/badge";

export function EssStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "Pending":
    case "Under Review":
    case "Processing":
      return (
        <Badge
          variant="outline"
          className="bg-amber-500/10 text-amber-600 border-amber-500/30 font-medium dark:bg-amber-400/10 dark:text-amber-400 dark:border-amber-400/20"
        >
          {status}
        </Badge>
      );
    case "Approved":
    case "Completed":
    case "Present":
      return (
        <Badge
          variant="outline"
          className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 font-medium dark:bg-emerald-400/10 dark:text-emerald-400 dark:border-emerald-400/20"
        >
          {status}
        </Badge>
      );
    case "For Dispatch":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          For Dispatch
        </Badge>
      );
    case "With Module":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          With Module
        </Badge>
      );
    case "For Release":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          For Release
        </Badge>
      );
    case "For Fulfillment":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          For Fulfillment
        </Badge>
      );
    case "Cancelled":
      return (
        <Badge
          variant="outline"
          className="bg-slate-500/10 text-slate-600 border-slate-500/30 font-medium dark:bg-slate-400/10 dark:text-slate-400 dark:border-slate-400/20"
        >
          Cancelled
        </Badge>
      );
    case "Available":
    case "Released":
    case "Assigned":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          {status}
        </Badge>
      );
    case "Verified":
    case "Verified & Active":
      return (
        <Badge
          variant="outline"
          className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 font-medium dark:bg-emerald-400/10 dark:text-emerald-400 dark:border-emerald-400/20"
        >
          {status}
        </Badge>
      );
    case "Submitted":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          {status}
        </Badge>
      );
    case "Pending Verification":
      return (
        <Badge
          variant="outline"
          className="bg-amber-500/10 text-amber-600 border-amber-500/30 font-medium dark:bg-amber-400/10 dark:text-amber-400 dark:border-amber-400/20"
        >
          {status}
        </Badge>
      );
    case "Missing":
    case "Rejected":
    case "Absent":
      return (
        <Badge
          variant="outline"
          className="bg-rose-500/10 text-rose-600 border-rose-500/30 font-medium dark:bg-rose-400/10 dark:text-rose-400 dark:border-rose-400/20"
        >
          {status}
        </Badge>
      );
    case "Returned for Clarification":
      return (
        <Badge
          variant="outline"
          className="bg-amber-500/10 text-amber-600 border-amber-500/30 font-medium dark:bg-amber-400/10 dark:text-amber-400 dark:border-amber-400/20"
        >
          Returned
        </Badge>
      );
    case "Late":
      return (
        <Badge
          variant="outline"
          className="bg-amber-500/10 text-amber-600 border-amber-500/30 font-medium dark:bg-amber-400/10 dark:text-amber-400 dark:border-amber-400/20"
        >
          Late
        </Badge>
      );
    case "Off":
    case "Rest Day":
      return (
        <Badge
          variant="outline"
          className="bg-slate-500/10 text-slate-600 border-slate-500/30 font-medium dark:bg-slate-400/10 dark:text-slate-400 dark:border-slate-400/20"
        >
          {status}
        </Badge>
      );
    case "Leave":
    case "Sick Leave":
    case "Vacation Leave":
      return (
        <Badge
          variant="outline"
          className="bg-primary/10 text-primary border-primary/30 font-medium dark:bg-primary/15 dark:text-primary dark:border-primary/30"
        >
          {status}
        </Badge>
      );
    case "On leave":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          On leave
        </Badge>
      );
    case "Rest day":
      return (
        <Badge
          variant="outline"
          className="bg-slate-500/10 text-slate-600 border-slate-500/30 font-medium dark:bg-slate-400/10 dark:text-slate-400 dark:border-slate-400/20"
        >
          Rest day
        </Badge>
      );
    case "In Progress":
      return (
        <Badge
          variant="outline"
          className="bg-sky-500/10 text-sky-600 border-sky-500/30 font-medium dark:bg-sky-400/10 dark:text-sky-400 dark:border-sky-400/20"
        >
          In Progress
        </Badge>
      );
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

/** Per-category tint for document icon tiles. Flat tints from the brand + semantic palette. */
export function docCategoryTint(category: string) {
  const c = String(category ?? "").toLowerCase();
  if (/(tax|bir)/.test(c))
    return {
      tile: "bg-primary/10 border-primary/25 dark:bg-primary/15 dark:border-primary/30",
      icon: "text-primary",
    };
  if (/(med|health|hmo)/.test(c))
    return {
      tile: "bg-emerald-500/10 border-emerald-500/25 dark:bg-emerald-400/10 dark:border-emerald-400/20",
      icon: "text-emerald-600 dark:text-emerald-400",
    };
  if (/(clear|nbi)/.test(c))
    return {
      tile: "bg-amber-500/10 border-amber-500/25 dark:bg-amber-400/10 dark:border-amber-400/20",
      icon: "text-amber-600 dark:text-amber-400",
    };
  if (/(sss|philhealth|hdmf|pag-ibig|pagibig|statutory|government)/.test(c))
    return {
      tile: "bg-slate-500/10 border-slate-500/25 dark:bg-slate-400/10 dark:border-slate-400/20",
      icon: "text-slate-600 dark:text-slate-400",
    };
  return {
    tile: "bg-muted border-border",
    icon: "text-muted-foreground",
  };
}

/** Statuses that mean the document is on file (drives the metric count). */
export const ON_FILE_STATUSES = [
  "Submitted",
  "Available",
  "Released",
  "Verified",
  "Verified & Active",
  "Active",
];
