# Next Steps - Assessment Bank Implementation

## Immediate Actions (Backend Verification)

### 1. Start Database and Run Migration

```bash
# Start your MySQL server (if not running)
# Then run the migration
cd backend-laravel
php artisan migrate --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php
```

Expected output:
```
Migration table created successfully.
Migrating: 2026_11_25_115400_create_position_assessment_questions_table
Migrated:  2026_11_25_115400_create_position_assessment_questions_table (XXms)
```

### 2. Run Backend Tests

```bash
# Test the question bank CRUD
php artisan test --filter=PositionAssessmentQuestionTest

# Test the invite integration
php artisan test --filter=AssessmentInviteWithBankTest

# Or run all tests
php artisan test
```

Expected: All tests should pass (green).

### 3. Manual API Testing (Optional but Recommended)

Use Postman, Insomnia, or curl to verify endpoints:

#### Create a test question
```bash
POST http://localhost:8000/api/v1/positions/1/assessment-questions
Authorization: Bearer {your_token}
Content-Type: application/json

{
  "title": "Guest Service Test",
  "category": "Guest Service",
  "scenario": "A guest asks for help with luggage. What do you do?",
  "options": [
    "Help them immediately",
    "Ignore them",
    "Call security",
    "Tell them to wait"
  ],
  "correct_index": 0,
  "points": 20,
  "is_active": true
}
```

#### Generate questions with AI
```bash
POST http://localhost:8000/api/v1/positions/1/assessment-questions/generate
Authorization: Bearer {your_token}
Content-Type: application/json

{
  "count": 10
}
```

Note: Requires a job post and AI provider configuration (GEMINI_API_KEY, CHAT_GROQ_API_KEY, or CHAT_OPENROUTER_API_KEY).

#### Create an invite (uses bank)
```bash
POST http://localhost:8000/api/v1/applicants/1/assessment-invites
Authorization: Bearer {your_token}
Content-Type: application/json

{
  "count": 10
}
```

Expected: Should draw questions from the bank or return 422 if empty.

## Frontend Implementation

### Phase 1: Core HCM - Question Bank UI (Priority: High)

**Location**: `frontend/src/components/CoreHCM/PositionForm.tsx` (or similar)

#### Files to Create/Modify:

1. **Create**: `frontend/src/components/CoreHCM/AssessmentQuestionBank.tsx`
   - Question list grouped by category
   - Add/edit question form
   - Delete confirmation
   - Active/inactive toggle
   - Empty state

2. **Create**: `frontend/src/components/CoreHCM/AssessmentQuestionForm.tsx`
   - Title input (max 190 chars)
   - Category input with suggestions
   - Scenario textarea
   - Four option inputs
   - Radio buttons for correct answer
   - Points input (default 20)
   - Active toggle

3. **Create**: `frontend/src/components/CoreHCM/AssessmentQuestionGenerator.tsx`
   - Count input (5-20)
   - Generate button
   - Draft review list
   - Edit draft functionality
   - Save all button

4. **Update**: `frontend/src/components/CoreHCM/EditPosition.tsx` (or PositionDialog.tsx)
   - Add "Assessment Questions" section below requires_assessment toggle
   - Show "N active questions" count
   - "Manage questions" button opens AssessmentQuestionBank dialog

#### API Integration:

```typescript
// API calls needed
const assessmentQuestionAPI = {
  // List questions
  list: (positionId: number) => 
    GET(`/api/v1/positions/${positionId}/assessment-questions`),
  
  // Create question
  create: (positionId: number, data: QuestionData) => 
    POST(`/api/v1/positions/${positionId}/assessment-questions`, data),
  
  // Update question
  update: (questionId: number, data: Partial<QuestionData>) => 
    PUT(`/api/v1/assessment-questions/${questionId}`, data),
  
  // Delete question
  delete: (questionId: number) => 
    DELETE(`/api/v1/assessment-questions/${questionId}`),
  
  // Bulk create
  bulkCreate: (positionId: number, questions: QuestionData[]) => 
    POST(`/api/v1/positions/${positionId}/assessment-questions/bulk`, { questions }),
  
  // Generate with AI
  generate: (positionId: number, count: number) => 
    POST(`/api/v1/positions/${positionId}/assessment-questions/generate`, { count })
};
```

#### Types:

