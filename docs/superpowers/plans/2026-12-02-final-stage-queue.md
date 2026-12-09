# Final Stage Queue and Full-Day Interview Schedule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the full 12:00 AM–11:59 PM interview day and merge the Final Interview and Final Evaluation queues into one Final Stage Queue with a visible start/evaluate process.

**Architecture:** Frontend-only change in `frontend/src/components/modules/ApplicantManagement.tsx`. The existing `finalStageRows` mapping already holds the final interview and final evaluation state for each applicant; extend it with the Final interview booking and requirement flag, then render one table using the same `useSort` and `usePagination` helpers as the Assessment Queue.

**Tech Stack:** React 19, TypeScript, TanStack Router, shadcn/ui, Tailwind CSS.

**Spec:** `docs/superpowers/specs/2026-12-02-final-stage-queue-design.md`

## Global Constraints

- No backend or database change.
- Stage order and scoring weights do not change.
- The Start action uses `getInterviewWindow(date, time, duration, new Date())` and is offered only when it returns `"live"`.
- A Final booking with `status === "Completed"` cannot be rescheduled.
- Final Evaluation stays blocked until the Final Interview has a `Passed` result when the position requires it.
- The frontend has no test runner. Verify with `npx tsc --noEmit` and `npm run lint`.
- Do not force push, rebase, or amend published commits.

## Review Focus

- Midnight rendering: hour `0` must read `12 AM`, and the grid must include the 11 PM row.
- Full-day slot generation: the last bookable slot starts at `23:30`, not `14:30`.
- Scheduled Final interview visibility: a booked Final interview must appear in the merged row with date, time, interviewer, and status.
- Completed Final booking: no Reschedule button after the booking is `Completed`.
- Missing Final requirement: applicants from positions without the flag must still reach Final Evaluation through the same table.

---

### Task 1: Full-day Interview Schedule

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`
  - `DEFAULT_SLOT_SETTINGS` around line 1627
  - interview week grid `startHour`/`endHour` around lines 12332-12346
  - hour label around lines 13883-13887

**Interfaces:**
- Consumes: `buildSlotSchedule`, `parseInterviewTimeToMinutes`, `formatMinutesAsTime` already defined above.
- Produces: `DEFAULT_SLOT_SETTINGS.startTime === "00:00"` and `slotCount === 48`; `interviewWeekGrid.startHour === 0` and `endHour === 24`.

- [ ] **Step 1: Extend default slot settings to the full day**

Set the default start to midnight and the slot count to 48 half-hour slots:

```ts
const DEFAULT_SLOT_SETTINGS = {
  capacityPerSlot: 14,
  interviewersAvailable: 14,
  roomsAvailable: 14,
  slotCount: 48,
  startTime: "00:00",
  intervalMinutes: 30,
  allowWalkIn: true,
  defaultMode: "On-site" as "On-site" | "Virtual",
  breakEnabled: true,
  breakStart: "12:00",
  breakEnd: "13:00",
};
```

- [ ] **Step 2: Make the week grid span 24 hours**

In `interviewWeekGrid`, replace the working-day clamp with the full day:

```ts
const startHour = 0;
const endHour = 24;
```

Remove the now-unused `booked`-based `Math.min`/`Math.max` expressions. Keep the `booked` variable because the day mapping still uses it.

- [ ] **Step 3: Fix the midnight label**

Change the hour label so hour `0` reads `12 AM`:

```tsx
{hour === 0
  ? "12 AM"
  : hour > 12
    ? `${hour - 12} PM`
    : hour === 12
      ? "12 PM"
      : `${hour} AM`}
```

- [ ] **Step 4: Type-check**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/modules/ApplicantManagement.tsx
git commit -m "feat(recruitment): show the full interview day"
```

---

### Task 2: Final Stage row data

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`
  - `finalStageRows` around lines 12487-12536
  - `finalInterviewBoardRows` / `finalBoardRows` around lines 12538-12577

**Interfaces:**
- Consumes: `matchesInterviewApplicant(interview, applicant)`, `requiresFinalInterview(position, dbFlag)`.
- Produces: each `finalStageRows` item gains `finalInterview: Interview | undefined` and `requiresFinal: boolean`. `finalBoardRows` becomes the union used by the merged table; `finalInterviewBoardRows`, `finalInterviewFiltered`, `finalInterviewSort`, and `finalInterviewPage` are removed.

- [ ] **Step 1: Add the Final booking and requirement flag to every row**

Inside `finalStageRows`, after `finalAssessment`, add:

```ts
const finalInterview =
  interviews.find(
    (i) => matchesInterviewApplicant(i, a) && i.round === "Final" && i.status !== "Cancelled",
  ) ??
  interviews.find((i) => matchesInterviewApplicant(i, a) && i.round === "Final");
