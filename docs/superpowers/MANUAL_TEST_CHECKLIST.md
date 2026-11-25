# Manual Test Checklist - Assessment Bank Phase 1

**Before deploying to production, manually verify these flows work correctly.**

---

## Prerequisites

- [ ] Backend server running (`php artisan serve`)
- [ ] Frontend dev server running (`npm run dev`) or built assets deployed
- [ ] Database has at least one position with `requires_assessment = true`
- [ ] Logged in as HR user with Core HCM access

---

## Test 1: Access Question Bank

1. [ ] Navigate to Admin Portal
2. [ ] Click "Core HCM" in sidebar
3. [ ] Click "Dept & Positions" tab
4. [ ] Find a position with Assessment Test enabled
5. [ ] Verify "Questions" button appears next to "Edit" button
6. [ ] Click "Questions" button
7. [ ] Verify Assessment Bank dialog opens
8. [ ] Verify dialog shows position title in header
9. [ ] Verify empty state message if no questions exist

**Expected**: Dialog opens smoothly, shows position name, displays empty state if applicable.

---

## Test 2: Add Question Manually

1. [ ] In Assessment Bank dialog, click "Add Question" button
2. [ ] Verify "Add New Question" dialog opens
3. [ ] Fill in question text: "What is 2+2?"
4. [ ] Select question type: "Multiple Choice"
5. [ ] Verify 4 option fields appear
6. [ ] Enter options: "2", "3", "4", "5"
7. [ ] Select correct answer: "4"
8. [ ] Select category: "Technical"
9. [ ] Select difficulty: "Easy"
10. [ ] Verify "Active" toggle is ON by default
11. [ ] Click "Save Question"
12. [ ] Verify success toast appears
13. [ ] Verify dialog closes
14. [ ] Verify new question appears in question list
15. [ ] Verify statistics update (total count, category count)

**Expected**: Question created successfully, appears in list, statistics update.

---

## Test 3: Edit Question

1. [ ] Find the question created in Test 2
2. [ ] Click the Edit button (pencil icon)
3. [ ] Verify "Edit Question" dialog opens
4. [ ] Verify form is pre-filled with existing data
5. [ ] Change question text to "What is 2+3?"
6. [ ] Update options: "3", "4", "5", "6"
7. [ ] Change correct answer to "5"
8. [ ] Click "Update Question"
9. [ ] Verify success toast appears
10. [ ] Verify dialog closes
11. [ ] Verify updated question appears in list

**Expected**: Question updated successfully, changes reflected immediately.

---

## Test 4: Question Type Switching

1. [ ] Click "Add Question" again
2. [ ] Enter question text: "Is the sky blue?"
3. [ ] Select question type: "True/False"
4. [ ] Verify options automatically change to "True" and "False"
5. [ ] Verify options are disabled (cannot edit)
6. [ ] Select correct answer: "True"
7. [ ] Select category: "General"
8. [ ] Select difficulty: "Easy"
9. [ ] Click "Save Question"
10. [ ] Verify question created

Now test Identification:
11. [ ] Click "Add Question" again
12. [ ] Enter question text: "What is the capital of France?"
13. [ ] Select question type: "Identification"
14. [ ] Verify options section disappears
15. [ ] Verify correct answer is a text input
16. [ ] Enter correct answer: "Paris"
17. [ ] Select category: "General"
18. [ ] Select difficulty: "Easy"
19. [ ] Click "Save Question"
20. [ ] Verify question created

**Expected**: Different question types work correctly with appropriate UI changes.

---

## Test 5: Delete Question

1. [ ] Find any question in the list
2. [ ] Click the Delete button (trash icon)
3. [ ] Verify confirmation dialog appears
4. [ ] Verify dialog shows warning message
5. [ ] Click "Cancel"
6. [ ] Verify dialog closes, question still exists
7. [ ] Click Delete button again
8. [ ] Click "Delete" in confirmation dialog
9. [ ] Verify success toast appears
10. [ ] Verify question removed from list
11. [ ] Verify statistics update

