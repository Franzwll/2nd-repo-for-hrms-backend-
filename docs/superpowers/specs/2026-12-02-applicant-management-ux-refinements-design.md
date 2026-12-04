# Applicant Management UX Refinements, Schedule Navigation & Final Evaluation Enhancements — Design

Date: 2026-12-02
Status: approved

## Intent

Upgrade HR workflows in Applicant Management so dense operational queues stay scannable on one row, Interview Schedule navigation mirrors the Employee Portal Weekly Schedule calendar, Resume/Documents and Activity tabs present complete and aligned metadata, all ten workflow modals feel cohesive, uncrowded, and responsive, and Final Evaluation incorporates a separately weighted Final Interview along with full stage-by-stage result inspection.

## Goals

1. **Final Stage Queue 1-row Actions:** Keep all action buttons (`Schedule` / `Reschedule`, `Start` / `Start Zoom` / `Evaluate` / `View final result`, `View result`, `Complete evaluation` / `Send offer` / `Applicant Decision`) on one horizontal row without wrapping below.
2. **Final Stage Queue Dropdown Filters:** Add Position and Final Stage / Status dropdown filters to the right of the Final Stage Queue searchbar, matching sibling queue toolbars.
3. **Interview Schedule Focused Filters:** Replace the legacy 10-stage pipeline and `"Perfect for the Job"` filter options in the Interview Schedule table with Interview-Schedule-specific filters (Position, Schedule Status, Interview Round, Interview Result).
4. **Interview Schedule Calendar & Month-Year Picker:** Add Week-view Month-Year header + prev/next week navigation, and replicate the Employee Portal Weekly Schedule (`ScheduleRecordsModal.tsx`) 12-month `yearView` picker when clicking the Month-Year label in either Month or Week view.
5. **Interview Stage Calendar Locator:** Clicking **Calendar** on any row in the Interview Schedule table switches to the `scheduling` tab in Week view, anchors the calendar to that interview's week/date, scrolls the 24-hour time grid to that booking's time slot, and highlights the booked block.
6. **Direct Book an Interview Navigation:** Clicking **Schedule** in the Interview Schedule table or clicking a booked interview block on the Week calendar opens **Book an Interview** instead of opening Resume Screening Result or the Applicant Profile drawer.
7. **View History Back Navigation:** Track the active stage tab before opening **View History** from `RecruitmentPipelineTracker` and provide a **Back** button inside the History & Audit header to return to the user's previous tab.
8. **Documents & Contact Alignment:** Align the Contact and Documents card borders in the Applicant Profile grid, add an explicit **Supporting Documents** label in `ApplicantDocumentsCard`, and display the Resume row with its file icon, actual filename, and `Resume · <Date>` metadata matching the supporting document format.
9. **Activity Tab Polish & Consistency:** Unify `ApplicationHistorySection` and `ActivityTimelineSection` across both the full Applicant View screen and the right-side quick drawer so both look modern, uncrowded, and consistent.
10. **Modernized Responsive Modals + Final Evaluation Upgrade:**
    - Refine all 10 modals: Start Interview & Start Zoom Interview, Interview Result, Assessment Test Result (plus Test & Answers), Practical Assessment, Practical Assessment Result, Book an Interview, Move to Specific Stage, Block Applicant (Recruitment Restriction), Archive Applicant, and Final Evaluation / View Final Evaluation Result.
    - Give **Initial Interview** and **Final Interview** separate weights in Final Evaluation when a position requires a Final Interview (`Initial 15%` + `Final 15%`, while non-Final positions retain `Interview 30%`).
    - Include **Final Interview** in Final Evaluation (when required by the position) and allow inspecting the **actual whole result** (not just the summary score/verdict) for Resume Screening, Initial Interview, Assessment Test (when required), Practical Assessment (when required), Final Interview (when required), and Final Evaluation Result.

## Non-goals

