import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { NlpFlowStage, type FlowStage } from "@/components/nlp-flow-stage";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  buildProfile,
  checkCredentials,
  classifyDocument,
  cleanText,
  extractDocumentText,
  extractEntities,
  finalDecision,
  scoreResume,
  verifyDocument,
  type DocType,
  type Json,
} from "@/lib/nlp-flow";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/test-nlp-flow")({
  component: Page,
});

const SAMPLE_REQUIREMENTS = JSON.stringify(
  {
    title: "Front Desk Agent",
    required_skills: ["Customer Service", "PMS"],
    preferred_skills: ["Opera"],
    education_level: "Bachelor's Degree",
    experience_level: "1 year",
  },
  null,
  2,
);

const ACCEPT = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.tif,.txt";

const RESUME_STAGES: Omit<FlowStage, "status">[] = [
  { id: "receive", label: "Receive", blurb: "File name, size and type." },
  { id: "extract", label: "Extract", blurb: "Read text from the file (PDF, DOCX or image OCR)." },
  { id: "clean", label: "Clean", blurb: "Normalize characters, line breaks and icons." },
  {
    id: "sections",
    label: "Identify sections and entities",
    blurb: "Find sections, skills, roles, education and work history.",
  },
  {
    id: "organize",
    label: "Organize",
    blurb: "Build the profile and map aliases to canonical names.",
  },
  { id: "credentials", label: "Check credentials", blurb: "Timeline, gaps and requirement sanity checks." },
  { id: "score", label: "Score", blurb: "Compare the profile against the job requirements." },
];

const DOCUMENT_STAGES: Omit<FlowStage, "status">[] = [
  { id: "receive", label: "Receive", blurb: "File name, size and type." },
  {
    id: "identify",
    label: "Identify document",
    blurb: "Read the content and predict the document type.",
  },
  { id: "extract", label: "Extract", blurb: "Read text from the file." },
  { id: "clean", label: "Clean", blurb: "Same cleaning stage as the resume." },
  { id: "compare", label: "Compare claims", blurb: "Check the document's claims against the resume profile." },
  { id: "verdict", label: "Verdict", blurb: "Verified, partial, discrepancy or unable to verify." },
];

function initialStages(defs: Omit<FlowStage, "status">[]): FlowStage[] {
  return defs.map((d) => ({ ...d, status: "pending" }));
}

function fileSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`;
}

function number(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function list(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

function Page() {
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [requirementsText, setRequirementsText] = useState("");
  const [requirementsError, setRequirementsError] = useState<string | null>(null);
  const [docType, setDocType] = useState<DocType>("COE");
  const [classification, setClassification] = useState<Json | null>(null);
  const [resumeStages, setResumeStages] = useState<FlowStage[]>(() => initialStages(RESUME_STAGES));
  const [documentStages, setDocumentStages] = useState<FlowStage[]>(() =>
    initialStages(DOCUMENT_STAGES),
  );
  const [finalStage, setFinalStage] = useState<FlowStage | null>(null);
  const [resumeResult, setResumeResult] = useState<{
    profile: Json;
    validation: Json;
    match: Json;
  } | null>(null);
  const [documentResult, setDocumentResult] = useState<Json | null>(null);
  const [running, setRunning] = useState<"resume" | "document" | "all" | "final" | null>(null);
  const [flowError, setFlowError] = useState<string | null>(null);

  const parseRequirements = (): Json | null => {
    try {
      const parsed = JSON.parse(requirementsText);
      setRequirementsError(null);
      return parsed;
    } catch {
      setRequirementsError("Requirements must be valid JSON.");
      return null;
    }
  };

  const onDocumentDrop = async (file: File) => {
    setDocumentFile(file);
    setDocumentResult(null);
    setDocumentStages(initialStages(DOCUMENT_STAGES));
    setFinalStage(null);
    setClassification(null);
    const stages = initialStages(DOCUMENT_STAGES);
    stages[0] = {
      ...stages[0]!,
      status: "done",
      ms: 0,
      summary: `${file.name} · ${fileSize(file.size)}`,
    };
    stages[1] = { ...stages[1]!, status: "running" };
    setDocumentStages(stages);
    const started = performance.now();
    try {
      const result = await classifyDocument(file);
      setClassification(result);
      const predicted = String(result.predicted_type ?? "");
      if (predicted === "COE" || predicted === "Certificate" || predicted === "Credential") {
        setDocType(predicted);
      }
      setDocumentStages(
        stages.map((s, i) =>
          i === 1
            ? {
                ...s,
                status: "done",
                ms: Math.round(performance.now() - started),
                summary: `${predicted || "Unknown"} · ${Math.round(number(result.confidence) * 100)}%`,
                raw: result,
              }
            : s,
        ),
      );
    } catch (error) {
      setDocumentStages(
        stages.map((s, i) =>
          i === 1
            ? {
                ...s,
                status: "error",
                ms: Math.round(performance.now() - started),
                error: error instanceof Error ? error.message : String(error),
              }
            : s,
        ),
      );
    }
  };

  const runResumeLane = async (requirements: Json) => {
    if (!resumeFile) {
      setFlowError("Drop a resume file first.");
      return null;
    }
    setFlowError(null);
    setResumeResult(null);
    setFinalStage(null);
    let stages = initialStages(RESUME_STAGES);
    setResumeStages(stages);
    const mark = (index: number, patch: Partial<FlowStage>) => {
      stages = stages.map((s, i) => (i === index ? { ...s, ...patch } : s));
      setResumeStages(stages);
    };
    const fail = (index: number, error: unknown, started: number) => {
      mark(index, {
        status: "error",
        ms: Math.round(performance.now() - started),
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    };

    mark(0, {
      status: "done",
      ms: 0,
      summary: `${resumeFile.name} · ${fileSize(resumeFile.size)}`,
    });

    let started = performance.now();
    mark(1, { status: "running" });
    let extraction: Json;
    try {
      extraction = await extractDocumentText(resumeFile);
    } catch (error) {
      return fail(1, error, started);
    }
    mark(1, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${extraction.method ?? "text"} · ${number(extraction.page_count, 1)} page(s) · ${String(extraction.text ?? "").length} chars`,
      raw: extraction,
    });

    started = performance.now();
    mark(2, { status: "running" });
    let cleaned: Json;
    try {
      cleaned = await cleanText(String(extraction.text ?? ""));
    } catch (error) {
      return fail(2, error, started);
    }
    mark(2, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${number(cleaned.original_length)} → ${number(cleaned.cleaned_length)} chars`,
      raw: cleaned,
    });

    started = performance.now();
    mark(3, { status: "running" });
    let extracted: Json;
    try {
      extracted = await extractEntities(String(cleaned.cleaned_text ?? ""));
    } catch (error) {
      return fail(3, error, started);
    }
    mark(3, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${list(extracted.sections_detected).length} sections · ${list(extracted.entities).length} entities`,
      raw: extracted,
    });

    started = performance.now();
    mark(4, { status: "running" });
    let built: Json;
    try {
      built = await buildProfile(extracted);
    } catch (error) {
      return fail(4, error, started);
    }
    const profile: Json = built.profile ?? {};
    mark(4, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${list(profile.skills).length} skills · ${list(profile.education).length} education · ${list(profile.work_experience).length} roles`,
      raw: built,
    });

    started = performance.now();
    mark(5, { status: "running" });
    let credentials: Json;
    try {
      credentials = await checkCredentials(profile, extracted);
    } catch (error) {
      return fail(5, error, started);
    }
    const verification: Json = credentials.verification ?? {};
    mark(5, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${number(verification.warning_count)} warning(s) · ${list(verification.flags).length} flag(s)`,
      raw: credentials,
    });

    started = performance.now();
    mark(6, { status: "running" });
    let scored: Json;
    try {
      scored = await scoreResume(profile, built.validation ?? {}, requirements);
    } catch (error) {
      return fail(6, error, started);
    }
    const match: Json = scored.match ?? {};
    mark(6, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${number(match.match_score)} / 100`,
      raw: scored,
    });

    const result = { profile, validation: (built.validation ?? {}) as Json, match };
    setResumeResult(result);
    return result;
  };

  const runDocumentLane = async (resumeProfile: Json): Promise<Json | null> => {
    if (!documentFile) {
      setFlowError("Drop a supporting document first.");
      return null;
    }
    setFlowError(null);
    setDocumentResult(null);
    setFinalStage(null);
    let stages = initialStages(DOCUMENT_STAGES);
    setDocumentStages(stages);
    const mark = (index: number, patch: Partial<FlowStage>) => {
      stages = stages.map((s, i) => (i === index ? { ...s, ...patch } : s));
      setDocumentStages(stages);
    };
    const fail = (index: number, error: unknown, started: number) => {
      mark(index, {
        status: "error",
        ms: Math.round(performance.now() - started),
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    };

    mark(0, {
      status: "done",
      ms: 0,
      summary: `${documentFile.name} · ${fileSize(documentFile.size)}`,
    });

    let started = performance.now();
    if (classification) {
      mark(1, {
        status: "done",
        ms: 0,
        summary: `${String(classification.predicted_type ?? "Unknown")} · ${Math.round(number(classification.confidence) * 100)}%`,
        raw: classification,
      });
    } else {
      mark(1, { status: "running" });
      try {
        const result = await classifyDocument(documentFile);
        setClassification(result);
        mark(1, {
          status: "done",
          ms: Math.round(performance.now() - started),
          summary: `${String(result.predicted_type ?? "Unknown")} · ${Math.round(number(result.confidence) * 100)}%`,
          raw: result,
        });
      } catch (error) {
        return fail(1, error, started);
      }
    }

    started = performance.now();
    mark(2, { status: "running" });
    let extraction: Json;
    try {
      extraction = await extractDocumentText(documentFile);
    } catch (error) {
      return fail(2, error, started);
    }
    mark(2, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${extraction.method ?? "text"} · ${number(extraction.page_count, 1)} page(s) · ${String(extraction.text ?? "").length} chars`,
      raw: extraction,
    });

    started = performance.now();
    mark(3, { status: "running" });
    let cleaned: Json;
    try {
      cleaned = await cleanText(String(extraction.text ?? ""));
    } catch (error) {
      return fail(3, error, started);
    }
    mark(3, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${number(cleaned.original_length)} → ${number(cleaned.cleaned_length)} chars`,
      raw: cleaned,
    });

    started = performance.now();
    mark(4, { status: "running" });
    let verdict: Json;
    try {
      verdict = await verifyDocument(String(cleaned.cleaned_text ?? ""), docType, resumeProfile);
    } catch (error) {
      return fail(4, error, started);
    }
    const checks: Json = verdict.checks ?? {};
    const results = Object.values(checks).map((c: any) => String(c?.result ?? ""));
    const matched = results.filter((r) => r === "MATCH").length;
    const mismatched = results.filter((r) => r === "MISMATCH").length;
    const unable = results.length - matched - mismatched;
    const claims = verdict.extracted_document_profile?.document_claims;
    mark(4, {
      status: "done",
      ms: Math.round(performance.now() - started),
      summary: `${matched} match · ${mismatched} mismatch · ${unable} unable`,
      raw: verdict,
    });

    mark(5, {
      status: "done",
      ms: 0,
      summary: `${String(verdict.verification_status ?? "UNKNOWN")}${claims ? ` · ${Object.keys(claims).length} claim field(s)` : ""}`,
      raw: verdict.extracted_document_profile ?? undefined,
    });

    setDocumentResult(verdict);
    return verdict;
  };

  const runFinal = async (
    requirements: Json,
    resume: { profile: Json; validation: Json; match: Json },
    verdict: Json,
  ) => {
    setFlowError(null);
    setFinalStage({
      id: "final",
      label: "Final decision",
      blurb: "Blend the resume score and the document evidence into one ranking score.",
      status: "running",
    });
    const started = performance.now();
    try {
      const result = await finalDecision(resume.profile, resume.validation, requirements, [
        {
          doc_type: String(verdict.document_type ?? docType),
          verification_status: verdict.verification_status,
          verification_result: verdict,
        },
      ]);
      const evidence: Json = result.document_verification ?? {};
      setFinalStage({
        id: "final",
        label: "Final decision",
        blurb: "Blend the resume score and the document evidence into one ranking score.",
        status: "done",
        ms: Math.round(performance.now() - started),
        summary: `${number(result.resume_match_score)} + ${number(evidence.score_bonus)} → ${number(result.match_score)} · ${String(result.screening_status ?? "")}`,
        raw: result,
      });
    } catch (error) {
      setFinalStage({
        id: "final",
        label: "Final decision",
        blurb: "Blend the resume score and the document evidence into one ranking score.",
        status: "error",
        ms: Math.round(performance.now() - started),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const runAll = async () => {
    if (running) return;
    const requirements = parseRequirements();
    if (!requirements) return;
    setRunning("all");
    try {
      const resume = await runResumeLane(requirements);
      if (!resume) return;
      const verdict = await runDocumentLane(resume.profile);
      if (!verdict) return;
      await runFinal(requirements, resume, verdict);
    } finally {
      setRunning(null);
    }
  };

  const runResumeOnly = async () => {
    if (running) return;
    const requirements = parseRequirements();
    if (!requirements) return;
    setRunning("resume");
    try {
      await runResumeLane(requirements);
    } finally {
      setRunning(null);
    }
  };

  const runDocumentOnly = async () => {
    if (running) return;
    if (!resumeResult) {
      setFlowError("Run the resume lane first. The document is compared against the resume profile.");
      return;
    }
    setRunning("document");
    try {
      await runDocumentLane(resumeResult.profile);
    } finally {
      setRunning(null);
    }
  };

  const runFinalOnly = async () => {
    if (running) return;
    const requirements = parseRequirements();
    if (!requirements) return;
    if (!resumeResult || !documentResult) {
      setFlowError("Run both lanes first. The final decision needs the resume score and the document verdict.");
      return;
    }
    setRunning("final");
    try {
      await runFinal(requirements, resumeResult, documentResult);
    } finally {
      setRunning(null);
    }
  };

  const finalRaw: Json | null =
    finalStage?.status === "done" && finalStage.raw ? (finalStage.raw as Json) : null;
  const evidence: Json = finalRaw?.document_verification ?? {};
  const breakdown: Json = resumeResult?.match.score_breakdown ?? {};
  const checks: Json = documentResult?.checks ?? {};

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-3xl font-semibold">Guided NLP flow</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Drop a resume and one supporting document, then run every stage the screening service runs.
        The page ends on the resume score, the document verdict and the final blended score.
      </p>

      <Card className="mt-6 border-border/70">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Job requirements (JSON)</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRequirementsText(SAMPLE_REQUIREMENTS);
                setRequirementsError(null);
              }}
            >
              Load sample
            </Button>
            <Button type="button" size="sm" className="ml-auto" onClick={runAll} disabled={!!running}>
              {running === "all" ? "Running…" : "Run all"}
            </Button>
          </div>
          <Textarea
            value={requirementsText}
            onChange={(e) => setRequirementsText(e.target.value)}
            rows={8}
            placeholder='{"title": "Front Desk Agent", "required_skills": ["Customer Service"]}'
            className="font-mono text-xs"
          />
          {requirementsError && <p className="text-xs text-destructive">{requirementsError}</p>}
          {flowError && <p className="text-xs text-destructive">{flowError}</p>}
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Resume
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={runResumeOnly}
              disabled={!!running}
            >
              {running === "resume" ? "Running…" : "Run resume lane"}
            </Button>
          </div>
          <FileDrop
            file={resumeFile}
            accept={ACCEPT}
            onFile={(file) => {
              setResumeFile(file);
              setResumeResult(null);
              setResumeStages(initialStages(RESUME_STAGES));
              setFinalStage(null);
            }}
          />
          {resumeStages.map((stage, i) => (
            <NlpFlowStage key={stage.id} stage={stage} index={i + 1} />
          ))}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Supporting document
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={runDocumentOnly}
              disabled={!!running}
            >
              {running === "document" ? "Running…" : "Run document lane"}
            </Button>
          </div>
          <FileDrop file={documentFile} accept={ACCEPT} onFile={onDocumentDrop} />
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Document type</span>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as DocType)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="COE">COE</option>
              <option value="Certificate">Certificate</option>
              <option value="Credential">Credential</option>
              <option value="Others">Others</option>
            </select>
            {classification && (
              <span className="text-xs text-muted-foreground">
                identified as {String(classification.predicted_type ?? "unknown")}
              </span>
            )}
          </div>
          {documentStages.map((stage, i) => (
            <NlpFlowStage key={stage.id} stage={stage} index={i + 1} />
          ))}
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Final decision
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={runFinalOnly}
            disabled={!!running}
          >
            {running === "final" ? "Running…" : "Run final decision"}
          </Button>
        </div>
        {finalStage ? (
          <NlpFlowStage stage={finalStage} index={1} />
        ) : (
          <p className="text-xs text-muted-foreground">
            Runs after both lanes finish. Uses the production reclassify path.
          </p>
        )}
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card className="border-border/70">
          <CardContent className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Resume score, per criterion</h2>
            {!resumeResult && <p className="text-xs text-muted-foreground">Run the resume lane.</p>}
            {resumeResult && Object.keys(breakdown).length === 0 && (
              <p className="text-xs text-muted-foreground">No criteria returned.</p>
            )}
            {Object.entries(breakdown).map(([key, raw]) => {
              const item: Json = raw ?? {};
              const rows = criterionRows(item);
              return (
                <div key={key} className="rounded-lg border border-border/60 p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium capitalize">{key}</span>
                    <span className="font-mono text-xs">
                      {number(item.earned)} / {number(item.max)} · weight{" "}
                      {Math.round(number(item.weight) * 100)}%
                    </span>
                  </div>
                  {rows.map(([label, value]) => (
                    <p key={label} className="mt-1 break-words text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{label}: </span>
                      {value}
                    </p>
                  ))}
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card className="border-border/70">
          <CardContent className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Document comparison</h2>
            {!documentResult && (
              <p className="text-xs text-muted-foreground">Run the document lane.</p>
            )}
            {documentResult && Object.keys(checks).length === 0 && (
              <p className="text-xs text-muted-foreground">No checks returned.</p>
            )}
            {Object.entries(checks).map(([key, raw]) => {
              const check: Json = raw ?? {};
              return (
                <div key={key} className="rounded-lg border border-border/60 p-3 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium capitalize">{key.replace(/_/g, " ")}</span>
                    <span className="font-mono">{String(check.result ?? "")}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    Resume: {String(check.resume_value ?? "—")}
                  </p>
                  <p className="text-muted-foreground">
                    Document: {String(check.document_value ?? "—")}
                  </p>
                  {check.match_method && (
                    <p className="text-muted-foreground">Method: {String(check.match_method)}</p>
                  )}
                  {check.note && <p className="text-muted-foreground">{String(check.note)}</p>}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {finalRaw && (
        <Card className="mt-4 border-border/70">
          <CardContent className="grid gap-2 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Resume score" value={number(finalRaw.resume_match_score)} />
            <Metric label="Evidence score" value={number(evidence.documents_score)} />
            <Metric label="Evidence weight" value={`${Math.round(number(evidence.weight) * 100)}%`} />
            <Metric label="Score bonus" value={`+${number(evidence.score_bonus)}`} />
            <Metric label="Final score" value={number(finalRaw.match_score)} />
            <Metric label="Status" value={String(finalRaw.screening_status ?? "—")} />
            <Metric
              label="Documents"
              value={`${number(evidence.verified_count)} verified · ${number(evidence.discrepancy_count)} discrepancy`}
            />
            <Metric label="Mandatory met" value={finalRaw.mandatory_requirements_met ? "Yes" : "No"} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function criterionRows(item: Json): [string, string][] {
  const rows: [string, string][] = [];
  const add = (label: string, value: unknown) => {
    const values = list(value).map(String).filter(Boolean);
    if (values.length) rows.push([label, values.join(", ")]);
  };
  add("Matched required", item.matched_required);
  add("Missing required", item.missing_required);
  add("Matched preferred", item.matched_preferred);
  add("Missing preferred", item.missing_preferred);
  add("Matched", item.matched);
  add("Missing", item.missing);
  if (typeof item.estimated_years === "number") {
    rows.push([
      "Experience",
      `${item.estimated_years} years (minimum ${number(item.min_years_required)}${item.requirement_met ? ", met" : ", not met"})`,
    ]);
  }
  if (item.required_level || list(item.applicant_highest_level).length) {
    rows.push([
      "Education",
      `applicant ${list(item.applicant_highest_level).join(", ") || "—"} · required ${String(item.required_level ?? "—")}`,
    ]);
  }
  if (item.no_requirements) rows.push(["Requirements", "none listed"]);
  return rows;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-mono text-sm">{value}</div>
    </div>
  );
}

function FileDrop({
  file,
  accept,
  onFile,
}: {
  file: File | null;
  accept: string;
  onFile: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) onFile(dropped);
      }}
      className={cn(
        "cursor-pointer rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground transition-colors hover:border-primary/50",
        over && "border-primary bg-primary/5",
      )}
    >
      {file ? (
        <span className="font-mono text-foreground">
          {file.name} · {fileSize(file.size)}
        </span>
      ) : (
        <span>Drop a file here, or click to choose one.</span>
      )}
      <Input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          if (chosen) onFile(chosen);
        }}
      />
    </div>
  );
}
