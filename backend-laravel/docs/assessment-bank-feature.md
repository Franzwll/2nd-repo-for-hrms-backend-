# Position-Based Assessment Bank Feature

## Purpose

This feature replaces the hardcoded frontend assessment question bank with a database-backed, position-specific bank that HR manages in Core HCM. Every position can have its own set of questions grounded in its job post, ensuring applicants receive relevant, role-appropriate assessment tests.

## User Stories

### As an HR Manager
- I want to create assessment questions specific to each position
- I want to generate draft questions using AI based on the job post
- I want to review and edit AI-generated questions before use
- I want to organize questions by categories (Guest Service, Safety, etc.)
- I want to retire outdated questions without deleting assessment history
- I want the system to prevent sending tests when no questions exist

### As a Recruiter
- I want to send assessment test links without manually selecting questions
- I want tests to automatically use the latest approved questions for each position
- I want to see what questions an applicant answered and their responses
- I want test content to remain stable after the link is sent

### As an Applicant
- I want to receive a test that matches the position I applied for
- I want questions organized by clear categories
- I want realistic workplace scenarios, not trivia

## Architecture

### Data Model

```
position_assessment_questions
├── question_id (PK)
├── position_id (FK → positions, cascade)
├── title (varchar 190)
├── category (varchar 80, default "Role Knowledge")
├── scenario (text, nullable)
├── options_json (json, 4 strings)
├── correct_index (tinyint, 0-3)
├── points (decimal 5,2, default 20)
├── is_active (boolean, default true)
└── timestamps
```

**Relationships:**
- `Position` hasMany `PositionAssessmentQuestion`
- `PositionAssessmentQuestion` belongsTo `Position`
- Cascade delete: Position removal deletes its questions

### Question Selection

When an invite is created:

1. Fetch all active questions for the position
2. Group by category, sort alphabetically
3. Pick a random starting category
4. Draw up to 5 questions from first category
5. Move to next category, draw up to 5 more
6. Continue until `count` is reached or bank is exhausted
7. Snapshot questions into `assessment_invites.questions_json`

**Sections:** Questions are organized in consecutive blocks of up to 5 per category. A 10-question test typically covers 2 categories (5 each), while a 20-question test might cover 4 categories.

**Randomization:** Starting category is random, but section order is stable per invite to maintain consistency after the link is emailed.

**Immutability:** Once saved to `questions_json`, the invite's questions never change, even if the bank is later edited or deleted.

### AI Generation

**Trigger:** HR clicks "Generate with AI" in Edit Position

**Input:**
- Position title, department, level
- Latest job post: summary, description, responsibilities, qualifications, skills

**Process:**
1. Build grounding text from job post
2. Send prompt to AI provider chain (Groq → OpenRouter → Gemini)
3. AI generates 3-5 category names (e.g., "Guest Service", "Safety")
4. AI creates N questions, each tagged with a category
5. Validate: title required, 4 distinct options, valid correct_index
6. Return draft (not saved)

**Output:** Array of question objects ready for HR review

**No cloze fallback:** Unlike LMS quizzes, assessment questions never fall back to automatically generated cloze items. If all AI providers fail, the endpoint returns 422 and HR writes questions manually.

## API Reference

### Core HCM Endpoints

#### List Questions
```
GET /api/v1/positions/{position}/assessment-questions
Permission: Core HCM
```

Response:
```json
{
  "position_id": 1,
  "position_title": "Restaurant Server",
  "questions": [...],
  "active_count": 12,
  "total_count": 15
}
```

#### Create Question
```
POST /api/v1/positions/{position}/assessment-questions
Permission: Core HCM:Edit

{
  "title": "Handling Guest Complaints",
  "category": "Guest Service",
  "scenario": "A guest complains about room noise. What do you do?",
  "options": ["Ignore", "Offer to move room", "Argue", "Call security"],
  "correct_index": 1,
  "points": 20,
  "is_active": true
}
```

#### Update Question
```
PUT /api/v1/assessment-questions/{question}
Permission: Core HCM:Edit

{
  "title": "Updated title",
  "is_active": false
}
```

#### Delete Question
```
DELETE /api/v1/assessment-questions/{question}
Permission: Core HCM:Edit
```