- Changing weights for positions without Final Interview (`Screening 20%`, `Interview 30%`, `Assessment 25%`, `Practical 25%`).
- Changing the stage progression gates or Zoom SDK integration behavior.
- Altering Employee Portal (`ScheduleRecordsModal.tsx`) itself — it serves only as the visual/interaction pattern reference.

## Constraints

- **Frontend stack:** React 19, TypeScript 5.8, Tailwind CSS 4, shadcn/ui (Radix primitives). Must follow `.agent/skills/impeccable/reference/craft-floor.md` (no decorative eyebrow kickers above headings, proper contrast, accessible focus rings, tabular numerals, responsive layouts, no nested-card clutter).
- **Modular extraction:** Extract new modal/calendar/activity components under `frontend/src/components/applicants/` to avoid bloating `frontend/src/components/modules/ApplicantManagement.tsx` (20,581 lines).
- **Backend compatibility:** Additive API fields on `FinalEvaluationController::buildPreview` and `FinalEvaluationResource` must preserve backward compatibility for rows created before `final_interview_score` existed.
- **Verification:** `npx tsc --noEmit`, `npm run lint`, `npm run build` on `frontend/`, `php artisan test` on `backend-laravel/`, and `impeccable detect --json` on modified frontend targets.

## Approaches Selected

1. **Final Evaluation Weighting (Approach A — Split 30% Interview Allocation):**
   - When `requires_final_interview` is `false`: `screening: 20`, `interview: 30` (Initial), `assessment: 25`, `practical: 25`.
   - When `requires_final_interview` is `true`: `screening: 20`, `interview: 15` (Initial Interview), `final_interview: 15` (Final Interview), `assessment: 25`, `practical: 25`.
   - Weights normalize across applicable stages (excluding Screening when no resume screening exists, Assessment when `!requiresAssessment`, Practical when `!requiresPractical`).
   - Persist `final_interview_required`, `final_interview_score`, and `final_interview_result` columns on `applicant_evaluations` via a Laravel migration and expose them alongside `initial_interview_score` / `initial_interview_result` in `FinalEvaluationController` and `FinalEvaluationResource`.

2. **Full-Result Inspection & Component Extraction (Approach A — Dedicated Inspection View + Extracted Components):**
   - Final Evaluation (`finalizing` and `viewingFinal`) displays clean summary cards for every applicable stage (Resume Screening, Initial Interview, Assessment Test, Practical Assessment, Final Interview, and Final Evaluation Result), each offering a **View Full Result** action that opens a dedicated full-result inspection dialog/drawer showing the complete underlying record (parsed screening extraction/requirements/docs, full interview rubric + comments, full test Q&A, full practical criteria + comments, and full weighted calculation breakdown).
   - Extract reusable UI modules under `frontend/src/components/applicants/`:
     - `InterviewCalendarView.tsx` (Month, Week, and 12-month `yearView` picker + slot highlight/scroll)
     - `ApplicantActivitySections.tsx` (unified `ApplicationHistorySection` + `ActivityTimelineSection`)
     - `FinalEvaluationFullResultModal.tsx` (or shared stage full-result views) & refreshed modal subcomponents.

## Architecture & Component Design

### Backend (`backend-laravel/Modules/ApplicantManagement/`)

1. **Migration (`add_final_interview_snapshot_to_applicant_evaluations`):**
   - Add nullable `final_interview_required` (boolean, default `false`), `final_interview_score` (`decimal(5,2)`), and `final_interview_result` (`string(10)`) to `applicant_evaluations`.
2. **`config/config.php` & `FinalEvaluationScoreService::calculate(...)`:**
   - Add config defaults `'initial_interview' => 15` and `'final_interview' => 15` alongside `'interview' => 30`.
   - Extend `calculate(?float $screening, ?float $interview, ?float $assessment, ?float $practical, bool $practicalRequired, ?bool $assessmentRequired = null, bool $screeningApplicable = true, ?float $finalInterview = null, bool $finalInterviewRequired = false): array`.
   - When `$finalInterviewRequired` is `false`: keep `interview` key (`Interview`, weight `30%`) and mark `final_interview` not applied (`applied: false`).
   - When `$finalInterviewRequired` is `true`: split interview into `interview` (`Initial Interview`, weight `15%`, `applied: true`) and `final_interview` (`Final Interview`, weight `15%`, `applied: true`), failing `complete` if either is `null`.
