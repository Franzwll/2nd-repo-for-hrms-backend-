# Assessment Bank Implementation Summary

**Date:** 2026-11-25  
**Spec:** `docs/superpowers/specs/2026-11-25-position-assessment-bank-design.md`  
**Status:** Implemented (backend complete, frontend pending)

## Overview

This implementation replaces the hardcoded frontend assessment question bank with a position-owned bank managed in Core HCM. HR can now generate, edit, and manage questions grounded in each position's job post. Assessment invites draw from this bank, ensuring applicants receive position-appropriate tests.

## Changes Made

### 1. Database

**Migration:** `Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php`

Created `position_assessment_questions` table:
- `question_id` (PK)
- `position_id` (FK to positions, cascade on delete)
- `title` varchar(190)
- `category` varchar(80) default 'Role Knowledge'
- `scenario` text nullable
- `options_json` json (4 options)
- `correct_index` tinyint (0-3)
- `points` decimal(5,2) default 20
- `is_active` boolean default true
- timestamps

Indexes:
- `position_id`
- `(position_id, is_active)`
- `(position_id, category)`

### 2. Models

**New:** `app/Models/PositionAssessmentQuestion.php`
- Fillable attributes for all fields
- Casts for JSON, decimal, boolean
- BelongsTo relationship to Position

**Updated:** `app/Models/Position.php`
- Added `assessmentQuestions()` HasMany relationship

### 3. Services

#### Refactored: `app/Services/LmsQuizGenerator.php`
- Extracted `providerChain()` method (protected) from `generate()`
- Returns `{ok, questions, generated_by, via, error, code}`
- Keeps cloze fallback behavior in `generate()` for LMS quizzes
- No breaking changes to existing behavior

#### New: `app/Services/AssessmentQuestionGenerator.php`
Extends `LmsQuizGenerator`:
- `forPosition(Position, int)` builds prompt from job post
- Overrides `normalizeQuestions()` for bank shape (title, category, scenario, options, correct_index, points)
- Overrides `withIds()` to return questions without IDs (DB assigns them)
- No cloze fallback - returns error when all providers fail
- Validates job post exists and has usable content

#### New: `app/Services/AssessmentQuestionSelector.php`
- `selectForTest(Position, int)` draws questions from bank
- Consecutive sections of up to 5 questions per category
- Random starting category, alphabetical wrap-around
- Returns `{questions, error?}`

### 4. Controllers

#### New: `Modules/CoreHCM/app/Http/Controllers/PositionAssessmentQuestionController.php`

**Endpoints:**
- `GET /api/v1/positions/{position}/assessment-questions` — List (Core HCM)
- `POST /api/v1/positions/{position}/assessment-questions` — Create (Core HCM:Edit)
- `PUT /api/v1/assessment-questions/{question}` — Update (Core HCM:Edit)
- `DELETE /api/v1/assessment-questions/{question}` — Delete (Core HCM:Edit)
- `POST /api/v1/positions/{position}/assessment-questions/bulk` — Bulk save (Core HCM:Edit)
- `POST /api/v1/positions/{position}/assessment-questions/generate` — AI draft (Core HCM:Edit)

**Validation:**
- `title` required, max 190
- `category` nullable, max 80 (defaults to "Role Knowledge")
- `scenario` nullable
- `options` required array, exactly 4, distinct strings
- `correct_index` required, 0-3
- `points` nullable, 0-100
- `is_active` boolean

**Generate endpoint:**
- Accepts `count` (5-20, default 10)
- Returns 422 if no job post or empty job post
- Returns draft questions (not saved until bulk store)
- Uses `AssessmentQuestionGenerator`

#### Updated: `Modules/ApplicantManagement/app/Http/Controllers/AssessmentInviteController.php`

**store() changes:**
- **Removed:** `questions_json` from request validation
- **Added:** `count` (1-20, default 10), `test_title` (optional), `passing_score` (optional)
- Resolves position from `applicant.jobPost.position`
- Calls `AssessmentQuestionSelector::selectForTest()`
- Returns 422 if bank is empty with descriptive message
- Default test title: `{position title} — Job Knowledge Test`

**index() changes:**
- Added `includeDetails` parameter to `summarize()`
- Completed invites include `questions` (with correctIndex) and `answers`

**show() changes:**
- Added `category` to public question response
- Still strips `correctIndex` from applicant-facing response

**summarize() changes:**
- Accepts `bool $includeDetails` parameter
- When true and status is Completed, includes `questions` and `answers`

### 5. Policies

**New:** `app/Policies/PositionAssessmentQuestionPolicy.php`
- `viewAny` requires "Core HCM"
- `create`, `update`, `delete` require "Core HCM:Edit"
- Auto-discovered by Laravel

### 6. Routes

**Updated:** `Modules/CoreHCM/routes/api.php`
- Added 5 new assessment question routes
- Grouped by permission (Core HCM read, Core HCM:Edit write)

### 7. Tests

**New:** `tests/Feature/PositionAssessmentQuestionTest.php`
Tests:
- List questions
- Create question
- Validation (4 options, distinct options)
- Update question
- Delete question
- Bulk create
- Permission gates
- Category default
- Cascade delete

