import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";

import type { StageEvent } from "@/lib/api";
import { STAGE_LABELS, formatDurationMs, stageDetailLine } from "@/lib/nlp-flow";
import { cn } from "@/lib/utils";

/**
 * Renders the real stage events of one screening run. With `autoplay` the
 * stages reveal one by one using each event's actual duration (visual delay
 * capped/floored for watchability; the displayed durations are unaltered).
 * Without autoplay every stage is shown statically. Empty/invalid event
 * lists render nothing.
 */
export function ScreeningStageStepper({
  events,
  autoplay = false,
  className,
}: {
  events?: StageEvent[] | null;
  autoplay?: boolean;
  className?: string;
}) {
  const total = (events ?? []).reduce((sum, e) => sum + (Number(e.duration_ms) || 0), 0);
  const [visible, setVisible] = useState(autoplay ? 0 : events?.length ?? 0);

  useEffect(() => {
    if (!events?.length) {
      setVisible(0);
      return;
    }
    if (!autoplay) {
      setVisible(events.length);
      return;
    }
    setVisible(0);
    let shown = 0;
    let timer: number | undefined;
    const step = () => {
      shown += 1;
      setVisible(shown);
      if (shown < events.length) {
        const delay = Math.min(Math.max(Number(events[shown - 1]?.duration_ms) || 0, 250), 1200);
        timer = window.setTimeout(step, delay);
      }
    };
    timer = window.setTimeout(step, Math.min(Math.max(Number(events[0]?.duration_ms) || 0, 250), 1200));
    return () => window.clearTimeout(timer);
  }, [events, autoplay]);

  if (!events?.length) return null;

  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">Screening process</p>
        <p className="text-xs tabular-nums text-muted-foreground">
          Total {formatDurationMs(total)}
        </p>
      </div>
      <ol className="mt-3 space-y-2.5">
        {events.map((event, i) => {
          const shown = i < visible;
          const failed = event.status === "failed";
          return (
            <li
              key={`${event.stage}-${i}`}
              className={cn(
                "flex items-start gap-2.5 transition-opacity duration-300",
                shown ? "opacity-100" : "opacity-30",
              )}
            >
              {failed ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              ) : (
                <CheckCircle2
                  className={cn(
                    "mt-0.5 h-4 w-4 shrink-0",
                    shown ? "text-success" : "text-muted-foreground",
                  )}
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-sm font-medium">
                    {STAGE_LABELS[event.stage] ?? event.stage}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {formatDurationMs(Number(event.duration_ms) || 0)}
                  </span>
                </div>
                <p className="truncate text-xs text-muted-foreground" title={stageDetailLine(event)}>
                  {stageDetailLine(event)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
