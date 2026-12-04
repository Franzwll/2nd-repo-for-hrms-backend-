import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  User,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  Applicant,
  AssessmentTestRow,
  FinalEvaluationRow,
  PracticalTestRow,
} from "@/data/applicants";
import { cn } from "@/lib/utils";

export interface InterviewAssessmentDetail {
  scores: Record<string, number | undefined>;
  comments?: Record<string, string>;
  total: number;
  outcome: string;
  result: string;
  date: string;
  remarks: string;
  round?: string;
}

export type FullResultTarget =
  | {
      kind: "screening";
      applicant: Applicant;
      screeningScore: number | null;
      screeningStatus: string | null;
      screeningApplicable?: boolean | undefined;
    }
  | {
      kind: "initial_interview";
      applicant: Applicant;
      assessment: InterviewAssessmentDetail | null;
      fallbackScore: number | null;
      fallbackResult: string | null;
    }
  | {
      kind: "final_interview";
      applicant: Applicant;
      assessment: InterviewAssessmentDetail | null;
      fallbackScore: number | null;
      fallbackResult: string | null;
    }
  | {
      kind: "assessment_test";
      applicant: Applicant;
      test: AssessmentTestRow | null;
      fallbackScore: number | null;
      fallbackResult: string | null;
    }
  | {
      kind: "practical_assessment";
      applicant: Applicant;
      practical: PracticalTestRow | null;
      fallbackScore: number | null;
      fallbackResult: string | null;
    }
  | {
      kind: "final_evaluation";
      applicant: Applicant;
      finalEvaluation: FinalEvaluationRow;
    };

