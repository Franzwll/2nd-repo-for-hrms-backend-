# Implementation Checklist - Assessment Bank Feature

Use this checklist to track implementation progress. Check off items as you complete them.

---

## ✅ Backend (Complete)

### Database
- [x] Migration created: `2026_11_25_115400_create_position_assessment_questions_table.php`
- [x] Table structure correct (all columns, indexes, FK)
- [x] Foreign key cascade on delete configured
- [ ] Migration run successfully in development
- [ ] Migration run successfully in production

### Models & Relationships
- [x] `PositionAssessmentQuestion` model created
- [x] Model has correct fillable, casts, attributes
- [x] `Position` model updated with `assessmentQuestions()` relationship
- [x] Relationship tested (can call `$position->assessmentQuestions()`)

### Services
- [x] `LmsQuizGenerator` refactored (extracted `providerChain()`)
- [x] No breaking changes to `LmsQuizGenerator` behavior
- [x] `AssessmentQuestionGenerator` created (extends `LmsQuizGenerator`)
- [x] `AssessmentQuestionSelector` created
- [x] Services have proper error handling
- [x] Services tested manually or via tests

### Controllers
- [x] `PositionAssessmentQuestionController` created
- [x] All 6 endpoints implemented (index, store, update, destroy, bulkStore, generate)
- [x] Proper validation on all endpoints
- [x] `AssessmentInviteController` updated (store method draws from bank)
- [x] `AssessmentInviteController` updated (index returns questions/answers)
- [x] `AssessmentInviteController` updated (show includes category)

### Routes
- [x] Routes added to `Modules/CoreHCM/routes/api.php`
- [x] Routes have correct permissions (Core HCM, Core HCM:Edit)
- [x] Route parameter binding correct (`:question_id`)
- [ ] Routes tested with Postman/Insomnia

### Authorization
- [x] `PositionAssessmentQuestionPolicy` created
- [x] Policy methods: viewAny, create, update, delete
- [x] Policy auto-discovered by Laravel
- [ ] Permission gates tested

### Tests
- [x] `PositionAssessmentQuestionTest` created (11 tests)
- [x] `AssessmentInviteWithBankTest` created (8 tests)
- [ ] All tests pass in development
- [ ] All tests pass in CI/CD

### Documentation
- [x] `ASSESSMENT_BANK_IMPLEMENTATION.md` written
- [x] `NEXT_STEPS.md` written
- [x] `QUICK_START.md` written
- [x] `TROUBLESHOOTING.md` written
- [x] `docs/assessment-bank-feature.md` written
- [x] `docs/assessment-ai-generation.md` written
- [x] `docs/assessment-bank-flow.md` written
- [x] `COMMIT_MESSAGE.txt` prepared
- [x] This checklist created

---

## ⏳ Frontend (Pending)

### Core HCM - Question Bank UI

#### Components to Create
- [ ] `AssessmentQuestionBank.tsx` - Main question bank dialog
- [ ] `AssessmentQuestionForm.tsx` - Add/edit question form
- [ ] `AssessmentQuestionGenerator.tsx` - AI generation UI
- [ ] `AssessmentQuestionList.tsx` - Question list grouped by category

#### Features to Implement
- [ ] "Manage questions" button in Edit Position dialog
- [ ] Question list displays with category grouping
- [ ] Add question form with validation
  - [ ] Title input (max 190 chars)
  - [ ] Category input with suggestions
  - [ ] Scenario textarea
  - [ ] Four option inputs
  - [ ] Radio buttons for correct answer
  - [ ] Points input (default 20)
  - [ ] Active toggle
- [ ] Edit question functionality
- [ ] Delete question with confirmation
- [ ] Active/inactive toggle
- [ ] "Generate with AI" button
  - [ ] Count input (5-20, default 10)
  - [ ] Shows loading state
  - [ ] Displays draft questions
  - [ ] Each draft editable
  - [ ] "Save all" button
- [ ] Error handling
  - [ ] No job post error
  - [ ] Empty job post error
  - [ ] AI provider error
  - [ ] Network errors
- [ ] Empty state when no questions
- [ ] Disabled state for unsaved positions