#### Bulk Create
```
POST /api/v1/positions/{position}/assessment-questions/bulk
Permission: Core HCM:Edit

{
  "questions": [
    { title, category, scenario, options, correct_index, points },
    { title, category, scenario, options, correct_index, points }
  ]
}
```

#### Generate with AI
```
POST /api/v1/positions/{position}/assessment-questions/generate
Permission: Core HCM:Edit

{
  "count": 10  // 5-20
}
```

### Applicant Management Endpoints

#### Create Assessment Invite
```
POST /api/v1/applicants/{applicant}/assessment-invites
Permission: Applicant Management

{
  "count": 10,                // optional, 1-20, default 10
  "test_title": "...",        // optional, defaults to "{position} — Job Knowledge Test"
  "passing_score": 75,        // optional, default 75
  "expires_in_days": 7        // optional, default 7
}
```

**Changes from previous version:**
- ❌ `questions_json` removed (now drawn from bank)
- ✅ `count` added
- ✅ `test_title` now optional

**New 422 error:**
```json
{
  "message": "This position has no assessment questions yet. Add or generate them in Core HCM → Edit Position → Assessment Questions."
}
```

#### List Invites (Staff)
```
GET /api/v1/assessment-invites?applicant_id={id}
Permission: Applicant Management
```

**New fields for completed invites:**
```json
{
  "data": [{
    ...
    "status": "Completed",
    "questions": [
      {
        "title": "...",
        "category": "Guest Service",
        "scenario": "...",
        "options": ["A", "B", "C", "D"],
        "correctIndex": 1,
        "points": 20
      }
    ],
    "answers": [1, 0, 2, ...]
  }]
}
```

#### Show Invite (Public)
```
GET /api/v1/assessment-invites/{token}
No authentication
```

**Added `category`, still strips `correctIndex`:**
```json
{
  "data": {
    "questions": [
      {
        "title": "...",
        "category": "Guest Service",
        "scenario": "...",
        "options": ["A", "B", "C", "D"],
        "points": 20
      }
    ]
  }
}
```

#### Submit Test (Public)
```
POST /api/v1/assessment-invites/{token}/submit
No authentication

{
  "answers": [1, 0, 2, 3, 1, ...]
}
```

No changes to submit behavior.

## Frontend Requirements

### Core HCM: Edit Position Dialog

**New Section:** "Assessment Questions — N active"

**"Manage questions" button opens:**
- Question list grouped by category
- Each question shows: title, scenario excerpt, correct answer, points, active state
- Edit and delete actions per question
- Empty state message when no questions

**Add Question Form:**
- Title (text, required, max 190)
- Category (text input with suggestions from existing categories, default "Role Knowledge")
- Scenario (textarea, optional)
- Four option inputs (text, required, distinct)
- Radio button to mark correct option (0-3)
- Points (number, 0-100, default 20)
- Active toggle (default true)

**Generate with AI:**
- Count input (5-20, default 10)
- Calls `/api/v1/positions/{position}/assessment-questions/generate`
- Shows draft in editable list
- Each draft can be edited before save
- "Save all" button commits via `/bulk` endpoint
- Error states:
  - No job post: "Publish a job post first"
  - Empty job post: "Add responsibilities and skills"
  - AI unavailable: Shows provider error

**For new positions:**
- Button is disabled until position is saved
- Message: "Save the position first"

### Applicant Management

#### Remove
- In-browser assessment test runner (`openAssessmentTest`, `testingTest` dialog)
- `MOCK_ASSESSMENT_QUESTIONS*` constants
- `getMockAssessmentQuestions()` function
- "Start test" action in applicant profile and row actions

#### Update: "Send test link" action
- Remove questions input field
- Add optional `count` input (1-20, default 10)
- `test_title` becomes optional
- Handle 422 error showing "This position has no assessment questions yet. Add or generate them in Core HCM → Edit Position → Assessment Questions."
- Toast message shows test URL and email status

#### Update: "Test & Answers" dialog
- Read questions from `invite.questions` (staff API includes this for completed invites)
- Read answers from `invite.answers`
- Group questions by category with section headings
- Show each question with:
  - Category (if different from previous)
  - Title and scenario
  - Four options
  - Mark correct option (green)
  - Mark applicant's picked option (blue if correct, red if wrong)
  - Points earned
