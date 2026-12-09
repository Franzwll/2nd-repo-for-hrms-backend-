import { useState } from "react";
import { Clock } from "lucide-react";
import type { AuditEntry } from "@/data/applicants";
import { cn } from "@/lib/utils";

function timelineDotClass(actionType: string) {
  if (/Accepted|Completed|Hired|Passed|Verified/i.test(actionType)) {
    return "bg-emerald-500 ring-emerald-500/20";
  }
  if (/Rejected|Cancelled|No-Show|Failed|Blocked/i.test(actionType)) {
    return "bg-destructive ring-destructive/20";
  }
  if (/Booked|Scheduled|Started|Offer/i.test(actionType)) {
    return "bg-primary ring-primary/20";
  }
  return "bg-muted-foreground/60 ring-border";
}

export function ActivityTimelineSection({
  appliedAtLabel,
  source,
  audit,
  compact = false,
  initialLimit = 10,
}: {
  appliedAtLabel: string;
  source: string;
  audit: AuditEntry[];
  compact?: boolean;
  initialLimit?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visibleAudit = expanded ? audit : audit.slice(0, initialLimit);
  const hiddenCount = Math.max(0, audit.length - visibleAudit.length);

  return (
    <section aria-label="Activity timeline" className="space-y-3 border-t border-border/60 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Clock className="h-4 w-4 text-primary" />
          Activity Timeline
        </h4>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-semibold tabular-nums text-muted-foreground">
          {audit.length + 1} {audit.length === 0 ? "event" : "events"}
        </span>
      </div>

      <ol className="relative ml-2 space-y-3 border-l border-border/70 pl-4">
        <li className="relative rounded-lg border border-border/50 bg-muted/20 px-3 py-2.5">
          <span className="absolute -left-[21px] top-3.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">Application submitted</p>
            <span className="text-[0.68rem] tabular-nums text-muted-foreground">
              {appliedAtLabel}
            </span>
          </div>
          <p className="mt-0.5 text-[0.68rem] text-muted-foreground">Source: {source}</p>
        </li>

        {visibleAudit.map((entry) => (
          <li
            key={entry.id}
            className="relative rounded-lg border border-border/50 bg-card px-3 py-2.5 transition-colors hover:bg-muted/15"
          >
            <span
              className={cn(
                "absolute -left-[21px] top-3.5 h-2.5 w-2.5 rounded-full ring-4 ring-background",
                timelineDotClass(entry.actionType),
              )}
            />
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">{entry.actionType}</p>
              <span className="text-[0.68rem] tabular-nums text-muted-foreground">
                {entry.date}
                {entry.time ? ` · ${entry.time}` : ""}
              </span>
            </div>
            <p className="mt-0.5 text-[0.68rem] text-muted-foreground">By {entry.actorName}</p>
            {entry.details && (
              <p
                className={cn(
                  "mt-1 text-xs leading-relaxed text-muted-foreground",
                  compact && "line-clamp-3",
                )}
              >
                {entry.details}
              </p>
            )}
          </li>
        ))}
      </ol>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="cursor-pointer text-xs font-semibold text-primary hover:underline"
        >
          Show {hiddenCount} more {hiddenCount === 1 ? "event" : "events"}
        </button>
      )}
      {expanded && audit.length > initialLimit && (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
        >
          Show fewer events
        </button>
      )}

      {audit.length === 0 && (
        <p className="rounded-lg border border-dashed border-border/70 px-3 py-2.5 text-center text-xs text-muted-foreground">
          No recorded events after the application was submitted.
        </p>
      )}
    </section>
  );
}