3. **`FinalEvaluationController.php` & `FinalEvaluation.php` & `FinalEvaluationResource.php`:**
   - In `buildPreview` and `store`: always record `interview_score` / `interview_result` from the **Initial** interview assessment (`$assessment`), and when `$requiresFinalInterview` is `true`, record `final_interview_score` / `final_interview_result` from `$finalAssessment` and pass both into `FinalEvaluationScoreService::calculate(...)`.
   - Expose `final_interview_required`, `final_interview_score`, and `final_interview_result` in `preview`, `store` snapshot, `FinalEvaluation::$fillable`/`$casts`, and `FinalEvaluationResource`.
   - Update `FinalEvaluationScoreServiceTest.php` and `FinalEvaluationRoundTest.php` to verify separate Initial (15%) and Final (15%) weights and backward compatibility when `requires_final_interview` is `false`.

### Frontend (`frontend/src/`)

1. **Final Stage Queue (`ApplicantManagement.tsx`):**
   - Table `min-w-[1140px]`, `Action` column width `26%`, action container `flex flex-nowrap items-center justify-end gap-1`, all buttons `whitespace-nowrap shrink-0`.
   - Add `finalPositionFilter` (`all` | position title) and `finalStatusFilter` (`all` | `awaiting_interview` | `interview_scheduled` | `ready_evaluation` | `evaluated` | `offer_pending` | `hired` | `not_passed`) right beside `finalBoard` searchbar + `Clear` button.
2. **Interview Schedule Filters & Interactions (`ApplicantManagement.tsx`):**
   - Scope `pipelineRows` filter dropdowns in the `Interview schedule` card to:
     - `pipelinePosition` (`All positions`)
     - `interviewScheduleFilter` (`all` | `needs_scheduling` | `scheduled` | `today` | `awaiting_facility` | `completed` | `cancelled` | `no_show`)
     - `interviewRoundFilter` (`all` | `Initial` | `Final`)
     - `interviewResultFilter` (`all` | `passed` | `failed` | `pending`, plus `blocked`/`archived` when `showArchivedAndBlocked` is active).
   - **Calendar button (`viewScheduledInCalendar`):** Finds the applicant's active (or latest) interview, sets `interviewWeekAnchor = iv.date`, `scheduleView = "week"`, `scheduleYearView = false`, sets `focusedInterviewId = iv.id` (plus scroll trigger token), scrolls to `scheduleCalendarRef`, and scrolls `weekScrollRef` to the booking's vertical position while highlighting the block.
   - **Schedule button & Week Calendar block click:**
     - `Schedule` button in the `Interview schedule` table opens **Book an Interview** directly (never `openReview`). For `Screened`, runs `acceptAndSchedule(a)` (marks Accepted and opens `Book an Interview`); for `Accepted`, prefills `schedule` and opens `setBookingFocus(true)`.
     - Clicking any booked interview block in the Week calendar opens **Book an Interview** prefilled with that interview (`rescheduleInterview(iv)` when editable; or opens `Book an Interview` in a clear locked/read-only inspection mode if `isInterviewLocked(iv)` is true).
