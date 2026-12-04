# Assessment Bank Data Flow

## Overview

This document visualizes how data flows through the assessment bank system, from question creation to applicant submission.

---

## Flow 1: HR Creates Question Bank

```
┌─────────────────────────────────────────────────────────────┐
│ 1. HR CREATES POSITION                                       │
│                                                              │
│    Core HCM → Edit Position → Save                          │
│                                                              │
│    Creates: Position record in `positions` table            │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. HR PUBLISHES JOB POST                                    │
│                                                              │
│    Recruitment → Job Posts → Create                         │
│                                                              │
│    Creates: JobPost with:                                   │
│    - summary                                                │
│    - description                                            │
│    - responsibilities_json                                  │
│    - qualifications_json                                    │
│    - skills_json                                            │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 3A. GENERATE WITH AI (Optional)                             │
│                                                              │
│    POST /api/v1/positions/{id}/assessment-questions/generate│
│         { count: 10 }                                        │
│                                                              │
│    ┌─────────────────────────────────────────┐             │
│    │ AssessmentQuestionGenerator             │             │
│    │  ↓                                      │             │
│    │ Build grounding text from job post     │             │
│    │  ↓                                      │             │
│    │ Call AI provider chain:                │             │
│    │   1. Groq                              │             │
│    │   2. OpenRouter                        │             │
│    │   3. Gemini                            │             │
│    │   4. Gemini (fallback key)            │             │
│    │  ↓                                      │             │
│    │ Parse and validate response            │             │
│    │  ↓                                      │             │
│    │ Return draft questions                 │             │
│    └─────────────────────────────────────────┘             │
│                                                              │
│    Returns: Array of draft questions (not saved)           │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. HR REVIEWS & SAVES QUESTIONS                             │
│                                                              │
│    POST /api/v1/positions/{id}/assessment-questions/bulk    │
│         { questions: [ {...}, {...}, ... ] }                │
│                                                              │
│    Creates: Multiple PositionAssessmentQuestion records     │
│                                                              │
│    Fields stored:                                           │
│    - title: "Handling Guest Complaints"                     │
│    - category: "Guest Service"                              │
│    - scenario: "A guest complains..."                       │
│    - options_json: ["A", "B", "C", "D"]                     │
│    - correct_index: 1                                       │
│    - points: 20                                             │
│    - is_active: true                                        │
└─────────────────────────────────────────────────────────────┘

   Alternative to step 3A:

┌─────────────────────────────────────────────────────────────┐
│ 3B. CREATE MANUALLY                                         │
│                                                              │
│    POST /api/v1/positions/{id}/assessment-questions         │
│         { title, category, scenario, options,               │
│           correct_index, points, is_active }                │
│                                                              │
│    Creates: Single PositionAssessmentQuestion record        │
└─────────────────────────────────────────────────────────────┘
```

---

## Flow 2: Applicant Receives and Takes Test

```
┌─────────────────────────────────────────────────────────────┐
│ 1. APPLICANT APPLIES FOR POSITION                           │
│                                                              │
│    Public → Careers → Apply                                 │
│                                                              │
│    Creates: Applicant record linked to JobPost             │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. APPLICANT PROGRESSES TO ASSESSMENT STAGE                 │
│                                                              │
│    Passes: Initial screening, interview assessment          │
│    Stage: → "Assessment Test"                               │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. HR SENDS TEST LINK                                       │
│                                                              │
│    POST /api/v1/applicants/{id}/assessment-invites          │
│         { count: 10 }                                        │
│                                                              │
│    ┌─────────────────────────────────────────┐             │
│    │ AssessmentQuestionSelector              │             │
│    │  ↓                                      │             │
│    │ Fetch active questions for position    │             │
│    │  ↓                                      │             │
│    │ Group by category                      │             │
│    │  ↓                                      │             │
│    │ Pick random starting category          │             │
│    │  ↓                                      │             │
│    │ Draw up to 5 from first category       │             │
│    │  ↓                                      │             │
│    │ Move to next category alphabetically   │             │
│    │  ↓                                      │             │
│    │ Draw up to 5 from next category        │             │
│    │  ↓                                      │             │
│    │ Repeat until count reached             │             │
│    └─────────────────────────────────────────┘             │
│                                                              │
│    Creates: AssessmentInvite with:                          │
│    - token: random 48-char string                           │
│    - questions_json: snapshot of selected questions         │
│    - passing_score: 75 (default)                            │
│    - expires_at: now + 7 days                               │
│    - status: "Pending"                                      │
│                                                              │
│    Sends: Email with link containing token                  │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. APPLICANT OPENS TEST LINK                                │
│                                                              │
│    GET /api/v1/assessment-invites/{token}                   │
│                                                              │
│    Returns: Questions WITHOUT correctIndex                  │
│    {                                                        │
│      questions: [                                           │
│        {                                                    │
│          title: "...",                                      │
│          category: "Guest Service",                         │
│          scenario: "...",                                   │
│          options: ["A", "B", "C", "D"],                     │
│          points: 20                                         │
│        },                                                   │
│        ...                                                  │
│      ]                                                      │
│    }                                                        │
│                                                              │
│    Public page shows:                                       │
│    - Category headings (when category changes)              │
│    - Questions with options                                 │
│    - Timer (10 minutes)                                     │
│    - Progress bar                                           │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. APPLICANT SUBMITS TEST                                   │
│                                                              │
│    POST /api/v1/assessment-invites/{token}/submit           │
│         { answers: [1, 0, 2, 3, 1, ...] }                   │
│                                                              │
│    Server-side scoring:                                     │
│    1. Load questions_json from invite (has correctIndex)    │
│    2. Compare answers with correct_index                    │
│    3. Calculate points earned per question                  │
│    4. Sum total score (percentage)                          │
│    5. Determine result: Pass/Fail (vs passing_score)        │
│                                                              │
│    Updates invite:                                          │
│    - answers_json: [1, 0, 2, 3, 1, ...]                     │
│    - total_score: 85.00                                     │
│    - result: "Passed"                                       │
│    - status: "Completed"                                    │
│    - submitted_at: now()                                    │
│                                                              │
│    Creates: AssessmentTest record (for history)             │
│                                                              │
│    Updates applicant:                                       │
│    - stage: "Assessment Test" (stays)                       │
│    - Or stage: "Rejected" if failed                         │
│                                                              │
│    Sends: Email to applicant with score and result          │
└─────────────────────────────────────────────────────────────┘
```

