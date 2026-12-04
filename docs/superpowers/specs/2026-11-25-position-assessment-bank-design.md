# Position-Based Assessment Test — Design

Date: 2026-11-25
Status: awaiting approval
Scope: Core HCM (positions), Applicant Management (assessment invite), public test page

## Intent

Today the assessment test content is a hardcoded frontend bank keyed by exact
position title (`ApplicantManagement.tsx:4815-5245`). Only five titles have a
set: Restaurant Server, Bartender, Line Cook, Pastry Chef, Housekeeping
Attendant. Every other position falls back to a generic hotel pool. The backend
stores no bank, so HR cannot review, edit, or reuse questions, and the applicant
can receive a test that has nothing to do with the role.

This change gives each position its own question bank, lets HR generate a draft
from that position's job post and edit it, and makes the emailed single-use link
the only delivery path. Every applicant gets a test for the position they
applied to.

## Goals

- A position owns a bank of scenario-based multiple-choice questions, grouped
  into sections (categories) such as Guest Service, Safety & Sanitation, Role
  Knowledge.
- HR manages the bank in Core HCM, Edit Position.
- "Generate with AI" drafts questions grounded in that position's job post
  (summary, description, responsibilities, qualifications, skills) and spreads
  them across 3-5 position-appropriate categories.
- HR reviews, edits, adds, retires, and deletes questions before use.
- Sending a test link draws a random subset in consecutive sections of up to 5
  questions from one category, then up to 5 from the next, and snapshots it on
  the invite. A default test of 10 is questions 1-5 in one section and 6-10 in
  the next. Two applicants can receive different sets and can start on
  different categories.
- The applicant opens only the emailed link, answers, submits, and the result is
  recorded against that applicant.
- An empty bank blocks the invite with a message pointing to Edit Position.

## Non-goals

- No new question types. Single-choice scenario MCQs with four options.
- No applicant login or account. The token link stays the only access.
- No timed exam change. The public page keeps its existing 10-minute countdown.
- No per-position passing score or timer settings. Default passing score is 75.
- No separate score or pass/fail per section. Sections only group the page; the
  total score still decides pass or fail. A 10-question test does not have to
  cover every category in the bank.
- No fixed global category list. The category is free text per question, with
  "Role Knowledge" as the default when HR leaves it blank.
- No automatic import of the old hardcoded question sets. They are deleted.
- No company-wide generic test fallback. A position without questions cannot
  send a test.
- No changes to the practical test, final interview, or final evaluation.

## Anti-goals

- A test with generic hotel questions for a kitchen, engineering, or finance
  role.
- An applicant receiving a test for a different position than the one applied
  for.
- The answer key reaching the browser on the public test page.
- An invite whose questions change after it was emailed.

## Constraints

- MySQL 8, additive migration in `Modules/CoreHCM/database/migrations`.
- Staff bank endpoints require `Core HCM:Edit`. Reading requires `Core HCM`.
- Public invite endpoints stay unauthenticated and rate-limited as today.
- Feature tests use `RefreshesSeededDatabase` against `hrms_test`.
- Frontend has no test runner; verification is `npx tsc --noEmit` and
  `npm run lint`.
- No force push, rebase, or amend of published commits.

## Approaches considered

1. **Expand the hardcoded bank in frontend code.** Cheapest, but every new
   position needs a code change and deploy, HR cannot edit, and content still
   drifts from the job post. Rejected.
2. **Generate fresh questions per applicant with no stored bank.** AI call on
   every invite, no reuse, no review history, and the same position gets
   inconsistent quality. Rejected.
3. **Position bank + AI draft + HR review, invite draws from the bank.**
   Chosen. Content persists, is editable, is auditable, and generation is only
   a starting point.

## Data model

`position_assessment_questions` (new, model `App\Models\PositionAssessmentQuestion`,
matching `App\Models\Position`)
- `question_id` PK
- `position_id` FK to `positions`, cascade on delete
- `title` varchar(190) — short label shown in the bank list
- `category` varchar(80) default 'Role Knowledge' — the section the question
  belongs to; grouped on the test page
- `scenario` text null — the workplace situation the applicant reads
- `options_json` json — exactly four option strings
- `correct_index` tinyint unsigned — 0..3
- `points` decimal(5,2) default 20
- `is_active` boolean default true — retired questions stay for history
- timestamps
- indexes: `position_id`, `(position_id, is_active)`, `(position_id, category)`

No change to `applicants`, `assessment_invites`, or `applicant_evaluations`.
The invite already snapshots `questions_json`, which is what keeps an emailed
test stable.

## Rules

**Bank CRUD.** Endpoints under Core HCM:
- `GET /api/v1/positions/{position}/assessment-questions`
- `POST /api/v1/positions/{position}/assessment-questions`
- `PUT /api/v1/assessment-questions/{question}`
- `DELETE /api/v1/assessment-questions/{question}`
- `POST /api/v1/positions/{position}/assessment-questions/bulk` — save a
  reviewed AI draft in one request.

