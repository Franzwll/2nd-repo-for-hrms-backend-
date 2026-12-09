# Final Interview — Design

Date: 2026-11-22
Status: awaiting approval

## Intent

System testing found one interview round only. HR needs two rounds: an
**Initial** interview for every applicant, and a **Final** interview for
high-level roles only. The Final interview must be gated per position, visible
in the applicant profile and the Recruitment Pipeline Tracker, and its score
must replace the Initial score in the Final Evaluation when the position
requires it.

## Goals

1. `requires_final_interview` toggle on Position, beside the Assessment and
   Practical toggles, copied down to `job_posts` on save.
2. New pipeline stage `Final Interview`, after `Practical Test` and before
   `Final Evaluation`.
3. Final interview reuses the full interview scheduling engine: date, time,
   mode, interviewer, Zoom link, notes, reschedule, cancel.
4. Initial interview stays required for every applicant. Final interview is
   additional, never a replacement of the Initial row.
5. Final Evaluation uses the Final-round score when the position requires it,
   and the Initial-round score otherwise. Weights stay 20/30/25/25.
6. Final Evaluation is blocked until the Final interview has a `Passed`
   result when required.
7. Visible in: applicant profile rail and panel, pipeline tracker tab, row
   actions, right-drawer profile, and the Final Evaluation queue.

## Non-goals

- No separate scheduling table or controller.
- No new Zoom integration, no new reminder system.
- No change to scoring weights.
- No change to non-required positions: they keep the single Initial round.
- No bulk data rewrite of existing applicants.

## Constraints

- `applicants.stage` is guarded by a DB CHECK constraint. Every stage change
  needs a migration that drops and recreates the constraint.
- Stage order is duplicated in three places and must stay in sync:
  - `Modules/ApplicantManagement/app/Models/Applicant.php:338-350`
  - `Modules/ApplicantManagement/app/Http/Controllers/ApplicantManagementController.php:1019-1029`
  - `frontend/src/components/modules/ApplicantManagement.tsx:357-367`
- Interview results live in `applicant_evaluations` with
  `eval_type = 'interview_assessment'`, not on the `interviews` row. The score
  side needs a round discriminator too.
- Existing `interviews` and interview-assessment rows must default to
  `Initial`.

## Approaches

**A. One `interviews` table with a `round` column, plus a `round` column on
the interview assessment record. Chosen.**

- Reuses scheduling, Zoom, reschedule, cancel, notes, and reminders.
- One query path for both rounds; the profile and tracker only need a round
  filter.
- Cost: migration on `interviews` and `applicant_evaluations`, plus round
  plumbing through controllers, resources, and score selection.

**B. Separate `final_interviews` table and controller. Rejected.**

- Duplicates the scheduling and Zoom code, splits profile and tracker logic
  into two paths, and doubles the surface for bugs. Same behavior, more code.

## Decisions