---

## Flow 3: HR Reviews Applicant's Test

```
┌─────────────────────────────────────────────────────────────┐
│ 1. HR OPENS APPLICANT PROFILE                               │
│                                                              │
│    Applicant Management → Applicants → {name}               │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. HR CLICKS "TEST & ANSWERS"                               │
│                                                              │
│    GET /api/v1/assessment-invites?applicant_id={id}         │
│                                                              │
│    For completed invites, returns:                          │
│    {                                                        │
│      assessment_invite_id: 123,                             │
│      status: "Completed",                                   │
│      total_score: 85.00,                                    │
│      result: "Passed",                                      │
│      questions: [                                           │
│        {                                                    │
│          title: "Handling Complaints",                      │
│          category: "Guest Service",                         │
│          scenario: "A guest is upset...",                   │
│          options: ["A", "B", "C", "D"],                     │
│          correctIndex: 1,  ← Staff sees this               │
│          points: 20                                         │
│        },                                                   │
│        ...                                                  │
│      ],                                                     │
│      answers: [1, 0, 2, 3, 1, ...]  ← Applicant's choices  │
│    }                                                        │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. DIALOG DISPLAYS RESULTS                                  │
│                                                              │
│    Grouped by category:                                     │
│                                                              │
│    ┌───────────────────────────────────────┐               │
│    │ Guest Service                          │               │
│    ├───────────────────────────────────────┤               │
│    │ Q1: Handling Complaints                │               │
│    │ Scenario: A guest is upset...          │               │
│    │                                        │               │
│    │ ○ A. Ignore                            │               │
│    │ ✓ B. Offer solution ← Correct          │ Green        │
│    │ ⊗ C. Argue         ← Picked            │ Red (wrong)  │
│    │ ○ D. Call security                     │               │
│    │                                        │               │
│    │ Points: 0 / 20                         │               │
│    └───────────────────────────────────────┘               │
│                                                              │
│    ┌───────────────────────────────────────┐               │
│    │ Safety & Sanitation                    │               │
│    ├───────────────────────────────────────┤               │
│    │ Q2: Handling Spills                    │               │
│    │ ✓ A. Clean immediately ← Correct       │ Green        │
│    │ ✓                      ← Picked        │ Blue (right) │
│    │ ○ B. Walk away                         │               │
│    │ ○ C. Take photo                        │               │
│    │ ○ D. Call maintenance                  │               │
│    │                                        │               │
│    │ Points: 20 / 20                        │               │
│    └───────────────────────────────────────┘               │
│                                                              │
│    Total: 85 / 100 (85%) - PASSED                          │
└─────────────────────────────────────────────────────────────┘
```

---

## Data Model Relationships

