# Applicant Management UX Refinements, Schedule Navigation & Final Evaluation Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver all 10 Applicant Management UI/UX refinements, Interview Schedule calendar/filter upgrades, Final Stage Queue 1-row actions & filters, Contact/Documents & Activity tab improvements, 10 modernized responsive modals, and separately weighted Initial + Final Interview scoring with full-result inspection.

**Architecture:** Backend adds `final_interview_required`, `final_interview_score`, and `final_interview_result` to `applicant_evaluations` and splits the 30% interview weight into 15% Initial + 15% Final when Final Interview is required. Frontend extracts focused components under `frontend/src/components/applicants/` (`InterviewCalendarView.tsx`, `ApplicantActivitySections.tsx`, `FinalEvaluationFullResultDialog.tsx`) and wires all queues, filters, navigation, and modals in `ApplicantManagement.tsx`.

**Tech Stack:** Laravel 12, PHP 8.2+, MySQL/SQLite tests, React 19, TypeScript 5.8, Tailwind CSS 4, shadcn/ui (Radix).

**Spec:** `docs/superpowers/specs/2026-12-02-applicant-management-ux-refinements-design.md`

## Global Constraints

- Non-Final-Interview positions must keep `Screening 20%`, `Interview 30%`, `Assessment 25%`, `Practical 25%`.
- Follow `.agent/skills/impeccable/reference/craft-floor.md` (no decorative eyebrow kickers above headings, proper contrast, accessible focus rings, tabular numerals, responsive composition).
- Backend tests must pass via `php artisan test`; frontend must pass `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `impeccable detect --json`.

---

### Task 1: Backend — Separate Initial & Final Interview Weights + Persistence

**Files:**
- Create: `backend-laravel/database/migrations/2026_12_02_000001_add_final_interview_fields_to_applicant_evaluations.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/config/config.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Services/FinalEvaluationScoreService.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Models/FinalEvaluation.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Resources/FinalEvaluationResource.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php`
- Test: `backend-laravel/tests/Unit/FinalEvaluationScoreServiceTest.php`
- Test: `backend-laravel/tests/Feature/FinalEvaluationRoundTest.php`

- [ ] **Step 1:** Update `FinalEvaluationScoreServiceTest.php` and `FinalEvaluationRoundTest.php` with tests for separate Initial (15%) and Final (15%) interview weights when `finalInterviewRequired = true`, plus non-Final backward compatibility (30%).
- [ ] **Step 2:** Run `php artisan test tests/Unit/FinalEvaluationScoreServiceTest.php tests/Feature/FinalEvaluationRoundTest.php` to confirm the new assertions fail before implementation.
- [ ] **Step 3:** Create migration adding `final_interview_required`, `final_interview_score`, `final_interview_result` to `applicant_evaluations`, and run `php artisan migrate`.
- [ ] **Step 4:** Update `config.php`, `FinalEvaluationScoreService::calculate(...)`, `FinalEvaluation`, `FinalEvaluationResource`, and `FinalEvaluationController::buildPreview` & `store`.
- [ ] **Step 5:** Run all Final Evaluation & Final Interview tests (`FinalEvaluationScoreServiceTest`, `FinalEvaluationRoundTest`, `FinalInterviewAssessmentTest`, `FinalInterviewBookingTest`, `FinalInterviewReturnTest`) and confirm 100% pass.

---

### Task 2: Frontend Types & API Contracts

**Files:**
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/data/applicants.ts`
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx` (`transformApiFinalEvaluation`, `finalSnapshotFor`, `saveFinalEvaluation`)

- [ ] **Step 1:** Add `final_interview_required`, `final_interview_score`, `final_interview_result`, `initial_interview_score`, `initial_interview_result` to `ApiFinalEvaluation` and `ApiFinalEvaluationPreview` in `frontend/src/lib/api.ts`.
- [ ] **Step 2:** Add `finalInterviewRequired`, `finalInterviewScore`, `finalInterviewResult` to `FinalEvaluationRow` and `FINAL_EVALUATION_WEIGHTS` (`initialInterview: 15`, `finalInterview: 15`) in `frontend/src/data/applicants.ts`.
- [ ] **Step 3:** Update `transformApiFinalEvaluation` and `finalSnapshotFor` in `ApplicantManagement.tsx` to distinguish `round === "Initial"` vs `round === "Final"` cleanly.

---

### Task 3: Extract `InterviewCalendarView.tsx` (Month, Week, 12-Month Year Picker & Slot Focus)

**Files:**
- Create: `frontend/src/components/applicants/InterviewCalendarView.tsx`
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`

- [ ] **Step 1:** Build `InterviewCalendarView` with:
  - Unified header in both Month & Week views: `<` prev, clickable `Month Year` button (`December 2026` + week range badge in Week view), `>` next, `Today` button.
  - `yearView` toggle (modeled on `ScheduleRecordsModal.tsx`): `< Year >` bar + 12-month grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`) with booking indicators/counts. Clicking a month jumps to that month; clicking a day jumps `interviewWeekAnchor` and opens Week view.
  - Week grid vertical auto-scroll to `focusedInterviewId`'s exact `top` offset and highlight ring (`ring-2 ring-primary ring-offset-2`).
  - Clicking a booked interview block calls `onSelectInterview(iv)` (which opens **Book an Interview**, never `previewApplicant`).
- [ ] **Step 2:** Wire `InterviewCalendarView` into `ApplicantManagement.tsx`, update `viewScheduledInCalendar(a)` to locate the applicant's interview week/time & highlight it, and update `rescheduleInterview` / locked-booking handling so clicking any booked block opens **Book an Interview**.

---

### Task 4: Final Stage Queue (1-Row Actions + Filters), Interview Schedule Filters & Schedule Click Fix, History Back Button

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`