3. **Interview Schedule Calendar & Year Picker (`InterviewCalendarView.tsx` + `ApplicantManagement.tsx`):**
   - Unified calendar header in both **Month** and **Week** views: `<` prev button, clickable **Month Year** label (`December 2026`, plus week range subtitle in Week view), `>` next button, and `Today` button.
   - Clicking **Month Year** toggles `scheduleYearView`, rendering `< Year >` and a 3-column (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`) 12-month mini-calendar grid modeled on `ScheduleRecordsModal.tsx`, showing interview counts/highlights per day. Clicking a month jumps to that month; clicking a day jumps `interviewWeekAnchor` to that day and opens Week view.
4. **Recruitment Pipeline Tracker Back Button:**
   - Track `lastTabBeforeHistory` whenever `setTab("history")` is invoked (default `"ranking"`).
   - Render a **Back** button (`Back to <Previous Stage>`) in the `History & Audit` card header (and allow returning cleanly from `RecruitmentPipelineTracker`).
5. **Applicant Documents & Contact Alignment:**
   - Change Profile tab grid to `lg:items-stretch` and give both Contact and `ApplicantDocumentsCard` `h-full` so card borders align at identical heights.
   - Pass `resumeOriginalName` and `appliedAt` (or `screenedAt`/`createdAt`) into `ApplicantDocumentsCard`.
   - Inside `ApplicantDocumentsCard`, label the top section **`Resume`** and render `<ScreeningDocIcon docType="resume" label="RES" />` + filename + `Resume · <Month Day, Year>` + `Open`, and label the bottom section **`Supporting Documents`** above the supporting docs list.
6. **Unified Activity Tab (`ApplicantActivitySections.tsx`):**
   - Extract `ApplicationHistorySection` and `ActivityTimelineSection` and use them identically in both `ApplicantViewScreen` and the right-side quick profile drawer.
   - Use clean spaced cards on a single vertical rail, semantic status pills, unified date/time formatting (`Nov 4, 2026 · 03:48 PM`), actor attribution, and a `"Show all"` toggle for long timelines.
7. **Modals Modernization + Final Evaluation & Full Result Inspection:**
   - Redesign all 10 named dialogs with consistent header hierarchy (clean icon badge, title, concise description without eyebrow kickers), responsive sizing, grouped card sections with generous whitespace, clear status badges, and clean sticky/action footers:
     - Start Interview & Start Zoom Room (`evaluating`, `zoomRoom`, `InterviewEvaluationForm.tsx`)
     - Interview Result (`viewingInterview`)
     - Assessment Test Result (`viewingAssessmentTest` & `viewingTestAnswers`)
     - Practical Assessment (`testingPractical`)
     - Practical Assessment Result (`viewingPractical`)
     - Book an Interview (`bookingFocus`, including locked-booking read-only banner when opened from a completed slot)
     - Move to Specific Stage (`moveToStageFor`)
     - Block Applicant (Recruitment Restriction) (`blockFor`)
     - Archive Applicant (`archiveFor`)
     - Final Evaluation (`finalizing`) & View Final Evaluation Result (`viewingFinal`):
       - Show `Screening`, `Initial Interview`, `Final Interview` (when `requiresFinal`), `Test` (when `requiresAssessment`), `Practical` (when `requiresPractical`) in the top score ring & chips + calculation breakdown table.
       - Render process preview cards for every applicable stage (including **Final Interview**) with a **"View Full Result"** button on every completed/applicable stage (Resume Screening, Initial Interview, Assessment Test, Practical Assessment, Final Interview) and full Final Evaluation Result details in `viewingFinal`.
       - Clicking **"View Full Result"** opens a clean dedicated inspection dialog (`FinalStageFullResultDialog`) rendering the complete stage artifact (screening hero + requirement match + extracted profile + document verification; full interview/practical criteria + comments + remarks; full test Q&A; full final evaluation score breakdown + decision + offer state).

## Verification Plan

- **Backend tests:** `php artisan test` covering `FinalEvaluationScoreServiceTest`, `FinalEvaluationRoundTest`, `FinalInterviewAssessmentTest`, `FinalInterviewBookingTest`, `FinalInterviewReturnTest`, and all `ApplicantManagement` feature tests.
- **Frontend checks:** `npx tsc --noEmit`, `npm run lint`, and `npm run build` in `frontend/`.
- **Impeccable mechanical check:** `impeccable detect --json` across all modified `.tsx` files.
- **Manual UI verification:** Verify all 10 user items across desktop and mobile viewports (or dev build) with zero TS/lint/runtime errors.