```
positions
├── position_id (PK)
├── title
└── requires_assessment

         ⬇ 1:N

position_assessment_questions
├── question_id (PK)
├── position_id (FK)
├── title
├── category
├── scenario
├── options_json        [4 strings]
├── correct_index       0-3
├── points
├── is_active
└── timestamps

         ⬇ Read by

AssessmentQuestionSelector
├── Fetches active questions
├── Groups by category
├── Randomly selects subset
└── Returns snapshot

         ⬇ Used by

assessment_invites (applicant_evaluations)
├── evaluation_id (PK)
├── applicant_id (FK)
├── token
├── questions_json      ← Snapshot from bank
├── answers_json        ← Applicant's answers
├── total_score
├── result
├── status
└── timestamps

         ⬇ Linked to

applicants
├── applicant_id (PK)
├── job_post_id (FK)
├── stage               ← Updated based on result
└── ...

         ⬇ Through

job_posts
├── job_post_id (PK)
├── position_id (FK)    ← Links back to position
└── ...
```

---

## Security Flow

```
┌─────────────────────────────────────────────────────────────┐
│ STAFF ENDPOINTS (Authenticated)                             │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│ Create/Edit Questions                                       │
│   ↓ Requires: Core HCM:Edit permission                      │
│   ↓ Policy: PositionAssessmentQuestionPolicy                │
│   ↓ Returns: Full question with correctIndex                │
│                                                              │
│ View Questions                                              │
│   ↓ Requires: Core HCM permission                           │
│   ↓ Returns: Full question with correctIndex                │
│                                                              │
│ Create Invite                                               │
│   ↓ Requires: Applicant Management permission               │
│   ↓ Draws from bank, snapshots to invite                    │
│   ↓ Emails link to applicant                                │
│                                                              │
│ View Completed Invites                                      │
│   ↓ Requires: Applicant Management permission               │
│   ↓ Returns: questions WITH correctIndex                    │
│   ↓ Returns: answers (applicant's choices)                  │
│                                                              │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│ PUBLIC ENDPOINTS (No Authentication)                        │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│ View Test (by token)                                        │
│   ↓ No auth required, token is secret                       │
│   ↓ Returns: questions WITHOUT correctIndex                 │
│   ↓ Rate limited                                            │
│                                                              │
│ Submit Test (by token)                                      │
│   ↓ No auth required, token is secret                       │
│   ↓ Scoring happens server-side                             │
│   ↓ Token becomes single-use (status: Completed)            │
│   ↓ Rate limited                                            │
│                                                              │
└─────────────────────────────────────────────────────────────┘

NEVER EXPOSED TO PUBLIC:
✗ correct_index / correctIndex in public API responses
✗ Question bank (position_assessment_questions table)
✗ Other applicants' answers
✗ Other invites' tokens
```

---

## AI Generation Flow (Detailed)

```
POST /api/v1/positions/{id}/assessment-questions/generate

         ↓

AssessmentQuestionGenerator::forPosition()
│
├─→ 1. Load position and latest job post
│
├─→ 2. Build grounding text
│       ├── Position: title, department, level
│       ├── Summary: job_post.summary
│       ├── Description: job_post.description
│       ├── Responsibilities: job_post.responsibilities_json
│       ├── Qualifications: job_post.qualifications_json
│       └── Skills: job_post.skills_json
│
├─→ 3. Build AI prompt
│       ├── Context: "You are an instructional designer..."
│       ├── Task: "Create N scenario questions for {position}"
│       ├── Categories: "Generate 3-5 role-appropriate categories"
│       ├── Rules: Grounding, format, Philippine English
│       └── Grounding text (excerpt, max 10k chars)
│
├─→ 4. Call providerChain() [inherited from LmsQuizGenerator]
│       │
│       ├─→ For each provider (Groq → OpenRouter → Gemini):
│       │   │
│       │   ├─→ Check cooldown (cached block)
│       │   │   └─→ Skip if provider blocked
│       │   │
│       │   ├─→ For each attempt (1-3):
│       │   │   │
│       │   │   ├─→ Check budget remaining
│       │   │   │
│       │   │   ├─→ POST to provider API
│       │   │   │   ├── Groq: api.groq.com/openai/v1/chat/completions
│       │   │   │   ├── OpenRouter: openrouter.ai/api/v1/chat/completions
│       │   │   │   └── Gemini: generativelanguage.googleapis.com/...
│       │   │   │
│       │   │   ├─→ Parse JSON response
│       │   │   │   └─→ Strip markdown fences if present
│       │   │   │
│       │   │   ├─→ Validate questions
│       │   │   │   ├── Title required, max 190 chars
│       │   │   │   ├── Category max 80 chars
│       │   │   │   ├── Options exactly 4, distinct
│       │   │   │   ├── Correct index 0-3
│       │   │   │   └── Points 0-100
│       │   │   │
│       │   │   ├─→ Success? (≥3 valid questions)
│       │   │   │   ├── Yes: Record success, return
│       │   │   │   └── No: Retry
│       │   │   │
│       │   │   └─→ Failure?
│       │   │       ├── 429/402: Block provider, try next
│       │   │       ├── 401/403: Block provider (auth error)
│       │   │       ├── 404: Block provider (bad model)
│       │   │       ├── 400: Block provider (bad request)
│       │   │       └── 500/502/503/504: Retry
│       │   │
│       │   └─→ Budget exhausted? Break
│       │
│       └─→ All providers failed?
│           └─→ Return error (no cloze fallback for assessments)
│
├─→ 5. normalizeQuestions() [overridden]
│       └── Shape for assessment bank (not LMS quiz format)
│
└─→ 6. Return result
        ├── Success: { ok: true, questions: [...], generated_by, via }
        └── Failure: { ok: false, error: "...", code: "..." }

Controller returns:
├── 200: Draft questions (not saved)
└── 422: Error message
```