```typescript
interface AssessmentQuestion {
  question_id?: number;
  title: string;
  category: string;
  scenario: string | null;
  options: string[]; // exactly 4
  correct_index: number; // 0-3
  points: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

interface QuestionBankResponse {
  position_id: number;
  position_title: string;
  questions: AssessmentQuestion[];
  active_count: number;
  total_count: number;
}
```

### Phase 2: Applicant Management Updates (Priority: High)

#### Files to Modify:

1. **Update**: `frontend/src/components/ApplicantManagement/ApplicantManagement.tsx`
   - **Remove**: In-browser test runner dialog
   - **Remove**: `testingTest` state
   - **Remove**: `openAssessmentTest` function
   - **Remove**: "Start test" button/action

2. **Update**: Assessment invite creation
   - **Remove**: Questions input/selection UI
   - **Add**: Count input (1-20, default 10)
   - **Make optional**: Test title (show default: "{position} — Job Knowledge Test")
   - **Handle new 422**: Show "No questions available, go to Core HCM" message

3. **Update**: "Test & Answers" dialog
   - Fetch invite with questions and answers from API
   - Group questions by category
   - Show category headings
   - Display correct option (green) and applicant's choice (blue/red)
   - Handle paper tests (no invite snapshot)

4. **Delete**: Remove these (if they exist):
   - `MOCK_ASSESSMENT_QUESTIONS` constants
   - `MOCK_ASSESSMENT_QUESTIONS_BACKUP` constants
   - `getMockAssessmentQuestions()` function
   - Any hardcoded question arrays

#### Updated API calls:

```typescript
// Create invite - simplified
const createInvite = async (applicantId: number) => {
  const response = await POST(`/api/v1/applicants/${applicantId}/assessment-invites`, {
    count: 10, // or from user input
    // test_title is optional
    // questions_json is removed
  });
  
  if (response.status === 422) {
    // Show error pointing to Core HCM
    showError(response.data.message);
  }
  
  return response;
};

// Fetch invites - now includes questions/answers for completed
const fetchInvites = async (applicantId: number) => {
  const response = await GET(`/api/v1/assessment-invites?applicant_id=${applicantId}`);
  
  // response.data contains questions and answers for completed invites
  return response.data;
};
```

### Phase 3: Public Test Page Updates (Priority: Medium)

**Location**: `frontend/src/pages/AssessmentTest.tsx` (or similar)

#### Changes needed:

1. **Add**: Category section headings
   - Track previous question's category
   - When category changes, show heading
   - Style as a visual separator

```tsx
{questions.map((q, index) => (
  <div key={index}>
    {(index === 0 || q.category !== questions[index - 1].category) && (
      <div className="category-heading">
        <h3>{q.category}</h3>
      </div>
    )}
    <QuestionCard question={q} />
  </div>
))}
```

2. **No other changes needed**:
   - Timer stays the same
   - Scoring stays the same
   - Submit flow stays the same

## Validation & Testing

### Manual Testing Checklist

#### Core HCM:
- [ ] Can open question bank for a position
- [ ] Can create a question manually
- [ ] Category defaults to "Role Knowledge" when empty
- [ ] Cannot submit with fewer than 4 options
- [ ] Cannot submit with duplicate options
- [ ] Can edit a question
- [ ] Can delete a question
- [ ] Can toggle is_active
- [ ] Can generate questions with AI (if provider configured)
- [ ] Generated questions are editable before save
- [ ] Can save all generated questions at once
- [ ] Empty state shows helpful message
- [ ] For new position, button is disabled until saved

#### Applicant Management:
- [ ] "Send test link" action no longer shows questions input
- [ ] Shows count input (default 10)
- [ ] Shows helpful error when position has no questions
- [ ] Email is sent with test link
- [ ] Test link in email works
- [ ] "Test & Answers" dialog shows questions from invite snapshot
- [ ] Dialog shows correct answer highlighted
- [ ] Dialog shows applicant's picked answer
- [ ] Dialog groups questions by category

#### Public Test Page:
- [ ] Category headings appear when category changes
- [ ] Questions display correctly
- [ ] Timer works
- [ ] Can submit test
- [ ] Score is calculated correctly

