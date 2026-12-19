/**
 * Shared stage-event presentation for NLP screening runs.
 *
 * Events are produced by the Python NLP service, merged/persisted by
 * Laravel, and rendered here. The frontend never calls the Python service
 * directly and never invents progress: durations and details shown are the
 * values from the run that produced the result.
 */
import type { StageEvent } from "@/lib/api";

export type { StageEvent };

export const STAGE_LABELS: Record<string, string> = {
  extract: "Extract text",
  preprocess: "Clean text",
  entities: "Recognize entities",
  match: "Match requirements",
  score: "Score",
  verify: "Verify documents",
};

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/** One-line honest summary of what a stage actually did, from its own detail payload. */
export function stageDetailLine(event: StageEvent): string {
  const detail = (event.detail ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

  if (event.status === "failed") {
    return str(detail.error) ?? "Stage failed";
  }

  switch (event.stage) {
    case "extract": {
      const parts = [str(detail.method)];
      if (typeof detail.pages === "number") parts.push(`${detail.pages} page${detail.pages === 1 ? "" : "s"}`);
      if (typeof detail.character_count === "number") parts.push(`${detail.character_count.toLocaleString()} chars`);
      return parts.filter(Boolean).join(" · ") || "Text extracted";
    }
    case "preprocess": {
      return typeof detail.cleaned_length === "number"
        ? `${detail.cleaned_length.toLocaleString()} characters`
        : "Text cleaned";
    }
    case "entities": {
      const counts = (detail.entity_counts ?? {}) as Record<string, number>;
      const total = Object.values(counts).reduce((a, b) => a + (Number(b) || 0), 0);
      const sections = Array.isArray(detail.sections_detected) ? detail.sections_detected.length : 0;
      return `${total} entities · ${sections} sections`;
    }
    case "match":
      return str(detail.title) ?? "Requirements matched";
    case "score": {
      const score = typeof detail.score === "number" ? `${detail.score}%` : null;
      const status = str(detail.screening_status);
      return [score, status].filter(Boolean).join(" · ") || "Scored";
    }
    case "verify": {
      const docType = str(detail.doc_type);
      const status = str(detail.verification_status);
      return [docType, status].filter(Boolean).join(" · ") || "Document verified";
    }
    default:
      return "";
  }
}
