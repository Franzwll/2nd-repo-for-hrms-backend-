# Final Stage Queue and Full-Day Interview Schedule — Design

Date: 2026-12-02
Status: approved

## Intent

Three fixes for Applicant Management after the Final Interview round shipped:

1. The Interview Schedule must show the whole day, 12:00 AM to 11:59 PM.
2. Scheduled Final Interviews need one obvious place where HR can find them.
3. The Final Interview Queue and the Final Evaluation Queue should become one
   table, like the Assessment Queue.

## Goals

1. Render the interview week grid for all 24 hours.
2. Label midnight as `12 AM`, not `0 AM`.
3. Offer bookable time slots across the full day, not 8:00 AM–2:30 PM only.
4. Replace the two final-stage tables with one **Final Stage Queue**:
   one row per applicant, one search box, one sort, one pagination.
5. Show the Final Interview booking (date, time, interviewer, status) in that
   row, so a scheduled Final Interview is visible without opening the profile.
6. Expose the Final Interview process in the queue:
   Schedule, Reschedule, Start Interview / Start Zoom Interview, Evaluate,
   and View result.
7. Keep the Final Evaluation actions in the same row: Complete evaluation,
   View result, Send offer, Applicant decision.
8. Include every applicant with a Final booking or a final-stage record, even
   if their stage has since moved to Final Evaluation, Offer, Hired, or
   Rejected.

## Non-goals

- No backend or database change. The API already returns `round`, interview
  date/time, and final assessments.
- No new page or tab.
- No change to scoring weights or stage order.
- No redesign of the Interview Schedule calendar beyond the full-day range.

## Constraints

- `frontend/src/components/modules/ApplicantManagement.tsx` is one large file.
  Follow its existing helpers, table, sort, and pagination patterns.
- The Start action must use the same slot-window rule as the profile panel:
  `getInterviewWindow` returns `live` only inside the interview slot.
- A completed Final booking is final; do not offer reschedule for
  `status === "Completed"`.
- Final Evaluation must stay blocked until the Final Interview has a `Passed`
  result when the position requires it.

## Approaches

**A. Merge the two queues and surface the whole final-stage process in one
table. Recommended.**

- Matches the Assessment Queue pattern exactly.
- One row per applicant keeps the interview and evaluation state together.
- Removes duplicated search, sort, and pagination code.
- Scheduled Final Interviews become visible because the row shows the booking.

**B. Keep two queues and add a third "Scheduled Final Interviews" table.**

- Solves visibility but adds a third table, third search, and more scrolling.
- The Final Interview and Final Evaluation state stay split across tables.

**C. Keep two queues and only add a Start action to the first.**

- Least code, but it does not merge the queues and does not show completed
  scheduled interviews after the stage moves.

Approach A is chosen.

## Merged table

Columns:

| Column | Contents |
| --- | --- |
| Applicant | Avatar, name, position |
| Final Interview | Date, time, interviewer, and status — or score and Passed/Failed |
| Final Evaluation | Overall score and recommendation — or Pending |
| Approval | Existing offer/approval badge |
| Actions | State-dependent buttons |

Row order and actions:

- Position requires Final Interview and no booking: **Schedule final interview**.
- Booking is scheduled and upcoming: **Reschedule**.
- Booking window is live: **Start Interview** or **Start Zoom Interview**.
- Booking window ended and no Final result: **Evaluate**.
- Final result exists: **View result**.
- Final passed or not required, no Final Evaluation: **Complete evaluation**.
- Final Evaluation exists: **View result**, then **Send offer** or
  **Applicant decision** as today.

Rows are the union of:

- applicants the current Final Interview queue shows,
- applicants the current Final Evaluation queue shows,
- applicants with any `round === "Final"` interview record.

## Verification

- `npx tsc --noEmit`
- `npm run lint`
- Manual check: book a Final Interview, confirm it appears in the merged table
  with date/time, start it inside the slot window, record the result, then
  complete the Final Evaluation.
- Manual check: book an interview at 12:15 AM and one at 11:45 PM and confirm
  both are visible in the week grid.