- [ ] **Step 1:** **Final Stage Queue 1-row Actions & Filters:**
  - Set `min-w-[1140px]`, widen `Action` column to `26%`, use `flex flex-nowrap items-center justify-end gap-1`, and keep all buttons `whitespace-nowrap shrink-0`.
  - Add Position and Final Status dropdown filters right of the searchbar (`finalPositionFilter`, `finalStatusFilter`) + `Clear` button.
- [ ] **Step 2:** **Interview Schedule Filters & Schedule Click Fix:**
  - Replace the 10-stage & `"Perfect for the Job"` dropdowns in the `Interview schedule` card with Interview-Schedule-focused filters: Position, Schedule Status (`Needs Scheduling`, `Scheduled`, `Scheduled Today`, `Awaiting Facility`, `Completed`, `Cancelled`, `No Show`), Round (`Initial`, `Final`), and Interview Result (`Passed`, `Failed`, `Awaiting Evaluation`, plus `Blocked`/`Archived` when `showArchivedAndBlocked` is active).
  - Fix the table's `Schedule` button (`line 15200`) to open **Book an Interview** directly instead of `openReview(a)`.
- [ ] **Step 3:** **View History Back Button:**
  - Track `lastTabBeforeHistory` when switching to `"history"` and render a `<Button variant="outline" size="sm">` Back button in the `History & Audit` header.

---

### Task 5: Documents & Contact Alignment + Unified Activity Tab

**Files:**
- Create: `frontend/src/components/applicants/ApplicantActivitySections.tsx`
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`

- [ ] **Step 1:** Align Contact and Documents card borders (`lg:items-stretch` + `h-full`) in `ApplicantViewScreen`.
- [ ] **Step 2:** Update `ApplicantDocumentsCard` to accept `resumeOriginalName` and `resumeDate` (`appliedAt`), render the `Resume` row with `ScreeningDocIcon`, filename, `Resume · <Date>`, and `Open`, and add an explicit `Supporting Documents` label above the supporting docs list.
- [ ] **Step 3:** Create `ApplicantActivitySections.tsx` (`ApplicationHistorySection` + `ActivityTimelineSection`) with calm, uncrowded cards, consistent date/time/actor formatting, semantic indicators, and `"Show all"` expansion; wire into both `ApplicantViewScreen` and the right-side quick drawer.

---

### Task 6: Modernize All 10 Modals + Final Evaluation Final Interview & Full Result Inspection

**Files:**
- Create: `frontend/src/components/applicants/FinalEvaluationFullResultDialog.tsx`
- Modify: `frontend/src/components/applicants/InterviewEvaluationForm.tsx`
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`

- [ ] **Step 1:** Create `FinalEvaluationFullResultDialog.tsx` to render full, uncrowded inspection views for:
  - **Resume Screening** (using `ScreeningResultHero`, `ScreeningVerificationImpact`, `RequirementMatchPanel`, `ResumeInfoPanel`, `ScreeningResumeDocsMatchDetail`)
  - **Initial Interview** & **Final Interview** (full criteria ratings, comments, remarks, outcome, verdict, date)
  - **Assessment Test** (score, passing threshold, full questions & answers)
  - **Practical Assessment** (task title, criteria ratings, comments, remarks, verdict)
  - **Final Evaluation Result** (weighted calculation table, stage chips, recommendation, remarks, evaluator, offer state).
- [ ] **Step 2:** Update `finalEvalTopSection`, `finalEvalProcessPreview`, `finalizing` dialog, and `viewingFinal` dialog to include **Initial Interview** + **Final Interview** (when required) with separate weights, clean summary cards, and **"View Full Result"** buttons on every applicable stage.
- [ ] **Step 3:** Modernize and polish all remaining modals (`InterviewEvaluationForm`, Start Interview, Start Zoom Room, Interview Result, Assessment Test Result + Test & Answers, Practical Assessment, Practical Assessment Result, Book an Interview [with locked read-only view], Move to Specific Stage, Block Applicant, Archive Applicant) following `craft-floor.md` (no eyebrow kickers, clean header/body/footer separation, responsive grids, clear state badges).

---

### Task 7: Verification

- [ ] **Step 1:** Run `cd backend-laravel && php artisan test tests/Unit/FinalEvaluationScoreServiceTest.php tests/Feature/FinalEvaluationRoundTest.php tests/Feature/FinalInterviewAssessmentTest.php tests/Feature/FinalInterviewBookingTest.php tests/Feature/FinalInterviewReturnTest.php`.
- [ ] **Step 2:** Run `cd frontend && npx tsc --noEmit && npm run lint && npm run build`.
- [ ] **Step 3:** Run `impeccable.cmd detect --json` on `frontend/src/components/modules/ApplicantManagement.tsx` and the new components under `frontend/src/components/applicants/`.