| # | Decision |
|---|----------|
| 1 | `interviews.round` varchar(10), `Initial` or `Final`, default `Initial`, CHECK constraint. Existing rows default `Initial`. |
| 2 | A Final interview is a **new row** for the same applicant with `round = 'Final'`. The Initial row is never overwritten or deleted when the Final is created. |
| 3 | `applicant_evaluations.round` varchar(10), nullable, used only for `interview_assessment` rows. Backfill existing rows to `Initial`. |
| 4 | Stage order becomes: Screened 0, Accepted 1, Interview Scheduled 2, Assessed 3, Assessment Test 4, Practical Test 5, Final Interview 6, Final Evaluation 7, Offer 8, Hired 9. |
| 5 | Scheduling a Final interview moves the applicant to stage `Final Interview`. Passing it keeps the stage at `Final Interview`; the Final Evaluation moves it to `Final Evaluation`. Failing it rejects the applicant, same as the Initial round. |
| 6 | Requirement resolution: `positions.requires_final_interview`, with `job_posts.requires_final_interview` as the legacy copy. No global switch. Default false. |
| 7 | Score source: when required, the Final Evaluation reads the latest `interview_assessment` with `round = 'Final'`; otherwise the latest with `round = 'Initial'`. |
| 8 | Gate: when required, Final Evaluation returns 422 unless a Final-round interview assessment exists with `result = 'Passed'`. Message names the missing step. |
| 9 | `fit_score` keeps syncing from the Initial assessment only, so an applicant's fit score is not overwritten by the Final round. |
| 10 | Tracker shows a `Final Interview` tab always; count is 0 when no applicant is in that stage. Simpler than a conditional tab, and matches the existing tab model. |
| 11 | Return-to-pipeline: `Final Interview` joins the order map and cleanup. Returning to `Final Interview` deletes the Final evaluation and later records, deletes the Final-round assessment, and **resets the existing Final booking to `Scheduled`** — the same branch the Initial path already uses at `ApplicantManagementController.php:1264-1267`. No duplicate booking is created. |
| 12 | `rejectedAtStage()` treats a surviving Final-round assessment as `Final Interview`, checked before the generic interview check. |
| 13 | The Final interview is never auto-scheduled. HR schedules it from the profile or row action. |
| 14 | Booking guard is one booking per applicant **per round**, not one per applicant. `InterviewController`'s existing "can only be scheduled once" check becomes round-scoped. |
| 15 | Booking preconditions, mirroring the test gates: Initial assessment `Passed`, plus Assessment Test `Passed` when required, plus Practical Test `Passed` when required. Booking is allowed only from stages `Assessed`, `Assessment Test`, or `Practical Test`; from `Offer`, `Hired`, or `Rejected` it returns 422. |
| 16 | Cancel (`status = Cancelled`) keeps the stage at `Final Interview`; HR can rebook. `DELETE /interviews/{id}` stays allowed and also keeps the stage. No hardcoded fallback to `Screened` for the Final round. |
| 17 | Toggle off while an applicant sits at `Final Interview`: **no bulk rewrite**. Readiness for the Final Evaluation accepts stage `Final Interview` and ignores the Final requirement when the flag is off, so the applicant can finish normally. Backend gate already keys off the flag. |
| 18 | The persisted Final Evaluation records the round it used as `interview_round` inside `score_breakdown_json`. No new column, no `FinalEvaluationResource` change. |
| 19 | The existing "interview assessment Passed" gate pins to `round = 'Initial'`. The Final gate is separate. `Applicant::assessment()` / `latestOfMany` must not be used for either gate — use explicit round-scoped queries. |
| 20 | A Final-round assessment cannot be recorded without an Initial-round assessment on the applicant; the controller returns 422. Initial stays mandatory. |

## Data model

```
interviews
  + round  VARCHAR(10) NOT NULL DEFAULT 'Initial'
    CHECK (round IN ('Initial','Final'))
    index (applicant_id, round)

applicant_evaluations
  + round  VARCHAR(10) NULL
    CHECK (round IS NULL OR round IN ('Initial','Final'))

positions
  + requires_final_interview  BOOLEAN NOT NULL DEFAULT 0

job_posts
  + requires_final_interview  BOOLEAN NOT NULL DEFAULT 0
```

## Backend changes

- Migration: add `round` to `interviews`; add `round` to
  `applicant_evaluations` and backfill `interview_assessment` rows to
  `Initial`; add the two position/job-post flags; extend the stage CHECK.
- `Interview` model: `round` fillable, cast, `scopeRound`.
- `InterviewController`: accept `round` on create and update; round-scope
  the duplicate-booking guard; apply the booking preconditions from decision
  15; set stage `Final Interview` for a Final booking; reschedule and cancel
  keep the stage unchanged.
- `ApplicantAssessmentController`: accept `round`; reject a Final-round
  assessment when no Initial assessment exists; on `Failed`, reject for
  either round; on `Passed`, only advance to `Assessed` for `Initial`.
- `ApplicantAssessment` model: `round` fillable, default `Initial` on create
  when absent.
- `FinalEvaluationController`: resolve requirement from position/job post;
  select the correct round score; pin the Initial gate to `round = 'Initial'`;
  add the Final-round gate; write `interview_round` into
  `score_breakdown_json`; expose the round source in the preview payload.
- `FinalEvaluationScoreService`: unchanged. The caller passes the selected
  interview score.
