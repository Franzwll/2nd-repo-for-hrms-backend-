import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { ScreeningStageStepper } from "@/components/ScreeningStageStepper";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  applicantsApi,
  jobPostsApi,
  type ApiJobPost,
  type ApiScreeningPreview,
} from "@/lib/api";

export const Route = createFileRoute("/test-nlp-flow")({
  component: Page,
});

const ACCEPT = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.tif,.heic,.heif,.txt";
const DOC_TYPES = ["COE", "Certificate", "Credential", "Others"] as const;

/**
 * Developer harness for the real screening pipeline. Everything goes through
 * Laravel (POST /applicants/screen-resume) — the stepper renders the stage
 * events that run actually produced, with their real durations.
 */
function Page() {
  const [jobs, setJobs] = useState<ApiJobPost[]>([]);
  const [jobPostId, setJobPostId] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<(typeof DOC_TYPES)[number]>("COE");
  const [result, setResult] = useState<ApiScreeningPreview | null>(null);
  const [running, setRunning] = useState(false);
  const [runId, setRunId] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    jobPostsApi
      .list()
      .then((res) => {
        const posts = res.data ?? [];
        setJobs(posts);
        if (posts[0]) setJobPostId(String(posts[0].job_post_id));
      })
      .catch(() => setJobs([]));
  }, []);

  const run = async () => {
    setError(null);
    if (!resumeFile) {
      setError("Choose a resume file first.");
      return;
    }
    if (!jobPostId) {
      setError("Choose a job post first.");
      return;
    }
    const fd = new FormData();
    fd.append("resume", resumeFile);
    fd.append("job_post_id", jobPostId);
    if (documentFile) {
      fd.append("documents[]", documentFile);
      fd.append("doc_types[]", docType);
    }
    setRunning(true);
    try {
      const res = await applicantsApi.screenResume(fd);
      if (!res.success) {
        throw new Error(res.error_message || "Screening failed.");
      }
      setResult(res);
      setRunId((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Screening failed.");
      setResult(null);
    } finally {
      setRunning(false);
    }
  };

  const personal = result?.profile?.personal_information;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-lg font-semibold">NLP screening flow (test)</h1>
        <p className="text-sm text-muted-foreground">
          Runs the real Laravel screening pipeline and replays the stage events that run
          actually produced.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4 pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="job-post">Job post</Label>
            <select
              id="job-post"
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
              value={jobPostId}
              onChange={(e) => setJobPostId(e.target.value)}
            >
              {jobs.length === 0 && <option value="">Loading job posts…</option>}
              {jobs.map((job) => (
                <option key={job.job_post_id} value={job.job_post_id}>
                  {job.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="resume-file">Resume</Label>
            <Input
              id="resume-file"
              type="file"
              accept={ACCEPT}
              onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <div className="space-y-1.5">
              <Label htmlFor="doc-file">Supporting document (optional)</Label>
              <Input
                id="doc-file"
                type="file"
                accept={ACCEPT}
                onChange={(e) => setDocumentFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-type">Document type</Label>
              <select
                id="doc-type"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={docType}
                onChange={(e) => setDocType(e.target.value as (typeof DOC_TYPES)[number])}
              >
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Button className="cursor-pointer" disabled={running} onClick={() => void run()}>
            {running ? "Screening…" : "Run screening"}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>

      {result && (
        <>
          <ScreeningStageStepper key={runId} events={result.stage_events} autoplay />
          <Card>
            <CardContent className="space-y-1 pt-4 text-sm">
              <p>
                <span className="font-medium">Score:</span> {result.match_score ?? "—"}% ·{" "}
                <span className="font-medium">Status:</span> {result.screening_status ?? "—"}
              </p>
              {personal && (
                <p className="text-muted-foreground">
                  {personal.name ?? "—"} · {personal.email ?? "—"} · {personal.phone ?? "—"}
                </p>
              )}
              {result.profile?.skills && result.profile.skills.length > 0 && (
                <p className="text-muted-foreground">
                  Skills: {result.profile.skills.join(", ")}
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