```

Add `interviews` to the `useMemo` dependency array. Return `requiresFinal`, `finalInterview`, and keep `finalAssessment`.

- [ ] **Step 2: Build one union row set**

Delete the `finalInterviewBoardRows` memo and the `finalInterviewFiltered` / `finalInterviewSort` / `finalInterviewPage` block. Replace `finalBoardRows` with:

```ts
const finalBoardRows = useMemo(
  () =>
    finalStageRows.filter(
      (r) =>
        r.finalInterview ||
        r.awaitingFinalInterview ||
        !!r.final ||
        r.ready ||
        ["Final Interview", "Final Evaluation", "Offer", "Hired", "Rejected"].includes(r.a.stage),
    ),
  [finalStageRows],
);
```

- [ ] **Step 3: Give the merged table a Final Interview sort key**

Extend `finalBoardSort` keys from `"name" | "position" | "score" | "recommendation" | "status"` to include `"interview"`, and add:

```ts
interview: (r) => r.finalInterview?.date ?? null,
```

Keep the existing default sort.

- [ ] **Step 4: Type-check**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors. If a removed `finalInterview*` name still appears, remove the stale reference before continuing.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/modules/ApplicantManagement.tsx
git commit -m "feat(recruitment): unify final stage queue rows"
```

---

### Task 3: One Final Stage Queue table

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx`
  - Final-stage tab around lines 15318-15781

**Interfaces:**
- Consumes: `finalBoardPage`, `finalBoardSort`, `finalBoardFiltered`, `finalBoardPageSize`, `finalStageRows` row fields `a`, `final`, `offer`, `ready`, `finalAssessment`, `finalInterview`, `requiresFinal`.
- Produces: one `Final Stage Queue` card; the `Final Interview Queue` and `Final Evaluation Queue` cards are gone.

- [ ] **Step 1: Replace the two cards with one header and table**

Use one card with title `Final Stage Queue`, one search input bound to `pipelineSearch`, and one `Table`. Column widths:

```tsx
Applicant 20%
Position 12%
Final Interview 22%
Final Evaluation 14%
Approval 12%
Action 20%
```

Header sort keys: `name`, `position`, `interview`, `score`, `status`.

- [ ] **Step 2: Render the Final Interview cell**

Use this precedence:

```tsx
const interview = r.finalInterview;
const windowState = interview
  ? getInterviewWindow(
      interview.date,
      interview.time,
      interviewDurationMinutes(interview.time, interview.endTime, slotSettings.intervalMinutes),
      new Date(),
    )
  : "past-day";
```

- If `r.finalAssessment` exists: show `{total}%` and a Passed/Failed badge.
- Else if `interview` exists: show `{date} · {time}`, interviewer, and a status badge (`Scheduled`, `Completed`, `Cancelled`).
- Else if `r.requiresFinal`: show `Not scheduled`.
- Else: show `Not required`.

- [ ] **Step 3: Render the Final Evaluation and Approval cells**

Final Evaluation cell: `r.final?.overallScoreRounded ?? r.final?.overallScore` as a percentage, with `r.final.recommendation` below it, or `Pending`.

Approval cell: reuse the existing offer/approval badge logic from the old Final Evaluation Queue, including `offerStateLabel`, `notRecommended`, and the `Final Interview` in-progress label.

- [ ] **Step 4: Render the row actions**

In one `flex flex-wrap justify-end gap-1` block:

```tsx
{r.requiresFinal && !interview && !r.finalAssessment && (
  <Button onClick={() => { setSchedule((s) => ({ ...s, applicant: r.a.name, round: "Final" })); setBookingFocus(true); setTab("scheduling"); }}>
    Schedule final interview
  </Button>
)}

{interview && interview.status !== "Completed" && !r.finalAssessment && (
  <Button onClick={() => rescheduleInterview(interview)}>Reschedule</Button>
)}

{interview && !r.finalAssessment && windowState === "live" && (
  <Button onClick={() => interview.mode === "Virtual" ? openZoomRoom(r.a, "Final") : startInterviewFor(r.a, "Final")}>
    {interview.mode === "Virtual" ? "Start Zoom Interview" : "Start Interview"}
  </Button>
)}

{interview && !r.finalAssessment && (windowState === "ended" || windowState === "past-day") && (
  <Button onClick={() => startInterviewFor(r.a, "Final")}>Evaluate</Button>
)}

{r.finalAssessment && (
  <Button onClick={() => setViewingInterview(r.finalAssessment!)}>View result</Button>
)}
```

Keep the existing Final Evaluation actions after these: View result, Complete evaluation (disabled unless `r.ready`), Send offer, Applicant decision.

- [ ] **Step 5: Type-check and lint**

Run:

```bash
cd frontend
npx tsc --noEmit
npm run lint
```

Expected: no errors. Remove the old `finalInterviewPage` pagination block; the merged table uses `finalBoardPage`.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/modules/ApplicantManagement.tsx
git commit -m "feat(recruitment): merge final interview and evaluation queues"
```

---

### Task 4: Manual proof

**Files:**
- No file changes.

- [ ] **Step 1: Book an early and a late Final interview**

Book one Final interview at 12:15 AM and one at 11:45 PM. Open the Interview Schedule week view. Confirm both appear and the time axis reads `12 AM` through `11 PM`.

- [ ] **Step 2: Confirm the scheduled Final interview row**

Open the Final tab. Confirm each booked applicant appears in the Final Stage Queue with date, time, interviewer, and status.

- [ ] **Step 3: Confirm the start and evaluation process**

Inside the interview slot window, confirm `Start Interview` or `Start Zoom Interview` appears. After the window ends, confirm `Evaluate` appears. Record a `Passed` result and confirm `Complete evaluation` becomes available.

- [ ] **Step 4: Confirm the non-required path**

Use an applicant from a position without the Final Interview flag. Confirm the row shows `Not required` for the Final Interview and still offers `Complete evaluation` when otherwise ready.
