# Future Work — Two-Date Design (Option C)

Status: **PLANNED — not yet implemented.** Current system uses one date
(agreed start-of-work date). This document is the panel presentation
material for the proposed enhancement.

Companion demo: `onboarding-start-date-demo.html` (Future Work section).

---

## 1. Problem with the current single-date design

Today one field does three jobs:

| Job | Field |
|---|---|
| Agreed first duty day, captured at offer acceptance | `applicants.offer_start_date` |
| Onboarding anchor in New Hire Onboarding | `new_hires.start_date` |
| Tenure anchor: `employees.date_hired` + probation clock origin | copied from `start_date` at promotion |

This is correct when the applicant reports exactly on the agreed date.
It breaks in two real cases:

1. **Delayed start.** Medical/NBI/requirements finish late, or the
   applicant reschedules. HR edits `start_date` at promotion, overwriting
   the agreed date. The delay variance is lost, and if nobody edits it,
   the probation clock and `date_hired` back-count days never worked.
2. **No-show.** Agreed date passes, applicant never reports. Record sits
   in Pre-onboarding indefinitely; vacancy slot was already filled at
   acceptance. Nothing ages or escalates the case.

## 2. Proposed design: agreed date + actual date

Keep the agreed date. Add one nullable actual date, confirmed by HR at
promotion when the person physically reports.

```text
Application Management                New Hire Onboarding
──────────────────────                ───────────────────
Offer accepted                        Pre-onboarding
  agreed_start_date  ──────────────►    start_date (agreed, unchanged)
  (from offer, both                    created_at = acceptance
   parties saw it)                      │
                                        │  requirements completed
                                        ▼
                                      Day 1: HR confirms reporting
                                        actual_start_date = TODAY
                                        (prefilled with agreed date,
                                         editable if delayed)
                                        │
                                        ▼
                                      Probationary
                                        date_hired = actual_start_date
                                        probation clock starts at actual
```

Rules:

- `agreed_start_date` is set once at acceptance and never overwritten.
  It is the commitment/audit record.
- `actual_start_date` is set at promotion. Default suggestion is the
  agreed date; HR confirms or corrects it on actual reporting.
- Probation clock (`daysOfWork`) and `date_hired` anchor on
  `actual_start_date`, falling back to agreed date for legacy records.
- Promotion before the **actual** Day 1 stays blocked (existing guard).
  Promotion is still manual — HR click is confirmation of reporting.
  No auto-promotion.
- Variance `actual − agreed` becomes a reportable metric (delayed
  starts). No-show aging: Pre-onboarding with `today > agreed + grace`
  and no actual date escalates instead of sitting forever.

## 3. Scenario table (panel talking points)

| Scenario | Agreed | Actual | Probation starts | Current 1-date result |
|---|---|---|---|---|
| Normal: reports on time | Nov 3 | Nov 3 | Nov 3 | Correct |
| Delayed: requirements finish late | Nov 3 | Nov 10 | Nov 10 | Clock back-counts 7 unworked days unless HR edits (loses agreed record) |
| Rescheduled with applicant notice | Nov 3 | Nov 17 | Nov 17 | Same as above; no variance record |
| No-show | Nov 3 | — | Never | Record stuck in Pre-onboarding; slot stays filled |
| HR promotes late (person reported Nov 3, clicked Nov 5) | Nov 3 | Nov 3 (confirmed actual) | Nov 3 | Correct back-count, because actual = agreed |

Key distinction to state when asked: **late promotion by HR with actual
= agreed is correct to back-count** (employee worked those days).
**Delayed reporting must not back-count** (employee did not work them).
Two dates separate these two cases; one date cannot.

## 4. Implementation checklist (when this becomes real work)

Backend:

- [ ] Migration: add nullable `actual_start_date` to `new_hires`.
- [ ] Model: fillable + `date` cast on `NewHire`.
- [ ] Resource: expose `actual_start_date` in `NewHireResource`.
- [ ] `promoteStage`: accept optional `actual_start_date`; default to
      agreed `start_date`; reject if actual is in the future.
- [ ] Employee provisioning: `date_hired = actual_start_date ?? start_date`.
- [ ] Keep existing Pre-onboarding guard. Do not add scheduler/auto-promote.

Frontend:

- [ ] Promotion form: confirm actual reporting date, prefilled with agreed.
- [ ] `daysOfWork`: anchor on actual date, fallback agreed. Still 0 in
      Pre-onboarding regardless of anchor.
- [ ] Hire detail: show agreed vs actual and variance days when both exist.

Tests (write RED first, per existing TDD practice):

- [ ] Promotion with delayed actual date → `date_hired` and clock use actual.
- [ ] Promotion with no actual date supplied → defaults to agreed date.
- [ ] Future actual date → 422, stage unchanged.
- [ ] Legacy record (actual null) → counter behaves exactly as today.

Offer process (independent, can ship earlier):

- [ ] Include proposed start date in the offer email so acceptance
      confirms a date both parties saw. Interim: HR writes it in the
      offer details field.

## 5. Defense script

> "Currently the system captures one agreed start-of-work date at offer
> acceptance in Application Management. That date anchors Pre-onboarding
> scheduling and, from Day 1, date_hired and the probationary clock.
> Pre-onboarding days never count as work, and promotion before Day 1 is
> blocked.
>
> As future work, we separate **agreed** date from **actual** reporting
> date. The agreed date stays as the commitment record from acceptance.
> At promotion, HR confirms the actual first duty day. The probation
> clock and date_hired then anchor on the actual date, which correctly
> handles delayed starts and enables no-show detection, without changing
> the normal case."

## 6. Anticipated panel questions

**Why not just edit the start date when reporting is delayed?**
Editing destroys the agreed-date audit record and makes delay
unmeasurable. Two fields preserve both facts: what was promised, and
what happened.

**Why not auto-start probation on the agreed date?**
That would create an employee record and portal credentials for a
no-show. The HR promotion click is verification that the person
reported. Automation can remind; it should not enroll.

**Does Philippine practice distinguish agreed vs actual?**
Yes. The appointment/offer letter states the effectivity (agreed) date;
probation legally runs from the first day actually worked. When the two
differ, actual Day 1 controls tenure and the 6-month probation ceiling.

**What is explicitly not changing?**
Pre-onboarding counter stays 0. Promotion stays manual and blocked
before Day 1. Date capture stays at acceptance in Application
Management. No module restructuring.

## 7. Out of scope for this enhancement

- Exact calendar-month probation end (today: configurable day threshold,
  default 180 ≈ 6 months).
- No-show cancellation workflow and slot reopening (enabled by the
  aging flag above, separate feature).
- Direct-create Probationary hires with future dates (separate guard).