#### Edge Cases:
- [ ] Position with no questions blocks invite creation
- [ ] Position with only inactive questions blocks invite creation
- [ ] Deleting position deletes its questions
- [ ] Editing question bank after invite sent doesn't change invite
- [ ] Generate fails gracefully when no job post exists
- [ ] Generate fails gracefully when job post is empty
- [ ] Generate fails gracefully when no AI provider configured

### TypeScript Compilation

```bash
cd frontend
npx tsc --noEmit
```

Expected: No type errors.

### Linting

```bash
cd frontend
npm run lint
```

Expected: No lint errors (or only pre-existing ones).

## Deployment Steps

### 1. Backend First (Safe)

```bash
# Backend can be deployed independently
# Old invite API still works, new endpoints are additive
git add backend-laravel/
git commit -m "feat: add position-based assessment question bank"
git push
```

### 2. Backfill Questions (Before Frontend)

**Option A: Manual Entry**
- HR goes to Core HCM → Edit Position
- For each position that previously had hardcoded questions
- Manually re-enter questions in the bank

**Option B: AI Generation**
- Ensure job posts have responsibilities and skills
- Use "Generate with AI" for each position
- Review and save

**Option C: Seeder Script**
- Write a Laravel seeder to import old questions
- Map old hardcoded questions to position IDs
- Run seeder: `php artisan db:seed --class=AssessmentQuestionSeeder`

### 3. Frontend Second

```bash
# After questions are backfilled
cd frontend
npm run build
# Deploy frontend
```

### 4. Verify in Production

- Test creating questions
- Test generating questions
- Test sending invites
- Test taking test
- Test viewing results

## Rollback Plan

If issues arise:

### Backend Rollback:
```bash
# Rollback migration
php artisan migrate:rollback --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php

# Or restore from backup
```

### Frontend Rollback:
- Revert frontend changes
- Old hardcoded banks still work with old backend

### Partial Deployment Safety:
- Backend changes are additive (old API still works)
- Frontend changes can be deployed gradually:
  1. First: Core HCM question bank (new feature)
  2. Then: Applicant Management updates (after questions exist)
  3. Finally: Public page category headings (cosmetic)

## Support & Troubleshooting

### Common Issues:

**Migration fails:**
- Check database connection
- Ensure positions table exists
- Check for naming conflicts

**Tests fail:**
- Ensure test database is fresh: `php artisan test --env=testing`
- Check seeder runs: `DatabaseSeeder` must exist
- Verify permissions exist: `Core HCM`, `Core HCM:Edit`

**AI generation fails:**
- Check `.env` has at least one provider key
- Verify job post exists for position
- Check job post has content (responsibilities/skills)
- Review logs for provider errors

**Invite creation returns 422:**
- Position has no active questions
- Add questions in Core HCM first

**Questions don't appear in invite:**
- Check questions are marked `is_active = true`
- Verify position_id matches

### Getting Help:

- **Implementation docs**: `backend-laravel/ASSESSMENT_BANK_IMPLEMENTATION.md`
- **Feature docs**: `backend-laravel/docs/assessment-bank-feature.md`
- **AI generation docs**: `backend-laravel/docs/assessment-ai-generation.md`
- **Original spec**: `docs/superpowers/specs/2026-11-25-position-assessment-bank-design.md`

## Timeline Estimate

| Phase | Time | Priority |
|-------|------|----------|
| Backend verification (steps 1-3) | 30 min | Critical |
| Core HCM UI implementation | 4-6 hours | High |
| Applicant Management updates | 2-3 hours | High |
| Public page updates | 30 min | Medium |
| Testing & QA | 2-3 hours | Critical |
| Backfill questions | 1-2 hours | High |
| Deployment | 1 hour | Critical |
| **Total** | **11-16 hours** | |

## Success Criteria

✅ Feature is complete when:
1. All backend tests pass
2. Migration runs successfully
3. Can create/edit/delete questions in Core HCM
4. Can generate questions with AI
5. Assessment invites draw from bank
6. Empty bank prevents invite with clear message
7. Completed invites show questions and answers in Test & Answers dialog
8. Public test page shows category headings
9. No hardcoded question banks remain in frontend
10. TypeScript compiles without errors
11. All manual test checklist items pass
12. Production deployment successful

---

**Current Status**: ✅ Backend complete, ready for verification and frontend implementation

**Next Action**: Run steps 1-3 (Backend Verification) to confirm everything works