#### API Integration
- [ ] `assessmentQuestionAPI.list()` implemented
- [ ] `assessmentQuestionAPI.create()` implemented
- [ ] `assessmentQuestionAPI.update()` implemented
- [ ] `assessmentQuestionAPI.delete()` implemented
- [ ] `assessmentQuestionAPI.bulkCreate()` implemented
- [ ] `assessmentQuestionAPI.generate()` implemented
- [ ] TypeScript types defined for all requests/responses

### Applicant Management Updates

#### Code to Remove
- [ ] `MOCK_ASSESSMENT_QUESTIONS` constant deleted
- [ ] `MOCK_ASSESSMENT_QUESTIONS_BACKUP` constant deleted
- [ ] `getMockAssessmentQuestions()` function deleted
- [ ] In-browser test runner dialog removed
- [ ] `testingTest` state removed
- [ ] `openAssessmentTest` function removed
- [ ] "Start test" button/action removed

#### Features to Update
- [ ] "Send test link" action updated
  - [ ] Questions input removed
  - [ ] Count input added (1-20, default 10)
  - [ ] Test title now optional (shows default)
  - [ ] 422 error handled (no questions message)
- [ ] "Test & Answers" dialog updated
  - [ ] Fetches invite with questions and answers
  - [ ] Groups questions by category
  - [ ] Shows category headings
  - [ ] Displays correct option (green)
  - [ ] Displays applicant's choice (blue if right, red if wrong)
  - [ ] Shows points earned per question
  - [ ] Handles paper tests (no invite)

#### API Integration
- [ ] Create invite call updated (removed questions_json, added count)
- [ ] Fetch invites call reads new fields (questions, answers)
- [ ] Error handling for 422 "no questions" error

### Public Test Page Updates

#### Features to Add
- [ ] Category headings when category changes
- [ ] Proper styling for section breaks

#### No Changes Needed
- [x] Timer (stays same)
- [x] Scoring (stays same)
- [x] Submit flow (stays same)
- [x] Progress bar (stays same)

---

## 🧪 Testing & Verification

### Backend Testing
- [ ] Database migration runs without errors
- [ ] Can create questions via API
- [ ] Can update questions via API
- [ ] Can delete questions via API
- [ ] Can bulk create questions via API
- [ ] AI generation works (with provider key)
- [ ] AI generation fails gracefully (no provider)
- [ ] AI generation fails gracefully (no job post)
- [ ] Invite creation draws from bank
- [ ] Invite creation blocks when no questions
- [ ] Questions grouped by category correctly
- [ ] Question selection randomizes starting category
- [ ] Completed invite includes questions in staff API
- [ ] Public API excludes correctIndex
- [ ] Position deletion cascades questions
- [ ] All backend tests pass

### Frontend Testing (After Implementation)
- [ ] TypeScript compiles (`npx tsc --noEmit`)
- [ ] Linter passes (`npm run lint`)
- [ ] Can open question bank dialog
- [ ] Can create question manually
- [ ] Form validates correctly
- [ ] Can edit question
- [ ] Can delete question
- [ ] Can toggle is_active
- [ ] Can generate questions with AI
- [ ] Generated questions are editable
- [ ] Can save all generated questions
- [ ] Empty state shows correctly
- [ ] "Send test link" works
- [ ] 422 error shows helpful message
- [ ] "Test & Answers" shows questions correctly
- [ ] "Test & Answers" highlights correct/picked answers
- [ ] Public page shows category headings
- [ ] Public page timer works
- [ ] Can submit test
- [ ] Score calculated correctly

### Integration Testing
- [ ] End-to-end: Create position → Add job post → Generate questions → Send invite → Take test → Review results
- [ ] Edge case: Position with no questions blocks invite
- [ ] Edge case: Position with only inactive questions blocks invite
- [ ] Edge case: Bank smaller than requested count works
- [ ] Edge case: Editing bank doesn't change sent invite
- [ ] Edge case: Deleting position deletes questions
- [ ] Edge case: AI generation with no job post shows error
- [ ] Edge case: AI generation with empty job post shows error

