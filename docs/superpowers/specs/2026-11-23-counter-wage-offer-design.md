# Counter-Wage Offer with Payroll Handoff — Design

Date: 2026-11-23
Status: approved 2026-11-25
Scope: Applicant Management (offer workflow), New Hire Onboarding, Core HCM employee record

## Intent

Today an offer carries no wage. `POST /applicants/{id}/offer` accepts free text only,
and wage data lives on the job post (`salary_min`/`salary_max`) filled from the
position's salary grade band. `employees` has `salary_grade_id` but no individual
rate, and `NewHireIntakeService::ensureEmployeeRecord` creates the employee with
neither grade nor rate. So a negotiated wage has nowhere to live and never reaches
payroll.

This adds the wage to the offer, lets the applicant counter it through HR (there is
no applicant portal), and carries the agreed rate into the new-hire record and then
onto the employee record, where payroll can read it.

The counter is optional. An applicant who accepts the original offer uses the
existing accept flow. If a counter is still pending when that accept or decline
is recorded, the round is marked Withdrawn.

## Goals

- HR sends an offer at a monthly wage, prefilled from the position's band.
- HR records the applicant's counter as a numbered round; multiple rounds are kept.
- HR accepts or rejects each counter. Accepting rewrites the offer wage, re-sends the
  offer email, and restarts the 7-day response window. Rejecting leaves the offer and
  its deadline untouched.
- Out-of-band acceptance needs Admin or Super Admin.
- The agreed wage reaches `new_hires` and then `employees.monthly_rate`.
- Employee Self-Service pay views read `employees.monthly_rate` when it is set, and fall back to the salary-grade minimum when it is not.
- Every counter and decision is audited and visible in the applicant's offer section.

## Non-goals

- No applicant-facing portal, link, or inbound email. HR records the counter, exactly
  as it records the offer reply today.
- No company-initiated revision rounds (HR raising the offer unprompted).
- No payroll records, payslip computation, or deductions. Payroll only reads the
  employee rate.
- No currency other than PHP; no hourly or daily rate basis.
- No automatic wage change on later promotion or regularization.

## Anti-goals

- A counter that silently overwrites the previous one, losing the negotiation trail.
- An out-of-band wage accepted without a privileged actor, or a wage accepted with no
  recorded decision.
- The 7-day expiry closing an offer while HR still owes the applicant a decision on a
  pending counter.

## Constraints

- MySQL 8 with the repo's CHECK-constraint migration style (drop/recreate, version
  guard for MariaDB where present).
- Additive migrations only; existing applicants and new hires keep working with a
  null wage.
- Feature tests use `RefreshesSeededDatabase` and run against `hrms_test`.
- No force push, rebase, or amend of published commits.

## Approaches considered

1. **Latest-counter columns on `applicants`.** Smallest, but overwrites history and
   cannot show rounds. Rejected: the negotiation trail is the point.
2. **`offer_negotiations` table, applicant-initiated rounds.** Chosen.
3. **Table plus company-initiated revisions.** Deferred; adds an email path and UI
   the request does not need yet. The table shape already allows it later.

## Data model

`applicants`
- `offer_salary` decimal(12,2) null — the wage currently on the table.

`offer_negotiations` (new)
- `offer_negotiation_id` PK
- `applicant_id` FK to `applicants`, cascade on delete
- `round` unsigned small int — 1-based per applicant
- `amount` decimal(12,2)
- `note` text null — how the counter arrived and what the applicant said
- `status` varchar(20) — `Pending` | `Accepted` | `Rejected` | `Withdrawn`, CHECK constraint
- `decided_at` timestamp null
- `decided_by_user_id` FK to `system_users` null
- `decision_note` text null — HR's reason on accept or reject (`note` stays the applicant's words)
- timestamps
- unique (`applicant_id`, `round`), index on `applicant_id`, index on `status`

`new_hires`
- `offer_salary` decimal(12,2) null — copied from the applicant at intake.

`employees`
- `monthly_rate` decimal(12,2) null — set when the employee record is provisioned.

## Rules

