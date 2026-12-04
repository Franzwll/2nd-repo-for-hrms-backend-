# Quick Start - Assessment Bank Feature

## Run These Commands Now

### 1. Start Database (if not running)
```bash
# Windows (XAMPP/WAMP)
# Start Apache and MySQL from control panel

# Or if using standalone MySQL
net start mysql
```

### 2. Run Migration
```bash
cd backend-laravel
php artisan migrate --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php
```

Expected output: ✅ "Migrated: 2026_11_25_115400_create_position_assessment_questions_table"

### 3. Run Tests
```bash
php artisan test --filter=PositionAssessmentQuestionTest
php artisan test --filter=AssessmentInviteWithBankTest
```

Expected: ✅ All tests pass (green)

### 4. Verify Database
```bash
php artisan tinker
```

Then in tinker:
```php
// Check table exists
DB::select('DESCRIBE position_assessment_questions');

// Try creating a test question
$position = \App\Models\Position::first();
if ($position) {
    $q = \App\Models\PositionAssessmentQuestion::create([
        'position_id' => $position->position_id,
        'title' => 'Test Question',
        'category' => 'Test Category',
        'scenario' => 'Test scenario',
        'options_json' => ['A', 'B', 'C', 'D'],
        'correct_index' => 0,
        'points' => 20,
        'is_active' => true
    ]);
    echo "Created question {$q->question_id}\n";
}

// Exit tinker
exit
```

Expected: ✅ Question created successfully

---

## ✅ Backend is Ready!

If all 4 steps above pass, the backend implementation is complete and working.

## What's Next?

**For immediate testing:**
- Use Postman/Insomnia to test the API endpoints
- See `NEXT_STEPS.md` section "Manual API Testing"

**For full feature:**
- Implement frontend (see `NEXT_STEPS.md`)
- Estimated time: 11-16 hours for complete frontend implementation

**Key Files:**
- 📋 Full guide: `NEXT_STEPS.md`
- 📚 Implementation details: `ASSESSMENT_BANK_IMPLEMENTATION.md`
- 📖 Feature documentation: `docs/assessment-bank-feature.md`
- 🤖 AI generation: `docs/assessment-ai-generation.md`

---

## Quick Test of Full Flow (Optional)

If you want to test the complete backend flow right now:

```bash
php artisan tinker
```

```php
// 1. Get a position
$position = \App\Models\Position::first();

// 2. Create some questions
$questions = [];
foreach (['Guest Service', 'Safety', 'Role Knowledge'] as $cat) {
    $q = \App\Models\PositionAssessmentQuestion::create([
        'position_id' => $position->position_id,
        'title' => "{$cat} Question 1",
        'category' => $cat,
        'scenario' => "A {$cat} scenario",
        'options_json' => ['Option A', 'Option B', 'Option C', 'Option D'],
        'correct_index' => 0,
        'points' => 20,
        'is_active' => true
    ]);
    $questions[] = $q;
}
echo "Created " . count($questions) . " questions\n";

// 3. Test question selector
$selector = new \App\Services\AssessmentQuestionSelector();
$result = $selector->selectForTest($position, 5);
echo "Selected " . count($result['questions']) . " questions\n";
print_r(array_column($result['questions'], 'title'));

// 4. Try AI generation (requires API key)
// Uncomment if you have GEMINI_API_KEY or similar configured
// $generator = new \App\Services\AssessmentQuestionGenerator();
// $result = $generator->forPosition($position, 5);
// print_r($result);

exit
```

If this works, you're ready to build the frontend! 🚀