---

## Question Selection Flow (Detailed)

```
POST /api/v1/applicants/{id}/assessment-invites { count: 10 }

         ↓

AssessmentQuestionSelector::selectForTest()
│
├─→ 1. Fetch active questions
│       SELECT * FROM position_assessment_questions
│       WHERE position_id = ? AND is_active = true
│
├─→ 2. Group by category
│       {
│         "Guest Service": [Q1, Q2, Q3, Q4, Q5, Q6],
│         "Safety": [Q7, Q8, Q9, Q10],
│         "Role Knowledge": [Q11, Q12, Q13]
│       }
│
├─→ 3. Order categories alphabetically
│       ["Guest Service", "Role Knowledge", "Safety"]
│
├─→ 4. Pick random starting category
│       Random index: 2
│       Ordered: ["Safety", "Guest Service", "Role Knowledge"]
│       (wraps around alphabetically from random start)
│
├─→ 5. Draw questions in sections
│       │
│       ├─→ Section 1: Safety (up to 5)
│       │   ├── Category has 4 questions
│       │   ├── Draw all 4 randomly: [Q7, Q9, Q10, Q8]
│       │   └── Questions 1-4 of test
│       │
│       ├─→ Section 2: Guest Service (up to 5)
│       │   ├── Category has 6 questions
│       │   ├── Draw 5 randomly: [Q2, Q5, Q1, Q6, Q3]
│       │   └── Questions 5-9 of test
│       │
│       ├─→ Section 3: Role Knowledge (up to 5)
│       │   ├── Category has 3 questions
│       │   ├── Draw 1 (count limit reached): [Q11]
│       │   └── Question 10 of test
│       │
│       └─→ Total: 10 questions drawn
│
└─→ 6. Return snapshot
        {
          questions: [
            { title, category: "Safety", scenario, options, correctIndex, points },
            { title, category: "Safety", ... },
            ...
            { title, category: "Guest Service", ... },
            ...
            { title, category: "Role Knowledge", ... }
          ]
        }

Controller:
├─→ Creates AssessmentInvite with questions_json
├─→ Emails link to applicant
└─→ Returns 201 Created
```

---

## State Transitions

```
Position Assessment Questions:
┌──────────┐
│  Empty   │  ← Initial state (new position)
└────┬─────┘
     │ HR creates/generates questions
     ▼
┌──────────┐
│  Active  │  ← Questions exist, is_active = true
└────┬─────┘
     │ HR retires question
     ▼
┌──────────┐
│ Retired  │  ← Question exists, is_active = false
└────┬─────┘
     │ HR reactivates or deletes
     ▼
┌──────────┐    ┌─────────┐
│  Active  │ or │ Deleted │
└──────────┘    └─────────┘
```

```
Assessment Invite:
┌──────────┐
│ Pending  │  ← Created, link emailed
└────┬─────┘
     │ Token expires
     ├────────────┐
     │            ▼
     │      ┌──────────┐
     │      │ Expired  │  ← Past expires_at
     │      └──────────┘
     │
     │ Applicant submits
     ▼
┌───────────┐
│ Completed │  ← Has answers, score, result
└───────────┘
```

```
Applicant Stage (Assessment):
┌────────────┐
│  Screened  │  ← Initial
└──────┬─────┘
       │ Passes interview assessment
       ▼
┌────────────────┐
│Assessment Test │  ← Eligible for test
└──────┬─────────┘
       │
       ├─→ Test passed
       │   └─→ Stage: "Assessment Test" (stays)
       │
       └─→ Test failed
           └─→ Stage: "Rejected"
                Status: "not-fit"
```

---

This visualization covers all major flows in the assessment bank system. For implementation details, see the other documentation files.