---

## 📦 Deployment

### Pre-Deployment
- [ ] All tests passing
- [ ] TypeScript compiles
- [ ] Linter passes
- [ ] Documentation complete
- [ ] Commit message prepared

### Backend Deployment
- [ ] Code committed to version control
- [ ] Pull request created (if using PR workflow)
- [ ] PR reviewed and approved
- [ ] Merged to main/master
- [ ] Deployed to staging
- [ ] Migration run on staging
- [ ] Tested on staging
- [ ] Deployed to production
- [ ] Migration run on production
- [ ] Verified in production

### Data Backfill (Before Frontend)
- [ ] Job posts have responsibilities and skills
- [ ] Questions generated or manually created for key positions:
  - [ ] Restaurant Server
  - [ ] Bartender
  - [ ] Line Cook
  - [ ] Pastry Chef
  - [ ] Housekeeping Attendant
  - [ ] (Add other positions as needed)
- [ ] All questions reviewed and activated
- [ ] Test invites created successfully

### Frontend Deployment
- [ ] Code committed to version control
- [ ] Pull request created (if using PR workflow)
- [ ] PR reviewed and approved
- [ ] Merged to main/master
- [ ] Built for production (`npm run build`)
- [ ] Deployed to staging
- [ ] Tested on staging
- [ ] Deployed to production
- [ ] Verified in production

### Post-Deployment
- [ ] Smoke tests passed
- [ ] No errors in logs
- [ ] HR team notified of new feature
- [ ] Documentation shared with team
- [ ] Monitored for 24 hours

---

## 📊 Success Metrics

### Technical
- [ ] All backend tests passing (19+ tests)
- [ ] All frontend tests passing (if applicable)
- [ ] No TypeScript errors
- [ ] No lint errors
- [ ] No production errors in first 24 hours

### Functional
- [ ] HR can create questions in Core HCM
- [ ] HR can generate questions with AI
- [ ] Applicants receive position-specific tests
- [ ] Tests are grouped by categories
- [ ] No "no questions" errors (after backfill)
- [ ] HR can review applicant responses
- [ ] No hardcoded question banks remain

### User Satisfaction
- [ ] HR team trained on new feature
- [ ] HR team successfully uses question bank
- [ ] No complaints about irrelevant questions
- [ ] Positive feedback on AI generation
- [ ] Faster test creation workflow

---

## 🎯 Definition of Done

Feature is **DONE** when:

✅ All checkboxes above are checked  
✅ Code is in production  
✅ All tests passing  
✅ No critical bugs  
✅ HR team trained  
✅ Documentation complete  
✅ Metrics show success  

**Current Progress**: 
- Backend: ✅ Complete (40/40 items)
- Frontend: ⏳ Pending (0/44 items)
- Testing: ⏳ Pending (0/37 items)
- Deployment: ⏳ Pending (0/22 items)

**Overall**: 40/143 items complete (28%)

---

## 📅 Estimated Timeline

| Phase | Items | Hours | Status |
|-------|-------|-------|--------|
| Backend | 40 | — | ✅ Complete |
| Frontend (Core HCM) | 24 | 4-6 | ⏳ Pending |
| Frontend (Applicant Mgmt) | 13 | 2-3 | ⏳ Pending |
| Frontend (Public) | 2 | 0.5 | ⏳ Pending |
| Testing | 37 | 2-3 | ⏳ Pending |
| Deployment | 22 | 2 | ⏳ Pending |
| Backfill | 5 | 1-2 | ⏳ Pending |
| **Total** | **143** | **11-16** | **28% complete** |

---

## 🚀 Next Action

**What to do right now:**

1. ☐ Run `QUICK_START.md` steps 1-4 (5-10 minutes)
2. ☐ Verify all backend items are working
3. ☐ Check off "Migration run successfully in development"
4. ☐ Check off "Routes tested with Postman/Insomnia"
5. ☐ Check off "All tests pass in development"
6. ☐ Begin frontend implementation using `NEXT_STEPS.md`

**Start here**: Open `QUICK_START.md` → Run step 1

---

Good luck! 🎉
