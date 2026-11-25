# Start Manual Testing - Assessment Bank Phase 1

**Goal**: Manually test all Phase 1 features before committing to Lovable.

---

## Step 1: Start Development Servers

### Backend (Laravel)
```bash
# Terminal 1 - In backend-laravel directory
cd "c:\Users\Windows 10 Lite\Downloads\MUNJOR\4TH YR\DEV\LATEST CLONE\v20\2nd-repo-for-hrms-backend-\backend-laravel"
php artisan serve
```
Expected output: `Starting Laravel development server: http://127.0.0.1:8000`

### Frontend (Vite)
```bash
# Terminal 2 - In frontend directory
cd "c:\Users\Windows 10 Lite\Downloads\MUNJOR\4TH YR\DEV\LATEST CLONE\v20\2nd-repo-for-hrms-backend-\frontend"
npm run dev
```
Expected output: `Local: http://localhost:5173/`

---

## Step 2: Prepare Test Data

### Option A: Use Existing Position
1. Open browser: http://localhost:5173
2. Login as HR admin
3. Navigate to Admin → Core HCM → Dept & Positions
4. Find a position that has "Assessment Test" enabled
5. If none exist, enable it on any position

### Option B: Create New Test Position
1. In Core HCM → Dept & Positions
2. Click "Add New Position"
3. Enter details:
   - Title: "Front Desk Agent (Test)"
   - Department: Select any
   - Level: Rank & File
   - Target Headcount: 5
   - Salary Grade: Any
4. Enable "Assessment Test" toggle ✅
5. Save position

---

## Step 3: Run Manual Tests

Open the test checklist:
```
docs/superpowers/MANUAL_TEST_CHECKLIST.md
```

### Quick Start Tests (15 minutes)
Run these first to verify basic functionality:

1. ✅ **Test 1**: Access Question Bank
2. ✅ **Test 2**: Add Question Manually  
3. ✅ **Test 3**: Edit Question
4. ✅ **Test 4**: Question Type Switching
5. ✅ **Test 5**: Delete Question

If these pass, the core CRUD is working.

### Full Test Suite (45-60 minutes)
If quick tests pass, run all 13 test scenarios in the checklist:

- Test 6: Filter and Search
- Test 7: Pagination
- Test 8: AI Question Generator ⚠️ (requires OpenAI API key)
- Test 9: Statistics Dashboard
- Test 10: Error Handling
- Test 11: UI/UX Quality
- Test 12: Integration with Position Management
- Test 13: Multiple Positions

---

## Step 4: Document Results

### During Testing
- [ ] Keep browser DevTools console open (F12)
- [ ] Watch for console errors (red messages)
- [ ] Check Network tab for failed API calls
- [ ] Note any visual glitches or UX issues

### After Testing
1. Open: `docs/superpowers/MANUAL_TEST_CHECKLIST.md`
2. Check off each completed test
3. Add notes in "Notes/Issues" section for any bugs found
4. Sign off at bottom if all tests pass

---

## Step 5: Review Results

### If All Tests Pass ✅
You're ready to proceed:
- **Option A**: Commit Phase 1 to Lovable (backend + frontend)
- **Option B**: Continue to Phase 2 implementation
- **Option C**: Both (commit, then continue)

### If Tests Fail ❌
1. Document the failing test(s)
2. Note the error message / behavior
3. Report issues and we'll fix them before committing

---

## Common Issues & Quick Fixes

### Issue: "Questions" button doesn't appear
**Cause**: Position doesn't have `requires_assessment = true`  
**Fix**: Edit position, enable "Assessment Test" toggle, save

### Issue: 404 error when opening question bank
**Cause**: Backend not running or database migration not run  
**Fix**: 
```bash
# Check backend is running
# If not, run: php artisan serve

# Check migration ran
php artisan migrate:status | Select-String "position_assessment_questions"
```

### Issue: AI Generator fails
**Cause**: OpenAI API key not configured  
**Fix**: Check `.env` has `OPENAI_API_KEY=sk-...`  
**Note**: Can skip AI tests if no key, manual CRUD is more critical

### Issue: Empty dropdown in AI Generator
**Cause**: No job posts exist for this position  
**Fix**: Use "Custom Job Description" source instead

### Issue: Blank dialog / white screen
**Cause**: JavaScript error (check console)  
**Fix**: Check browser console (F12) for red error messages

---

## Browser DevTools Quick Reference

### Console (F12 → Console tab)
Watch for:
- ❌ Red errors - Critical issues
- ⚠️ Yellow warnings - Non-critical but note them
- ℹ️ Blue info - Normal logs

### Network (F12 → Network tab)
Watch for:
- Red/failed requests - API errors
- 404 - Endpoint not found
- 500 - Backend error
- 422 - Validation error

### React DevTools (if installed)
- Inspect component props
- Check component state
- Verify data flow

---

## Expected API Calls

When testing, you should see these API calls in Network tab:

### List Questions
```
GET /api/v1/positions/{id}/assessment-questions
Status: 200 OK
Response: { data: [...], meta: {...} }
```

### Create Question
```
POST /api/v1/positions/{id}/assessment-questions
Status: 201 Created
Response: { message: "...", data: {...} }
```

### Update Question
```
PUT /api/v1/assessment-questions/{id}
Status: 200 OK
Response: { message: "...", data: {...} }
```

### Delete Question
```
DELETE /api/v1/assessment-questions/{id}
Status: 200 OK
Response: { message: "..." }
```

### Generate Questions (AI)
```
POST /api/v1/positions/{id}/assessment-questions/generate
Status: 200 OK
Response: { success: true, questions_generated: 5, questions: [...] }
```

---

## Testing Timeline

| Activity | Estimated Time |
|----------|----------------|
| Start servers | 2 minutes |
| Prepare test data | 3 minutes |
| Quick tests (1-5) | 15 minutes |
| Full test suite | 45-60 minutes |
| Document results | 5 minutes |
| **Total** | **~70 minutes** |

---

## Checklist Before Starting

- [ ] Backend server running (port 8000)
- [ ] Frontend server running (port 5173)
- [ ] Database has test position with assessment enabled
- [ ] Browser DevTools open (F12)
- [ ] Manual test checklist document open
- [ ] Ready to take notes on any issues

---

## Ready to Test?

1. **Start servers** (see Step 1)
2. **Open browser**: http://localhost:5173
3. **Login as HR admin**
4. **Navigate to**: Admin → Core HCM → Dept & Positions
5. **Click "Questions"** on a position with assessment enabled
6. **Begin Test 1** from the manual checklist

---

## After Testing

Report back with:
- ✅ All tests passed → Ready to commit or continue to Phase 2
- ❌ Some tests failed → List failing tests for fixes
- ⚠️ Partial pass → Note which features work vs which need tweaking

**Good luck testing!** 🧪