- For paper tests (no matching invite), show stored `questions` with scores only

### Public Test Page

**Minor change:**
- When question category changes from previous, show category name as a section heading
- Keep existing timer, progress, scoring, and submit behavior

## Migration Guide

### Database Migration

```bash
php artisan migrate --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php
```

### Backfill Questions

The old hardcoded banks covered 5 positions:
- Restaurant Server
- Bartender
- Line Cook
- Pastry Chef
- Housekeeping Attendant

**Options:**
1. **Manual entry:** HR re-enters questions via Core HCM UI
2. **AI generation:** HR uses "Generate with AI" after ensuring job posts have responsibilities/skills
3. **Bulk import:** Write a seeder to convert old questions to bank rows

**Recommended:** Use AI generation for consistency and position-specific grounding.

### Frontend Deployment Order

1. Deploy backend (includes new endpoints, old invite endpoint still works)
2. Test new Core HCM question bank UI in staging
3. Backfill questions for key positions
4. Deploy Applicant Management changes (removes old test runner)
5. Verify public test page shows categories
6. Remove old `MOCK_ASSESSMENT_QUESTIONS*` code

## Configuration

### AI Providers (Optional)

```env
# Groq (fastest)
CHAT_GROQ_API_KEY=gsk_...
CHAT_GROQ_MODEL=llama-3.3-70b-versatile

# OpenRouter (fallback)
CHAT_OPENROUTER_API_KEY=sk-or-v1-...
CHAT_OPENROUTER_MODEL=meta-llama/llama-3.1-70b-instruct

# Google Gemini (second fallback)
GEMINI_API_KEY=AIza...
GEMINI_MODEL=gemini-2.0-flash-exp

# Gemini fallback key (third fallback)
GEMINI_FALLBACK_API_KEY=AIza...
GEMINI_FALLBACK_MODEL=gemini-2.0-flash-exp

# Budget for AI generation (seconds)
ESS_LMS_QUIZ_BUDGET=45
```

If no provider is configured, manual question entry still works.

## Security

- **Answer key never reaches browser:** Public API strips `correctIndex`
- **Staff-only answer key:** Completed invites include `correctIndex` only in staff list API
- **Snapshot immutability:** Invites store a copy of questions, so bank edits don't change sent tests
- **Permission gates:** CoreHCM:Edit required for bank changes, Core HCM for read

## Testing

```bash
# Backend unit tests
php artisan test --filter=PositionAssessmentQuestion
php artisan test --filter=AssessmentInviteWithBank

# Frontend (after implementation)
npx tsc --noEmit
npm run lint
```

**Manual verification:**
1. Create position with job post
2. Generate questions with AI
3. Edit questions
4. Send test link to applicant
5. Complete test
6. View Test & Answers dialog
7. Verify correct/picked options display correctly
8. Delete position, verify questions cascade

## Performance

- **Question selection:** Single query with indexes on `(position_id, is_active)` and `(position_id, category)`
- **AI generation:** 45s budget, cached provider failures (cooldowns)
- **Invite creation:** Snapshots questions, no additional queries on test load

## Future Enhancements

- Per-position passing score and timer settings
- Per-category scoring (must pass each section)
- Question difficulty levels
- Question usage analytics (which questions fail most often)
- Import questions from CSV
- Question versioning (track edits over time)
- Shared question library across similar positions
- Randomize option order per attempt

## Support

**Documentation:**
- Spec: `docs/superpowers/specs/2026-11-25-position-assessment-bank-design.md`
- Implementation: `ASSESSMENT_BANK_IMPLEMENTATION.md`
- AI generation: `docs/assessment-ai-generation.md`

**Code:**
- Models: `app/Models/PositionAssessmentQuestion.php`
- Services: `app/Services/AssessmentQuestionGenerator.php`, `app/Services/AssessmentQuestionSelector.php`
- Controllers: `Modules/CoreHCM/app/Http/Controllers/PositionAssessmentQuestionController.php`
- Tests: `tests/Feature/PositionAssessmentQuestionTest.php`, `tests/Feature/AssessmentInviteWithBankTest.php`