**Band.** One service, `OfferWageBand`, computes the band for both validation and
`ApplicantResource`, so the UI and the 422 never disagree. The band is the salary
grade attached to the offered position: `position.salary_grade_id` →
`salary_grades.min_salary`/`max_salary`. When the position has no grade, fall back
to the job post's `salary_min`/`salary_max`. When neither exists there is no band
and any positive amount is allowed. For a "For Another Position" recommendation
the source is the recommended job post (`recommended_job_post_id` on the latest
final evaluation), not the post the applicant originally applied to.

**Setting a wage** (initial offer, or accepting a counter). Inside the band is fine.
Outside the band requires an Admin or Super Admin actor
(`$user->isSuperAdmin() || $user->role?->role_name === 'Admin'`); otherwise 422 naming
the band. A missing band never blocks.

**Sending the offer.** `POST /applicants/{id}/offer` (the canonical send in
`FinalEvaluationController::offer`) now requires `salary` (> 0) in addition to the
optional `details`. The email gains the wage line. If that email fails, nothing
is written: no wage, no stage change, no window (same 500 as today). The three legacy `OfferNewJobMail` senders (`ApplicantManagementController`
hire, stage-to-Offer update, and `sendEmail`) stay as they are: no wage required,
no wage line, and they do not set `offer_salary`. The offer section then shows
that no wage was recorded.

**Recording a counter.** `POST /applicants/{id}/offer/counter` with `amount` and
optional `note`. The endpoint runs `OfferService::expireOverdue()` first. A counter
on an offer that just lapsed is a 422; it does not revive the offer. Allowed only
when the applicant is at stage `Offer` with `offer_status = Pending`, and only when
no counter is `Pending`. It creates the next `round` as `Pending`. It does not move
the stage and does not change `offer_expires_at`.

**Deciding a counter.** `POST /applicants/{id}/offer/counter/{negotiation}/decision`
with `decision` = `accepted` | `rejected`, optional `note`.
- Accepted: apply the band rule, set `applicants.offer_salary = amount`, set
  `offer_sent_at = now()`, `offer_expires_at = now() + 7 days`, mark the round
  `Accepted` with actor, time, and `decision_note`, then re-send the offer email
  at the new wage. The wage and window are committed before the email. If the
  email fails, the wage change stays, the response reports the mail problem, and
  the audit entry records it.
- Rejected: mark the round `Rejected` with actor, time, and `decision_note`. The
  offer wage and deadline are unchanged. The applicant may counter again, producing
  a new round.

**Closing a pending round without a decision.** `Withdrawn` is the status when the
negotiation ends for a reason other than accept or reject. Any `Pending` round is
marked `Withdrawn` (`decided_by_user_id` stays null, `decided_at = now()`) when the offer is accepted,
declined, expired, cleared by a new final evaluation, or cleared by
`performReturnCleanup`. HR can still record "the applicant accepted the original
offer" while a counter is sitting open; that accept withdraws the counter. Numbering
keeps going, so a later offer on the same applicant starts at the next round.

**Expiry.** `OfferService::expireOverdue()` skips any applicant with a `Pending`
counter, so an offer cannot lapse while HR owes a decision. `offerResponseExpired()`
returns false in that same case, so `respondToOffer` does not treat the window as
lapsed either. Once the pending round is decided or withdrawn, the normal 7-day
rule applies again.

**Acceptance.** Accepting or declining the offer is otherwise unchanged. On accept,
`NewHireIntakeService::fileApplicant` copies `applicants.offer_salary` onto
`new_hires.offer_salary`. A new-hire row that already exists is left alone except
when its `offer_salary` is null and the applicant now has one — then the blank is
filled. A direct new hire with no applicant stays null.

**Provisioning.** `ensureEmployeeRecord` is the only place that writes the rate
(create, email-reuse, already-linked, and the `complete()` fallback all pass
through it). On a newly created employee, copy `new_hires.offer_salary` to
`employees.monthly_rate` and set `salary_grade_id` from the position. On a reused
employee, fill `monthly_rate` only when it is null, and fill `salary_grade_id`
only when it is null. Never overwrite a rate that is already set, and never
re-point `position_id`. A direct hire with no `offer_salary` is provisioned with
a null rate. No payroll records are generated.