**Expected**: Delete confirmation works, question removed on confirm, statistics update.

---

## Test 6: Filter and Search

### Category Filter
1. [ ] Add at least 2 questions with different categories (Technical, Behavioral)
2. [ ] In filter dropdown, select "Technical"
3. [ ] Verify only Technical questions show
4. [ ] Select "Behavioral"
5. [ ] Verify only Behavioral questions show
6. [ ] Select "All Categories"
7. [ ] Verify all questions show

### Difficulty Filter
8. [ ] In difficulty dropdown, select "Easy"
9. [ ] Verify only Easy questions show
10. [ ] Select "Medium"
11. [ ] Verify only Medium questions show (or empty if none)
12. [ ] Select "All Difficulties"
13. [ ] Verify all questions show

### Active/Inactive Filter
14. [ ] Edit a question and set Active toggle to OFF
15. [ ] In status dropdown, select "Active"
16. [ ] Verify inactive question is hidden
17. [ ] Select "Inactive"
18. [ ] Verify only inactive question shows
19. [ ] Select "All Status"
20. [ ] Verify all questions show

### Search
21. [ ] In search box, type part of a question text
22. [ ] Verify only matching questions show
23. [ ] Clear search box
24. [ ] Verify all questions show again

**Expected**: All filters work independently and in combination. Search filters results.

---

## Test 7: Pagination

1. [ ] Add 15+ questions (can use AI generator for this, see Test 8)
2. [ ] Verify pagination controls appear at bottom
3. [ ] Verify default page size is 10
4. [ ] Verify "Showing 1-10 of X" message
5. [ ] Click "Next" button
6. [ ] Verify page 2 loads
7. [ ] Verify "Showing 11-X of X" message
8. [ ] Click "Previous" button
9. [ ] Verify page 1 loads again
10. [ ] Change page size to 25
11. [ ] Verify all questions fit on one page
12. [ ] Verify pagination controls disappear

**Expected**: Pagination works smoothly, page size changes apply immediately.

---

## Test 8: AI Question Generator

### With Custom Description
1. [ ] Click "AI Generator" button (Sparkles icon in stats card)
2. [ ] Verify "AI Question Generator" dialog opens
3. [ ] Select Source: "Custom Job Description"
4. [ ] In textarea, enter: "Front Desk Agent responsible for guest check-in, check-out, and customer service"
5. [ ] Set number of questions: 5
6. [ ] Check categories: Technical, Behavioral
7. [ ] Check difficulties: Easy, Medium
8. [ ] Verify preview shows "5 questions • Technical, Behavioral • Easy, Medium"
9. [ ] Click "Generate Questions"
10. [ ] Verify "Generating..." button appears
11. [ ] Wait for generation (may take 10-30 seconds)
12. [ ] Verify success toast appears (e.g., "Generated 5 questions successfully")
13. [ ] Verify dialog closes
14. [ ] Verify 5 new questions appear in list
15. [ ] Verify questions match selected categories and difficulties

### With Job Post (if job posts exist)
16. [ ] Open AI Generator again
17. [ ] Select Source: "From Job Post"
18. [ ] Verify job post dropdown appears
19. [ ] If job posts exist: Select a job post
20. [ ] If job posts exist: Verify description is not shown (uses post internally)
21. [ ] If NO job posts exist: Verify error alert appears
22. [ ] Generate questions and verify they relate to job post

### Edge Cases
23. [ ] Try generating with 0 categories selected
24. [ ] Verify "Generate Questions" button is disabled
25. [ ] Try generating with 0 difficulties selected
26. [ ] Verify "Generate Questions" button is disabled
27. [ ] Enter 51 in question count
28. [ ] Verify validation (max 50)

**Expected**: AI generator works with both sources, validates inputs, generates relevant questions.

---

## Test 9: Statistics Dashboard