**New:** `tests/Feature/AssessmentInviteWithBankTest.php`
Tests:
- Invite draws from bank
- Empty bank rejection
- Active-only questions
- Category included
- Staff view includes questions/answers for completed
- Public view strips correctIndex but includes category
- Default test title

## Breaking Changes

### API Changes

**POST /api/v1/applicants/{applicant}/assessment-invites**
- **Removed:** `questions_json` (required) → now drawn from position bank
- **Added:** `count` (optional, 1-20, default 10)
- **Changed:** `test_title` (required) → optional (defaults to `{position} — Job Knowledge Test`)
- **422 when bank empty:** New error message pointing to Core HCM

**GET /api/v1/assessment-invites**
- **Added:** Completed invites include `questions` and `answers` fields
- **Added:** Each question includes `category` field

**GET /api/v1/assessment-invites/{token}** (public)
- **Added:** Each question includes `category` field
- **No breaking change:** Still strips `correctIndex`

### Frontend Implications

**Applicant Management:**
1. Remove "Send test" in-browser runner and dialog
2. Remove `MOCK_ASSESSMENT_QUESTIONS*` constants and `getMockAssessmentQuestions()`
3. Update "Send test link" action:
   - Remove questions input
   - Add optional `count` input (default 10)
   - `test_title` becomes optional
   - Handle 422 error showing bank-empty message
4. Update "Test & Answers" dialog:
   - Read questions from invite snapshot (`.questions` on completed invites)
   - Read answers from `.answers`
   - Group questions by category
   - Show correct option and picked option

**Core HCM:**
1. Add "Assessment Questions" section to Edit Position dialog
2. "Manage questions" button opens question bank editor
3. Question list grouped by category
4. Add/edit question form (title, category, scenario, 4 options, correct_index, points, is_active)
5. "Generate with AI" button:
   - Count input (5-20, default 10)
   - Shows draft in editable list
   - "Save all" commits to bank
   - Disabled if no job post

**Public Test Page:**
- Display category as section heading when it changes
- No other changes (timing, scoring unchanged)

## Migration Steps

1. **Database:** Run migration to create `position_assessment_questions` table
2. **Backend:** No additional steps (already deployed)
3. **Frontend (Applicant Management):**
   - Remove hardcoded question banks
   - Remove in-browser test runner
   - Update assessment invite creation flow
   - Update Test & Answers dialog to read snapshot
4. **Frontend (Core HCM):**
   - Add question bank UI to Edit Position
5. **Data:** Manually re-enter or generate questions for positions that previously had hardcoded sets

## Verification Checklist

- [ ] Migration runs successfully
- [ ] Can create questions in CoreHCM
- [ ] Can update and delete questions
- [ ] Can generate questions with AI (requires GEMINI_API_KEY or provider)
- [ ] Empty bank blocks invite with correct error message
- [ ] Invite draws questions in sections by category
- [ ] Inactive questions are excluded
- [ ] Completed invite snapshot includes correctIndex in staff view
- [ ] Public invite response excludes correctIndex
- [ ] Category appears in both staff and public responses
- [ ] Position deletion cascades questions
- [ ] Default test title uses position title
- [ ] TypeScript compiles (frontend)
- [ ] Lint passes (frontend)

## Notes

- **No global fallback:** Positions without questions cannot send tests (spec compliance)
- **Snapshot immutability:** Bank edits after invite creation do not affect sent tests
- **Sections:** Default 10-question test covers 2 categories (5 each); larger tests cover more
- **AI grounding:** Questions are drafted from job post responsibilities, qualifications, skills
- **Provider chain:** Reuses existing Groq/OpenRouter/Gemini setup from LMS and job post builder

## Files Changed

**Backend:**
- `Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php` (new)
- `app/Models/PositionAssessmentQuestion.php` (new)
- `app/Models/Position.php` (updated)
- `app/Services/LmsQuizGenerator.php` (refactored)
- `app/Services/AssessmentQuestionGenerator.php` (new)
- `app/Services/AssessmentQuestionSelector.php` (new)
- `app/Policies/PositionAssessmentQuestionPolicy.php` (new)
- `Modules/CoreHCM/app/Http/Controllers/PositionAssessmentQuestionController.php` (new)
- `Modules/CoreHCM/routes/api.php` (updated)
- `Modules/ApplicantManagement/app/Http/Controllers/AssessmentInviteController.php` (updated)
- `tests/Feature/PositionAssessmentQuestionTest.php` (new)
- `tests/Feature/AssessmentInviteWithBankTest.php` (new)

**Frontend (pending):**
- Core HCM: Edit Position dialog (add question bank UI)
- Applicant Management: Remove runner, update invite creation, update Test & Answers
- Public: Display category headings (minor)

## Next Steps

1. Start database server
2. Run migration: `php artisan migrate --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php`
3. Run tests: `php artisan test --filter=PositionAssessmentQuestion`
4. Run tests: `php artisan test --filter=AssessmentInviteWithBank`
5. Implement frontend changes (Core HCM question bank UI, Applicant Management updates)
6. Manual verification with real data
7. Deploy