- `Applicant::assessment()` and any `latestOfMany` interview lookups used by
  gates must be replaced with explicit round-scoped queries.
- `PositionController`, `StorePositionRequest`, `UpdatePositionRequest`,
  `PositionResource`, `Position` model: add the flag and the copy-down.
- `JobPost` model and `JobPostResource`: add the flag.
- `ApplicantResource`: expose `requires_final_interview`.
- `ApplicantManagementController`: stage order, `rejectedAtStage`,
  `performReturnCleanup`, and the return-stage validation.
- `AssessmentResource`: expose `round`.

## Frontend changes

- `CoreHCM.tsx`: third `Switch` in the Edit Position block, state and
  baseline variables, `posHasChanges`, create/update payload, and the UI
  mapping. Same shape as the two existing toggles.
- `ApplicantManagement.tsx`:
  - Stage order and return-stage labels.
  - Profile rail: add a Final Interview node, only when the position requires
    it.
  - Profile panel: scheduling form and assessment form, reusing the Initial
    interview components with `round = 'Final'`.
  - Tracker: `Final Interview` tab and count.
  - Row actions: Schedule final interview, View final result.
  - Readiness: `readyForFinal` requires a passed Final-round assessment when
    required.
  - Auto-advance and milestone redirect: skip the Final interview when not
    required.
  - Right-drawer profile: same requirement computation.
  - Final Evaluation queue: show the round source and block when missing.
- `data/applicants.ts`: read `requiresFinalInterview` directly from the API flag. No title fallback list — unlike Assessment/Practical, no positions are designated by title.
- `lib/api.ts`: add the flags and `round` to the relevant types.

## Edge cases

- Toggle turned on while an applicant is already past `Assessed`: the Final
  Evaluation gate blocks and asks HR to schedule the Final interview. No
  automatic backfill.
- Final interview failed: applicant is Rejected, with `rejected_at` set and
  the normal cooldown rule applied.
- Final interview cancelled: stage stays `Final Interview`; HR rebooks. A
  deleted Final booking also leaves the stage unchanged.
- Position toggled off after a Final interview exists: the Final evaluation
  ignores the Final round and uses the Initial score. The record is kept, and
  an applicant already at `Final Interview` can still complete the evaluation.
- Return to pipeline below `Final Interview`: the Final-round assessment is
  deleted and the Final booking is reset to `Scheduled`, so a fresh round can
  be scheduled on the same row.

## Migration order

1. Add columns (nullable or defaulted) to `interviews`,
   `applicant_evaluations`, `positions`, `job_posts`.
2. Backfill `applicant_evaluations.round = 'Initial'` for
   `interview_assessment` rows.
3. Drop and recreate the `applicants.stage` CHECK with the new list.
4. Deploy backend, then frontend. No downtime requirement.

## Testing

- Feature: position with the toggle on, no Final interview → Final Evaluation
  returns 422.
- Feature: Final interview Passed → Final Evaluation computes with the Final
  score, not the Initial score.
- Feature: toggle off → Final Evaluation computes with the Initial score.
- Feature: Final interview Failed → applicant Rejected.
- Feature: creating a Final interview does not modify the Initial row.
- Feature: a second Final booking is rejected; a new Final booking after a
  return-to-pipeline reset is accepted.
- Feature: Final booking before the Initial result is rejected.
- Feature: cancel keeps the stage at `Final Interview`.
- Feature: toggle off with an applicant at `Final Interview` still allows the
  Final Evaluation.
- Feature: a Final-round assessment without an Initial assessment is rejected.
- Feature: return-to-pipeline to `Final Interview` clears the Final-round
  assessment and resets the booking to `Scheduled`.
- Unit: score selection picks the latest matching round.
- Unit: `score_breakdown_json.interview_round` records the round used.
- Migration: existing interviews and interview assessments read `Initial`.

## Left to the builder

- Exact component split for the scheduling and assessment forms.
- Icon and copy choices for the new tab and row actions.
- Whether the tracker count includes `Assessed` applicants awaiting a Final
  schedule. Follow the existing `Interview Scheduled` pattern.