Validation: `title` required, `category` nullable max 80 (blank stores
`Role Knowledge`), `scenario` nullable, `options` exactly four non-empty distinct
strings, `correct_index` 0..3, `points` 0..100, `is_active` boolean. Deleting a
question never touches invites already sent.

**AI draft.** `POST /api/v1/positions/{position}/assessment-questions/generate`
returns a draft only; nothing is saved. Body: `count` 5..20, default 10.
Grounding text is the latest job post for the position (highest `created_at`,
soft-deleted excluded): `summary`, `description`, `responsibilities_json`,
`qualifications_json`, `skills_json`. Position title, department, and level are
always included. If the position has no job post or the post has no usable
text, the endpoint returns 422: "Publish a job post for this position first —
the AI drafts questions from its responsibilities and skills."

Generation reuses the existing provider chain in `LmsQuizGenerator` (Gemini,
second Gemini key, Groq, OpenRouter; cooldowns; JSON parsing) through a small
subclass, `AssessmentQuestionGenerator`. It does not inherit the handbook cloze
fallback: when every provider fails it returns 422 with the provider message, so
HR writes questions manually instead of receiving a cloze quiz.

Prompt shape: realistic workplace scenarios for the role, four plausible
options, one correct answer, and a category per question. The model first names
3-5 short, role-appropriate sections (for a restaurant role: Guest Service,
Food Safety & Sanitation, Menu & Service Knowledge, Teamwork, Problem Solving),
then tags every question with one of them. Each category must have at least one
question when the bank allows. `title` max 80 characters, `scenario` two to
three sentences. Tests judgment, guest service, safety, teamwork, and role
procedures. No trivia, no "all of the above", Philippine English. No explanation
field: the bank has nowhere to store it and the applicant never sees it. Output
is validated the same way as manual input; invalid items are dropped, and fewer
than 3 usable items is a failure.

Reuse mechanics: `LmsQuizGenerator::generate()` is one method holding the
provider loop, acceptance threshold, cloze fallback, and final error. Extract
the loop into a protected `providerChain(string $prompt, int $count): array`
that returns `{ok, questions, via, error, code}` and records the last provider
failure message in `error`. It parses with `parseJsonPayload()`, then
`normalizeQuestions()` and `withIds()`, so a subclass that overrides those two
(identical signatures) changes the output shape without touching the loop.
`generate()` keeps its exact current behavior by calling `providerChain()` and
then running the cloze fallback as today.

`AssessmentQuestionGenerator` subclasses `LmsQuizGenerator`, adds its own
`forPosition()` that builds the prompt from the position and job post (it does
not override `buildPrompt`, whose signature takes a handbook title and source
text), overrides `normalizeQuestions()` and `withIds()` for the bank shape,
calls `providerChain()`, and returns `error` instead of falling back to cloze.
No second provider loop is written.

**Sending a test link.** `POST /api/v1/applicants/{applicant}/assessment-invites`
no longer accepts `questions_json`. It selects from the applicant's position
bank:
- Position resolved from `applicant.jobPost.position` (the offered post when
  the final evaluation recommends another position, as the offer flow already
  re-points `job_post_id`).
- Active questions only. The test is built in consecutive sections of up to 5
  questions from one category, then up to 5 from the next: questions 1–5 are
  one section, 6–10 the next, and any further questions continue as the next
  block of 5. The starting category is chosen at random among categories that
  still have active questions; later sections walk forward alphabetically and
  wrap. Each section draws at random from that category and does not repeat a
  question. A category with fewer than 5 active questions produces a shorter
  section, and the next category follows immediately. Drawing stops at `count`
  or when the bank is exhausted. A bank smaller than `count` serves every
  active question. A default test of 10 is therefore two sections; a third
  category appears only when `count` is high enough to open the next block.
- `count` optional, default 10, validated `integer|min:1|max:20`; anything
  outside 1..20 is a 422. A bank smaller than the count serves every active
  question.
- Zero active questions returns 422: "This position has no assessment questions
  yet. Add or generate them in Core HCM → Edit Position → Assessment Questions."
- The selected rows are copied into `assessment_invites.questions_json` as
  `{title, category, scenario, options, correctIndex, points}`, ordered by
  category so the snapshot is already in section order. Later bank edits never
  change a sent invite.
- `test_title` optional, defaults to `{position title} — Job Knowledge Test`.
- `passing_score` optional, default 75, range 0..100.
- `expires_in_days` unchanged.

The existing gate order stays: Core HCM master switch, position
`requires_assessment`, then passed initial interview assessment.

**Applicant access.** `GET /api/v1/assessment-invites/{token}` returns the
questions with `correctIndex` stripped; it now also returns each question's
`category` and never the answer key. `POST
/api/v1/assessment-invites/{token}/submit` scores server-side, writes the
`AssessmentTest` evaluation, updates the invite, advances or rejects the
applicant, and emails the result. The token is single-use, expiring, and tied to
one applicant.