1. [ ] Add questions with various categories and difficulties
2. [ ] Verify "Total Questions" card shows correct count
3. [ ] Verify "Active" count is correct
4. [ ] Verify "By Category" card shows correct breakdown:
   - [ ] Technical count
   - [ ] Behavioral count
   - [ ] Situational count
5. [ ] Verify "By Difficulty" card shows correct breakdown:
   - [ ] Easy count
   - [ ] Medium count
   - [ ] Hard count
6. [ ] Add a new question
7. [ ] Verify all statistics update immediately

**Expected**: Statistics are accurate and update in real-time.

---

## Test 10: Error Handling

### Network Error
1. [ ] Stop backend server
2. [ ] Try to load question bank
3. [ ] Verify error toast appears with meaningful message
4. [ ] Restart backend server
5. [ ] Refresh page
6. [ ] Verify questions load

### Validation Errors
7. [ ] Try to save question with empty question text
8. [ ] Verify error toast or inline validation
9. [ ] Try to save multiple choice with empty options
10. [ ] Verify validation prevents save
11. [ ] Try to save without selecting correct answer
12. [ ] Verify validation prevents save

### API Errors
13. [ ] (If possible) Trigger 422 validation error from backend
14. [ ] Verify error message displays
15. [ ] Verify form does not close

**Expected**: Errors are caught gracefully, user gets meaningful feedback.

---

## Test 11: UI/UX Quality

1. [ ] Verify all buttons have clear labels
2. [ ] Verify icons are meaningful and consistent
3. [ ] Verify badges use appropriate colors:
   - [ ] Easy: secondary (gray)
   - [ ] Medium: default (blue)
   - [ ] Hard: destructive (red)
4. [ ] Verify active/inactive badges are clear
5. [ ] Verify question text truncates with ellipsis if too long
6. [ ] Verify dialog scrolls if content is tall
7. [ ] Verify responsive design on smaller screens (if applicable)
8. [ ] Verify loading states show during API calls
9. [ ] Verify empty states have helpful messages

**Expected**: UI is polished, professional, consistent with rest of HRMS.

---

## Test 12: Integration with Position Management

1. [ ] Navigate to Positions table
2. [ ] Find a position with `requires_assessment = false`
3. [ ] Verify "Questions" button does NOT appear
4. [ ] Edit that position
5. [ ] Enable "Assessment Test" toggle
6. [ ] Save position
7. [ ] Verify "Questions" button now appears
8. [ ] Open question bank
9. [ ] Add some questions
10. [ ] Close dialog
11. [ ] Edit position again
12. [ ] Disable "Assessment Test" toggle
13. [ ] Save position
14. [ ] Verify "Questions" button disappears
15. [ ] Re-enable and verify questions are still there (not deleted)

**Expected**: "Questions" button visibility tied to position's assessment flag. Questions persist.

---

## Test 13: Multiple Positions

1. [ ] Open question bank for Position A
2. [ ] Add 3 questions
3. [ ] Close dialog
4. [ ] Open question bank for Position B
5. [ ] Verify Position B has separate question bank (empty or different questions)
6. [ ] Add 2 questions to Position B
7. [ ] Close dialog
8. [ ] Re-open question bank for Position A
9. [ ] Verify Position A still has 3 questions (unchanged)

**Expected**: Each position has its own isolated question bank.

---

## ✅ Sign-Off

After completing all tests above:

- [ ] All tests passed
- [ ] No console errors observed
- [ ] No visual glitches
- [ ] Performance is acceptable (no lag)
- [ ] Ready for Phase 2 development

**Tester Name**: _______________  
**Date Tested**: _______________  
**Browser/Version**: _______________  
**Notes/Issues**: 

---

## Known Issues / Limitations

- Job posts array is currently empty in CoreHCM integration (future enhancement)
- AI generation requires backend OpenAI API key configured
- Questions cannot be reordered (order is determined at selection time)
- Bulk edit/delete not implemented (can be added later)

---

**After Testing**: Document any bugs found and proceed to Phase 2 or fix critical issues first.