**What payroll reads.** `EssPortalController::resolveBaseSalary` prefers
`employees.monthly_rate` when it is set, and otherwise keeps today's behavior:
the linked salary grade's minimum, or 0 when no grade is linked. Payslip and
deduction estimates therefore show the negotiated wage once the employee exists.

## API surface

- `POST /api/v1/applicants/{applicant}/offer` — body gains `salary`.
- `POST /api/v1/applicants/{applicant}/offer/counter` — new.
- `POST /api/v1/applicants/{applicant}/offer/counter/{negotiation}/decision` — new.
- `ApplicantResource` gains `offer_salary`, `offer_salary_band` (`{min,max}|null`),
  and `offer_negotiations` (round, amount, note, status, decided_at, decided_by,
  decision_note). The band in the resource comes from `OfferWageBand`.

## UI

- **Send offer** becomes a small dialog: wage (prefilled with the band minimum, else
  the job post minimum) and the existing optional details.
- **Final Evaluation modal, offer section**: shows the current wage, the negotiation
  rounds newest first with amounts and status, and actions "Record counter",
  "Accept counter", "Reject counter". The counter form takes amount and note.
  Out-of-band amounts are flagged inline; the accept call still enforces the role rule.
- **Applicant profile, Offer Status block**: shows the current wage and the latest
  round.
- **Core HCM employee profile**: shows `monthly_rate` next to the salary grade.
- **New Hire Onboarding**: the hire card shows the agreed wage.

## Error handling

- 422 with a readable message for: missing wage, non-positive amount, counter while
  another is pending, counter outside the `Offer`/`Pending` state, counter on an
  offer that just expired, out-of-band acceptance by an unprivileged actor,
  decision on a round that is not `Pending`.
- Mail failure on the first offer send: 500, and `offer_salary`, stage, and the
  window stay unchanged.
- Mail failure when re-sending an accepted counter: the wage change still commits,
  the response reports the mail problem, and the audit entry records it.

## Tests

Feature tests, one file per concern:
- Schema: new columns, table, CHECK, unique (applicant, round).
- Offer send: wage required, band prefill/validation, out-of-band 422, admin allowed.
- Counter: creates round 1, blocks a second pending round, rejects when not at Offer.
- Decision: accept rewrites wage and restarts the window; reject leaves both; only a
  pending round can be decided.
- Expiry: a pending counter blocks `expireOverdue` and `offerResponseExpired`.
- Close-out: accept, decline, expiry, a superseding final evaluation, and return
  cleanup each mark a pending round `Withdrawn`.
- Handoff: accepted offer copies wage to `new_hires`; an existing new hire with a
  null `offer_salary` is filled; provisioning sets `employees.monthly_rate` and the
  grade; a reused employee is filled only where those fields are null.
- ESS: `resolveBaseSalary` returns `monthly_rate` when set, else the grade minimum.
- Band: "For Another Position" uses the recommended job post; otherwise the applied
  post's grade, then the job post's own min/max, and no band when neither exists.
- Legacy senders: hire, stage-to-Offer, and `sendEmail` still send an offer with
  no wage and leave `offer_salary` null.

## Calls made after the builder review

These were not in the first draft. They follow from the rules already approved
(optional counter, band with Admin override, employee rate only, payroll reads it).

- A pending counter that is overtaken by accept, decline, expiry, a new final
  evaluation, or a pipeline return becomes `Withdrawn`, not `Rejected`.
- While a counter is pending, the 7-day window does not expire the offer.
- Employee Self-Service uses `monthly_rate` before the grade minimum.
- Reused employees get the wage and grade only where those fields are still empty.
- Only the canonical offer endpoint requires a wage. The three older mail paths do not.
- Recording a counter on an already-lapsed offer is rejected.

## Left to the builder

- Exact Tailwind layout of the counter dialog and the rounds list.
- Whether the wage line in the offer email is a sentence or a small table.
- Test fixture details for creating a position with and without a grade.