**Staff runner removed.** The in-browser assessment runner in Applicant
Management (`openAssessmentTest`, the `testingTest` dialog, its countdown and
auto-submit effects, and the two entry points) is removed, together with the
hardcoded `MOCK_ASSESSMENT_QUESTIONS*` banks and `getMockAssessmentQuestions`.
The HR action becomes "Send test link" only. The backend
`POST /applicants/{applicant}/assessment-tests` stays for offline/paper result
recording and existing tests; no UI calls it.

**Staff review of a submitted test.** The "Test & Answers" dialog stays. It
currently rebuilds the questions from the hardcoded mock bank, so it must read
the invite snapshot instead. `GET /api/v1/assessment-invites` (already staff-only
via `permission:Applicant Management`) gains two fields on each summary, only
when `status = Completed`:
- `questions`: the invite's `questions_json` verbatim, including `correctIndex`.
- `answers`: the invite's `answers_json`, the applicant's picked option index per
  question.

The dialog loads the invite for `applicant_id`, shows each stored question with
its four options under its category heading, marks the correct option and the
picked option, and shows the points earned. For an `AssessmentTest` row with no matching invite (paper or
staff-recorded), the dialog lists `questions` with `{question, points}` and the
stored `scores_json` only, with no options, and says so. No new route.

## API surface

New:
- `GET /api/v1/positions/{position}/assessment-questions`
- `POST /api/v1/positions/{position}/assessment-questions`
- `POST /api/v1/positions/{position}/assessment-questions/bulk`
- `POST /api/v1/positions/{position}/assessment-questions/generate`
- `PUT /api/v1/assessment-questions/{question}`
- `DELETE /api/v1/assessment-questions/{question}`

Changed:
- `POST /api/v1/applicants/{applicant}/assessment-invites` — `questions_json`
  removed; `count` added.
- `GET /api/v1/assessment-invites` — completed summaries add `questions` and
  `answers`.

Unchanged:
- `GET /api/v1/assessment-invites/{token}`
- `POST /api/v1/assessment-invites/{token}/submit`
- `POST /api/v1/applicants/{applicant}/assessment-tests`

## UI

**Core HCM, Edit Position.** Below the Assessment Test toggle, a compact block:
"Assessment Questions — N active". Button "Manage questions" opens a wide
dialog:
- List grouped by category: title, category, scenario excerpt, correct answer,
  points, active state, edit and delete.
- "Add question" form: title, category (text input with the position's existing
  categories as suggestions, default "Role Knowledge"), scenario, four option
  inputs with a radio marking the correct one, points.
- "Generate with AI": count input (default 10), calls the draft endpoint, then
  shows the drafts in the same editable list with a "Save all" action. Drafts
  carry their category and stay unsaved until HR confirms.
- An empty state explains that a position with no questions cannot send a test.

For a new position the button is disabled with "Save the position first."

**Applicant Management.** The Assessment Test action is "Send test link". It
calls the invite endpoint and shows the existing toast (emailed and/or copied).
The profile and row actions that opened the in-browser runner are removed. The
422 message from an empty bank is shown in the toast so HR knows where to fix
it. "Test & Answers" reads the invite snapshot and answers as described above,
so it still shows what the applicant picked after the mock banks are gone.

**Public test page.** Questions stay in snapshot order. When the category
changes, the page shows that category as a section heading above the next
question. Timing, scoring, and the rest of the page stay as they are.

## Error handling

- 422 for: invalid question payload, position not found, fewer than 3 usable AI
  items, no provider configured or all providers failing, no job post for AI
  grounding, empty bank on invite, invite `count` outside 1..20 or draft `count`
  outside 5..20, unauthorized bank edit.
- AI failures keep the manual path working; no partial questions are saved
  unless HR calls the save endpoint.
- A deleted position cascades its bank; already-sent invites keep their
  snapshot.

## Tests

Feature tests, backend:
- Schema: table, FK cascade, indexes, `is_active` default.
- Bank CRUD: create, list, update, delete; rejects wrong option count, duplicate
  options, out-of-range index; permission gate for non-Core-HCM users.
- AI draft: no job post returns 422; success returns validated drafts and saves
  nothing; all-providers-fail returns 422 and does not fall back to cloze.
- Invite: draws only active questions, sections of up to 5 from one category
  then the next, random start category, shorter section when a category has
  fewer than 5, full bank when smaller than `count`, empty bank 422, snapshot
  immutability after a bank edit, `count` outside 1..20 rejected, default title
  and passing score.
- Staff review: completed invite summary returns questions with `correctIndex`
  and the applicant's answers; pending invite has no answers; applicant-facing
  read still strips `correctIndex`.
- Public: response still strips `correctIndex`; submit scoring and stage
  advancement unchanged.
- Regression: the existing assessment and pipeline suites still pass.

Frontend: `npx tsc --noEmit`, `npm run lint`, and a manual pass: edit a
position, generate questions, save, send a link, open it in a private window,
submit, confirm the profile result, then open Test & Answers and confirm the
picked and correct options match.

## Left to the builder

- Exact Tailwind layout of the question editor dialog and the draft list.
- Whether the AI draft is fetched with a spinner inside the dialog or a separate
  review step.
- Test fixture details for a position with a job post and for one without.
