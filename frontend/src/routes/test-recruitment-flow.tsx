import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, Play } from "lucide-react";

import { ScreeningStageStepper } from "@/components/ScreeningStageStepper";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  applicantsApi,
  coreHcmApi,
  jobPostsApi,
  type ApiDepartment,
  type ApiJobPost,
  type ApiPosition,
  type ApiSalaryGrade,
  type ApiScreeningPreview,
} from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/test-recruitment-flow")({
  component: Page,
});

const ACCEPT = ".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic,.heif,.bmp,.gif,.tiff,.tif,.txt";
const DOC_TYPES = ["COE", "Certificate", "Credential", "Others"] as const;

type StepId = "setup" | "jobpost" | "publish" | "upload" | "result";

function linesToList(text: string): string[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean);
}

function Section({
  step,
  title,
  state,
  children,
}: {
  step: number;
  title: string;
  state: "pending" | "active" | "done";
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("border-border/70", state === "pending" && "opacity-60")}>
      <CardContent className="space-y-4 p-4">
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
              state === "done"
                ? "bg-success text-success-foreground"
                : state === "active"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted-foreground/20 text-muted-foreground",
            )}
          >
            {state === "done" ? <Check className="h-3.5 w-3.5" /> : step}
          </span>
          <h2 className="text-base font-semibold">{title}</h2>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

/**
 * Dev tester for the whole recruiting journey with the REAL backend + REAL
 * NLP pipeline: department → position → AI-drafted job post → screening
 * entities → publish → file upload → screening overall result.
 * Requires a logged-in HR/Superadmin session; creates real draft records
 * in the dev database (delete the test job post when done).
 */
