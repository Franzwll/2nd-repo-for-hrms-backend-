import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type FlowStage = {
  id: string;
  label: string;
  blurb: string;
  status: "pending" | "running" | "done" | "error";
  ms?: number;
  summary?: string;
  raw?: unknown;
  error?: string;
};

const DOT: Record<FlowStage["status"], string> = {
  pending: "bg-muted-foreground/30",
  running: "bg-amber-500 animate-pulse",
  done: "bg-emerald-500",
  error: "bg-destructive",
};

/** One step of a lane: what it does, how long it took, what it produced. */
export function NlpFlowStage({ stage, index }: { stage: FlowStage; index: number }) {
  const dim = stage.status === "pending";

  return (
    <Card className={cn("border-border/70", dim && "opacity-50")}>
      <CardContent className="space-y-1 p-3">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 font-mono text-[11px] text-muted-foreground">{index}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className={cn("size-2 shrink-0 rounded-full", DOT[stage.status])} />
              <span className="text-sm font-medium">{stage.label}</span>
              {Number.isFinite(stage.ms) && (
                <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                  {stage.ms} ms
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{stage.blurb}</p>
            {stage.summary && (
              <p className="mt-1 break-words font-mono text-[11px]">{stage.summary}</p>
            )}
            {stage.error && (
              <p className="mt-1 break-words text-xs text-destructive">{stage.error}</p>
            )}
            {stage.raw !== undefined && stage.raw !== null && (
              <details className="mt-1">
                <summary className="cursor-pointer text-[11px] text-muted-foreground">
                  raw output
                </summary>
                <pre className="mt-1 max-h-64 overflow-auto rounded bg-muted p-2 text-[10px] leading-tight">
                  {JSON.stringify(stage.raw, null, 2)}
                </pre>
              </details>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