export function FinalEvaluationFullResultDialog({
  target,
  onClose,
}: {
  target: FullResultTarget | null;
  onClose: () => void;
}) {
  if (!target) return null;

  const verdictBadge = (result?: string | null) => {
    if (!result) return null;
    const passed = /passed|recommended|fit/i.test(result) && !/not/i.test(result);
    return (
      <Badge
        variant="outline"
        className={cn(
          passed
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-destructive/40 bg-destructive/10 text-destructive",
        )}
      >
        {result}
      </Badge>
    );
  };

  const titleAndIcon = (() => {
    switch (target.kind) {
      case "screening":
        return { title: "Resume Screening — Full Result", Icon: FileText };
      case "initial_interview":
        return { title: "Initial Interview — Full Result", Icon: User };
      case "final_interview":
        return { title: "Final Interview — Full Result", Icon: User };
      case "assessment_test":
        return { title: "Assessment Test — Full Result", Icon: ClipboardCheck };
      case "practical_assessment":
        return { title: "Practical Assessment — Full Result", Icon: GraduationCap };
      case "final_evaluation":
        return { title: "Final Evaluation — Full Result", Icon: Award };
    }
  })();

  const HeaderIcon = titleAndIcon.Icon;

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <HeaderIcon className="h-5 w-5 text-primary" />
            {titleAndIcon.title}
          </DialogTitle>
          <DialogDescription>
            {target.applicant.name} · {target.applicant.position} ({target.applicant.id})
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1 text-sm">
          {target.kind === "screening" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Screening Status</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-base font-semibold text-foreground">
                      {target.screeningApplicable === false
                        ? "Not applicable (no resume)"
                        : (target.screeningStatus ?? "Screened")}
                    </span>
                    {target.screeningStatus && verdictBadge(target.screeningStatus)}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-muted-foreground">Role Fit Score</p>
                  <p className="font-display text-2xl font-bold tabular-nums text-primary">
                    {target.screeningApplicable === false
                      ? "—"
                      : target.screeningScore != null
                        ? `${Math.round(target.screeningScore)}%`
                        : "—"}
                  </p>
                </div>
              </div>

              {target.applicant.summary && (
                <div className="space-y-1.5 rounded-lg border border-border/60 p-3.5">
                  <p className="text-xs font-semibold text-foreground">Screening Summary</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {target.applicant.summary}
                  </p>
                </div>
              )}

              {(target.applicant.breakdown?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">Criteria Breakdown</p>
                  <div className="divide-y divide-border/60 rounded-lg border border-border/60">
                    {target.applicant.breakdown.map((b) => (
                      <div
                        key={b.criterion}
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
                      >
                        <span className="font-medium text-foreground">{b.criterion}</span>
                        <span className="font-semibold tabular-nums text-primary">
                          {Math.round(b.score)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(target.applicant.entities?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">Extracted Profile Details</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {target.applicant.entities.map((ent, idx) => (
                      <div
                        key={`${ent.label}-${idx}`}
                        className="rounded-lg border border-border/60 px-3 py-2 text-xs"
                      >
                        <p className="text-[0.65rem] font-semibold text-muted-foreground">
                          {ent.label}
                        </p>
                        <p className="mt-0.5 text-foreground">{ent.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(target.applicant.flags?.length ?? 0) > 0 && (
                <div className="space-y-1.5 rounded-lg border border-border/60 p-3.5">
                  <p className="text-xs font-semibold text-foreground">
                    Screening Notes &amp; Flags
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {target.applicant.flags.map((flag, idx) => (
                      <Badge key={idx} variant="outline" className="text-[0.68rem]">
                        {flag}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {(target.kind === "initial_interview" || target.kind === "final_interview") && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {target.kind === "final_interview" ? "Final Round" : "Initial Round"}
                    </span>
                    {verdictBadge(target.assessment?.result ?? target.fallbackResult)}
                    {target.assessment?.outcome && (
                      <Badge variant="outline">{target.assessment.outcome}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {target.assessment?.date
                      ? `Interviewed ${target.assessment.date}`
                      : "Date not recorded"}
                  </p>
                </div>
                <p className="font-display text-3xl font-bold tabular-nums text-primary">
                  {(target.assessment?.total ?? target.fallbackScore) != null
                    ? `${Math.round(target.assessment?.total ?? target.fallbackScore ?? 0)}%`
                    : "—"}
                </p>
              </div>

              {target.assessment ? (
                <>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-foreground">Competency Breakdown</p>
                    <div className="divide-y divide-border/60 rounded-lg border border-border/60">
                      {Object.entries(target.assessment.scores ?? {}).map(([criterion, score]) => (
                        <div key={criterion} className="space-y-1 px-3.5 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground">{criterion}</span>
                            <span className="text-xs font-semibold tabular-nums text-primary">
                              {score != null ? `${score} / 5` : "—"}
                            </span>
                          </div>
                          {target.assessment?.comments?.[criterion] && (
                            <p className="text-xs text-muted-foreground">
                              {target.assessment.comments[criterion]}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  {target.assessment.remarks && (
                    <div className="space-y-1 rounded-lg border border-border/60 p-3.5">
                      <p className="text-xs font-semibold text-foreground">Assessor Remarks</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {target.assessment.remarks}
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  Detailed competency breakdown is not loaded for this interview.
                </p>
              )}
            </>
          )}

          {target.kind === "assessment_test" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {target.test?.title ?? "Assessment Test"}
                    </span>
                    {verdictBadge(target.test?.result ?? target.fallbackResult)}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {target.test
                      ? `Passing score: ${target.test.passing}% · Recorded ${target.test.date}`
                      : "No test details recorded"}
                  </p>
                </div>
                <p className="font-display text-3xl font-bold tabular-nums text-primary">
                  {(target.test?.total ?? target.fallbackScore) != null
                    ? `${Math.round(target.test?.total ?? target.fallbackScore ?? 0)}%`
                    : "—"}
                </p>
              </div>

              {target.test?.remarks && (
                <div className="space-y-1 rounded-lg border border-border/60 p-3.5">
                  <p className="text-xs font-semibold text-foreground">Assessor Remarks</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {target.test.remarks}
                  </p>
                </div>
              )}

              {(target.test?.questions?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Question Breakdown ({target.test?.questions.length})
                  </p>
                  <div className="divide-y divide-border/60 rounded-lg border border-border/60">
                    {target.test?.questions.map((q, idx) => {
                      const earned = target.test?.scores[String(idx)] ?? 0;
                      const fullMarks = earned >= q.points;
                      return (
                        <div key={idx} className="space-y-1 px-3.5 py-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium text-foreground">
                              {idx + 1}. {q.title ? `${q.title}: ` : ""}
                              {q.question}
                            </p>
                            <span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums">
                              {fullMarks ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5 text-destructive" />
                              )}
                              {earned} / {q.points}
                            </span>
                          </div>
                          {q.scenario && (
                            <p className="text-[0.7rem] text-muted-foreground">{q.scenario}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {target.kind === "practical_assessment" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {target.practical?.taskTitle ?? "Practical Assessment"}
                    </span>
                    {verdictBadge(target.practical?.result ?? target.fallbackResult)}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {target.practical?.date
                      ? `Evaluated ${target.practical.date}`
                      : "Date not recorded"}
                  </p>
                </div>
                <p className="font-display text-3xl font-bold tabular-nums text-primary">
                  {(target.practical?.total ?? target.fallbackScore) != null
                    ? `${Math.round(target.practical?.total ?? target.fallbackScore ?? 0)}%`
                    : "—"}
                </p>
              </div>

              {target.practical && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">Criteria Scores</p>
                  <div className="divide-y divide-border/60 rounded-lg border border-border/60">
                    {target.practical.criteria.map((c, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <span className="font-medium text-foreground">{c.criterion}</span>
                        <span className="font-semibold tabular-nums text-primary">
                          {target.practical?.scores[String(idx)] ?? 0} / {c.maxPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {target.practical?.remarks && (
                <div className="space-y-1 rounded-lg border border-border/60 p-3.5">
                  <p className="text-xs font-semibold text-foreground">Assessor Remarks</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {target.practical.remarks}
                  </p>
                </div>
              )}
            </>
          )}

          {target.kind === "final_evaluation" && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {target.finalEvaluation.recommendation}
                    </span>
                    {verdictBadge(target.finalEvaluation.recommendation)}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Evaluated {target.finalEvaluation.date}
                    {target.finalEvaluation.recommendedPositionTitle
                      ? ` · Recommended for ${target.finalEvaluation.recommendedPositionTitle}`
                      : ""}
                  </p>
                </div>
                <p className="font-display text-3xl font-bold tabular-nums text-primary">
                  {(target.finalEvaluation.overallScoreRounded ??
                    target.finalEvaluation.overallScore) != null
                    ? `${Math.round(
                        target.finalEvaluation.overallScoreRounded ??
                          target.finalEvaluation.overallScore ??
                          0,
                      )}%`
                    : "—"}
                </p>
              </div>

              {(target.finalEvaluation.scoreBreakdown?.length ?? 0) > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">Weighted Score Breakdown</p>
                  <div className="divide-y divide-border/60 rounded-lg border border-border/60">
                    {target.finalEvaluation.scoreBreakdown?.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-medium text-foreground">{item.label}</span>
                          <span className="ml-2 text-muted-foreground">
                            (Weight {item.weight}%)
                          </span>
                        </div>
                        <div className="text-right tabular-nums">
                          {item.applied ? (
                            <span className="font-semibold text-foreground">
                              {item.score != null ? `${Math.round(item.score)}%` : "—"}
                              {item.contribution != null && (
                                <span className="ml-1.5 text-muted-foreground">
                                  ({item.contribution.toFixed(2)} pts)
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Not applied</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {target.finalEvaluation.overallRemarks && (
                <div className="space-y-1 rounded-lg border border-border/60 p-3.5">
                  <p className="text-xs font-semibold text-foreground">Overall Remarks</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {target.finalEvaluation.overallRemarks}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