function Page() {
  // Step 1 — department + position
  const [deptName, setDeptName] = useState("Test Front Office");
  const [positionTitle, setPositionTitle] = useState("Front Desk Receptionist");
  const [salaryGrades, setSalaryGrades] = useState<ApiSalaryGrade[]>([]);
  const [salaryGradeId, setSalaryGradeId] = useState("");
  const [department, setDepartment] = useState<ApiDepartment | null>(null);
  const [position, setPosition] = useState<ApiPosition | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Step 2 — AI job post + entities
  const [employmentType, setEmploymentType] = useState("Full-time");
  const [educationLevel, setEducationLevel] = useState("Bachelor's Degree");
  const [experienceLevel, setExperienceLevel] = useState("1-3 Years");
  const [description, setDescription] = useState("");
  const [responsibilities, setResponsibilities] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [skillsText, setSkillsText] = useState("Customer Service, Opera PMS, Cash Handling");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMeta, setAiMeta] = useState<string | null>(null);
  const [jobPost, setJobPost] = useState<ApiJobPost | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Step 4 — publish
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [published, setPublished] = useState(false);

  // Step 5 — upload + screen (real NLP via Laravel preview)
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<(typeof DOC_TYPES)[number]>("COE");
  const [expectedEmail, setExpectedEmail] = useState("");
  const [expectedPhone, setExpectedPhone] = useState("");
  const [screenBusy, setScreenBusy] = useState(false);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiScreeningPreview | null>(null);
  const [runId, setRunId] = useState(0);

  // Salary grades load lazily on first create attempt — NOT on mount — so
  // the page renders like the other test consoles instead of bouncing to
  // /login on the salary-grades 401 before the user can read anything.
  const loadSalaryGrades = async () => {
    if (salaryGrades.length > 0) return salaryGrades;
    const res = await coreHcmApi.salaryGrades.list();
    const grades = res.data ?? [];
    setSalaryGrades(grades);
    if (grades[0] && !salaryGradeId) setSalaryGradeId(String(grades[0].salary_grade_id));
    return grades;
  };

  const createSetup = async () => {
    setSetupError(null);
    setSetupBusy(true);
    try {
      if (!salaryGradeId) {
        const grades = await loadSalaryGrades();
        if (!grades[0]) throw new Error("No salary grades found — seed Core HCM salary grades first.");
      }
      const suffix = Math.floor(1000 + Math.random() * 9000);
      const dept = await coreHcmApi.createDepartment({
        code: `TST-${suffix}`,
        name: `${deptName} ${suffix}`,
        description: "Created by /test-recruitment-flow tester",
      });
      setDepartment(dept);
      const pos = await coreHcmApi.createPosition({
        title: positionTitle,
        department_id: dept.department_id,
        salary_grade_id: Number(salaryGradeId),
        level: "Rank & File",
        headcount: 1,
      });
      setPosition(pos);
    } catch (e) {
      setSetupError(e instanceof Error ? e.message : "Create failed.");
    } finally {
      setSetupBusy(false);
    }
  };

  const generateWithAi = async () => {
    setAiError(null);
    setAiMeta(null);
    setAiBusy(true);
    try {
      const skills = linesToList(skillsText.replace(/,/g, "\n"));
      const res = await jobPostsApi.generateDraft({
        position_title: positionTitle,
        department: deptName,
        employment_type: employmentType,
        experience_level: experienceLevel,
        education_level: educationLevel,
        skills,
      });
      const draft = res.data;
      setDescription(draft.description ?? "");
      setResponsibilities((draft.responsibilities ?? []).join("\n"));
      setQualifications((draft.qualifications ?? []).join("\n"));
      if (draft.skills?.length) setSkillsText(draft.skills.join(", "));
      const provider = res.meta?.generated_via;
      setAiMeta(
        provider
          ? `Drafted by ${provider.service} · ${provider.model}`
          : "AI draft applied — review and edit below before saving.",
      );
    } catch (e) {
      setAiError(
        `${e instanceof Error ? e.message : "AI generation failed."} You can still fill the fields manually below.`,
      );
    } finally {
      setAiBusy(false);
    }
  };

  const saveJobPost = async () => {
    if (!department || !position) return;
    setSaveError(null);
    setSaveBusy(true);
    try {
      const created = await jobPostsApi.create({
        title: positionTitle,
        department_id: department.department_id,
        position_id: position.position_id,
        employment_type: employmentType,
        vacancies: 1,
        status: "Draft",
        summary: description.split("\n").find(Boolean) ?? "",
        description,
        responsibilities: linesToList(responsibilities),
        qualifications: linesToList(qualifications),
        skills: linesToList(skillsText.replace(/,/g, "\n")),
        education_level: educationLevel,
        experience_level: experienceLevel,
        platforms: ["Website"],
      });
      setJobPost(created);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaveBusy(false);
    }
  };

  const publish = async () => {
    if (!jobPost) return;
    setPublishError(null);
    setPublishBusy(true);
    try {
      await jobPostsApi.publish(jobPost.job_post_id, ["Website"]);
      setPublished(true);
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : "Publish failed.");
    } finally {
      setPublishBusy(false);
    }
  };

  const deleteTestPost = async () => {
    if (!jobPost) return;
    try {
      await jobPostsApi.delete(jobPost.job_post_id);
      setJobPost(null);
      setPublished(false);
      setResult(null);
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : "Delete failed.");
    }
  };

  const runScreening = async () => {
    if (!jobPost || !resumeFile) return;
    setScreenError(null);
    setScreenBusy(true);
    try {
      const fd = new FormData();
      fd.append("resume", resumeFile);
      fd.append("job_post_id", String(jobPost.job_post_id));
      if (docFile) {
        fd.append("documents[]", docFile);
        fd.append("doc_types[]", docType);
      }
      const res = await applicantsApi.screenResume(fd);
      setResult(res);
      setRunId((n) => n + 1);
      if (!res.success) {
        setScreenError(res.error_message || "Screening failed — see stage events above.");
      }
    } catch (e) {
      setScreenError(e instanceof Error ? e.message : "Screening failed.");
      setResult(null);
    } finally {
      setScreenBusy(false);
    }
  };

  const setupDone = Boolean(department && position);
  const jobDone = Boolean(jobPost);

  const skillsBreakdown = result?.score_breakdown?.["skills"];
  const matchedSkills: string[] = skillsBreakdown?.matched_required ?? [];
  const missingSkills: string[] = skillsBreakdown?.missing_required ?? [];
  const personal = result?.profile?.personal_information;
  const checkChip = (label: string, ok: boolean | null) =>
    ok === null ? null : (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.68rem] font-medium",
          ok ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive",
        )}
      >
        {ok ? <Check className="h-3 w-3" /> : <span>✗</span>} {label}
      </span>
    );
  const digits = (v?: string | null) => (v ?? "").replace(/\D/g, "");
  const emailOk = expectedEmail.trim() ? result?.profile?.personal_information?.email?.toLowerCase() === expectedEmail.trim().toLowerCase() : null;
  const phoneOk = expectedPhone.trim()
    ? digits(personal?.phone).endsWith(digits(expectedPhone).slice(-10)) && digits(personal?.phone).length >= 10
    : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="font-display text-3xl font-semibold">Recruitment flow tester</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Full journey against the real backend + real NLP: department → position → AI job post →
        screening entities → publish → upload → screening result. Log in as HR/Superadmin first.
        Creates real draft records in this database.
      </p>

      <div className="mt-6 space-y-4">
        <Section step={1} title="Department + position" state={setupDone ? "done" : "active"}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="dept-name">Department name</Label>
              <Input id="dept-name" value={deptName} onChange={(e) => setDeptName(e.target.value)} disabled={setupDone} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pos-title">Position title</Label>
              <Input id="pos-title" value={positionTitle} onChange={(e) => setPositionTitle(e.target.value)} disabled={setupDone} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="salary-grade">Salary grade</Label>
              <select
                id="salary-grade"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={salaryGradeId}
                onChange={(e) => setSalaryGradeId(e.target.value)}
                disabled={setupDone}
              >
                {salaryGrades.map((g) => (
                  <option key={g.salary_grade_id} value={g.salary_grade_id}>
                    {g.code} — {g.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {setupDone ? (
            <p className="text-sm text-muted-foreground">
              Created: <span className="font-medium text-foreground">{department?.name}</span> →{" "}
              <span className="font-medium text-foreground">{position?.title}</span> (#{position?.position_id})
            </p>
          ) : (
            <Button disabled={setupBusy || !salaryGradeId} onClick={() => void createSetup()}>
              {setupBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
              Create department + position
            </Button>
          )}
          {setupError && <p className="text-sm text-destructive">{setupError}</p>}
        </Section>

        <Section step={2} title="AI job post + screening entities" state={jobDone ? "done" : setupDone ? "active" : "pending"}>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="emp-type">Employment type</Label>
              <select
                id="emp-type"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
              >
                {["Full-time", "Part-time", "Contract", "Seasonal"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edu-level">Education level (entity)</Label>
              <Input id="edu-level" value={educationLevel} onChange={(e) => setEducationLevel(e.target.value)} list="edu-suggestions" />
              <datalist id="edu-suggestions">
                <option value="Bachelor's Degree" />
                <option value="High School Diploma" />
                <option value="Master's Degree" />
              </datalist>
            </div>
            <div className="space-y-1">
              <Label htmlFor="exp-level">Experience level (entity)</Label>
              <Input id="exp-level" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)} list="exp-suggestions" />
              <datalist id="exp-suggestions">
                <option value="No Experience" />
                <option value="1-3 Years" />
                <option value="3-5 Years" />
                <option value="5+ Years" />
              </datalist>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="skills">Required skills (entities, comma-separated)</Label>
            <Input id="skills" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="responsibilities">Responsibilities (one per line)</Label>
              <Textarea id="responsibilities" rows={5} value={responsibilities} onChange={(e) => setResponsibilities(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qualifications">Qualifications (one per line)</Label>
              <Textarea id="qualifications" rows={5} value={qualifications} onChange={(e) => setQualifications(e.target.value)} />
              <p className="text-[0.7rem] text-muted-foreground">
                Lines mentioning NC / certificate become required certifications at screening time.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" disabled={!setupDone || aiBusy} onClick={() => void generateWithAi()}>
              {aiBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
              Generate with AI
            </Button>
            <Button disabled={!setupDone || saveBusy} onClick={() => void saveJobPost()}>
              {saveBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
              Save job post (Draft)
            </Button>
            {aiMeta && <p className="text-xs text-muted-foreground">{aiMeta}</p>}
          </div>
          {aiError && <p className="text-sm text-destructive">{aiError}</p>}
          {saveError && <p className="text-sm text-destructive">{saveError}</p>}
          {jobDone && (
            <p className="text-sm text-muted-foreground">
              Saved: <span className="font-medium text-foreground">{jobPost?.title}</span> (#{jobPost?.job_post_id}) —{" "}
              {linesToList(skillsText.replace(/,/g, "\n")).length} skill entities · {educationLevel} · {experienceLevel}
            </p>
          )}
        </Section>

        <Section step={3} title="Publish job post" state={published ? "done" : jobDone ? "active" : "pending"}>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={!jobDone || publishBusy || published} onClick={() => void publish()}>
              {publishBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
              Publish to Website
            </Button>
            {published && <span className="text-sm text-success">Live — applicants can apply to this post.</span>}
            {jobDone && (
              <Button variant="ghost" size="sm" className="cursor-pointer text-destructive" onClick={() => void deleteTestPost()}>
                Delete test job post
              </Button>
            )}
          </div>
          {publishError && <p className="text-sm text-destructive">{publishError}</p>}
        </Section>

        <Section step={4} title="Upload applicant files + screen (real NLP)" state={result ? "done" : published ? "active" : "pending"}>
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <div className="space-y-1">
              <Label htmlFor="resume-file">Resume file</Label>
              <Input id="resume-file" type="file" accept={ACCEPT} onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="doc-type">Document type</Label>
              <select
                id="doc-type"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={docType}
                onChange={(e) => setDocType(e.target.value as (typeof DOC_TYPES)[number])}
              >
                {DOC_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="doc-file">Supporting document (optional)</Label>
            <Input id="doc-file" type="file" accept={ACCEPT} onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="expected-email">Expected email (accuracy check, optional)</Label>
              <Input id="expected-email" value={expectedEmail} onChange={(e) => setExpectedEmail(e.target.value)} placeholder="ana.reyes@example.com" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="expected-phone">Expected phone (accuracy check, optional)</Label>
              <Input id="expected-phone" value={expectedPhone} onChange={(e) => setExpectedPhone(e.target.value)} placeholder="+63 917 555 0142" />
            </div>
          </div>
          <Button disabled={!published || !resumeFile || screenBusy} onClick={() => void runScreening()}>
            {screenBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}
            {screenBusy ? "Screening with real NLP…" : "Upload + screen"}
          </Button>
          {screenError && <p className="text-sm text-destructive">{screenError}</p>}
        </Section>

        {result && (
          <Section step={5} title="Overall screening result" state="done">
            <ScreeningStageStepper key={runId} events={result.stage_events} autoplay />
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-lg font-semibold tabular-nums">{result.match_score ?? "—"}%</p>
              <p className="text-sm font-medium">{result.screening_status ?? result.processing_status}</p>
              {result.alternative_job?.title && (
                <p className="text-sm text-muted-foreground">
                  Stronger match: {result.alternative_job.title} ({result.alternative_job.alternative_match_score}%)
                </p>
              )}
              {checkChip("email", emailOk)}
              {checkChip("phone", phoneOk)}
            </div>
            {result.matched_summary && <p className="text-sm text-muted-foreground">{result.matched_summary}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Extracted profile</p>
                <p className="mt-1 text-sm">
                  {personal?.name ?? "—"} · {personal?.email ?? "—"} · {personal?.phone ?? "—"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Skills: {(result.profile?.skills ?? []).join(", ") || "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Education: {(result.profile?.education ?? []).join(", ") || "—"} · Certs:{" "}
                  {(result.profile?.certifications ?? []).join(", ") || "—"}
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Requirement match</p>
                <p className="mt-1 text-xs">
                  <span className="text-success">Matched:</span> {matchedSkills.join(", ") || "—"}
                </p>
                <p className="text-xs">
                  <span className="text-destructive">Missing:</span> {missingSkills.join(", ") || "—"}
                </p>
              </div>
            </div>
            {result.preview_documents && result.preview_documents.length > 0 && (
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Supporting documents
                </p>
                {result.preview_documents.map((doc) => (
                  <p key={doc.applicant_document_id} className="mt-1 text-sm">
                    {doc.doc_type} — {doc.verification_status}
                    {doc.verification_result?.summary ? (
                      <span className="text-muted-foreground"> · {doc.verification_result.summary}</span>
                    ) : null}
                  </p>
                ))}
              </div>
            )}
            {(result.screening_reasons?.length ?? 0) > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {result.screening_reasons?.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            )}
          </Section>
        )}
      </div>
    </div>
  );
}
