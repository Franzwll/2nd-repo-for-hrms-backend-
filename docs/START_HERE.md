# ⚡ START HERE - Backend Verification

## 🔴 Database Not Running

The MySQL/MariaDB database server is currently not running. You need to start it first.

---

## Step 1: Start Your Database Server

### Option A: Using XAMPP
1. Open XAMPP Control Panel
2. Click "Start" next to MySQL
3. Wait for it to turn green
4. Continue to Step 2

### Option B: Using WAMP
1. Open WAMP Control Panel
2. Left-click the WAMP icon in system tray
3. Select MySQL → Service → Start/Resume Service
4. Wait for icon to turn green
5. Continue to Step 2

### Option C: Using Standalone MySQL
```bash
# Windows Command Prompt (as Administrator)
net start mysql

# Or if using MySQL80
net start MySQL80
```

### Option D: Using Laravel Sail/Docker
```bash
cd backend-laravel
./vendor/bin/sail up -d
```

---

## Step 2: Verify Database Connection

```bash
cd backend-laravel
php artisan db:show
```

**Expected output:**
```
MySQL 8.x.x ✓
Database: hotel_hr
Host: 127.0.0.1
Port: 3306
```

**If it fails:**
1. Check `.env` file has correct database credentials:
   ```
   DB_CONNECTION=mysql
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_DATABASE=hotel_hr
   DB_USERNAME=root
   DB_PASSWORD=
   ```
2. Verify database exists: Open phpMyAdmin and check if `hotel_hr` database exists
3. If database doesn't exist, create it:
   ```bash
   php artisan migrate
   ```

---

## Step 3: Run the Migration

```bash
php artisan migrate --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php
```

**Expected output:**
```
Migrating: 2026_11_25_115400_create_position_assessment_questions_table
Migrated:  2026_11_25_115400_create_position_assessment_questions_table (XXms)
```

**If you see "Nothing to migrate":**
- The migration already ran (that's fine!)
- Verify table exists: `php artisan db:table position_assessment_questions`

**If migration fails:**
- See `TROUBLESHOOTING.md` for solutions

---

## Step 4: Run Backend Tests

```bash
# Test question bank CRUD
php artisan test --filter=PositionAssessmentQuestionTest

# Test invite integration
php artisan test --filter=AssessmentInviteWithBankTest
```

**Expected output:**
```
PASS  Tests\Feature\PositionAssessmentQuestionTest
✓ can list assessment questions for position
✓ can create assessment question
✓ question validation requires exactly four options
✓ question validation requires distinct options
✓ can update assessment question
✓ can delete assessment question
✓ can bulk create questions
✓ read only user cannot create questions
✓ category defaults to role knowledge
✓ deleted position cascades questions

PASS  Tests\Feature\AssessmentInviteWithBankTest
✓ invite draws questions from position bank
✓ invite rejects empty bank
✓ invite draws only active questions
✓ invite includes category in questions
✓ staff list includes questions and answers for completed invite
✓ public show strips correct index but includes category
✓ default test title uses position title

Tests:  18 passed (19 assertions)
Duration: 2.5s
```

**If tests fail:**
- See `TROUBLESHOOTING.md`
- Check that database seeder ran (permissions exist)
- Run: `php artisan config:clear && composer dump-autoload`

---

## Step 5: Verify Database Manually

```bash
php artisan tinker
```

**Run these commands in tinker:**

```php
// 1. Check table exists
DB::select('DESCRIBE position_assessment_questions');
// Should show table structure

// 2. Check positions exist
$positions = \App\Models\Position::count();
echo "Positions: {$positions}\n";
// If 0, you need to create a position first

// 3. Create a test question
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
    echo "✅ Created question {$q->question_id}\n";
} else {
    echo "❌ No positions found. Create a position first.\n";
}

// 4. Test relationship
if ($position) {
    $count = $position->assessmentQuestions()->count();
    echo "Position has {$count} questions\n";
}

// 5. Test question selector
$selector = new \App\Services\AssessmentQuestionSelector();
$result = $selector->selectForTest($position, 5);
echo "✅ Selector returned " . count($result['questions']) . " questions\n";

// Exit
exit
```

**Expected output:**
```
✅ Created question 1
Position has 1 questions
✅ Selector returned 1 questions
```

---

## Step 6: Test API Endpoints (Optional)

### Using Postman, Insomnia, or curl:

**Get auth token first:**
```bash
# Login to get token
POST http://localhost:8000/api/v1/auth/login
{
  "username": "your_username",
  "password": "your_password"
}

# Save the token from response
```

**Test endpoints:**

#### 1. List questions for a position
```bash
GET http://localhost:8000/api/v1/positions/1/assessment-questions
Authorization: Bearer {your_token}
```

#### 2. Create a question
```bash
POST http://localhost:8000/api/v1/positions/1/assessment-questions
Authorization: Bearer {your_token}
Content-Type: application/json

{
  "title": "Guest Service Test",
  "category": "Guest Service",
  "scenario": "A guest asks for help. What do you do?",
  "options": [
    "Help immediately",
    "Ignore them",
    "Call manager",
    "Tell them to wait"
  ],
  "correct_index": 0,
  "points": 20,
  "is_active": true
}
```

#### 3. Generate questions with AI (requires API key)
```bash
POST http://localhost:8000/api/v1/positions/1/assessment-questions/generate
Authorization: Bearer {your_token}
Content-Type: application/json

{
  "count": 5
}
```

#### 4. Create an assessment invite
```bash
POST http://localhost:8000/api/v1/applicants/1/assessment-invites
Authorization: Bearer {your_token}
Content-Type: application/json

{
  "count": 10
}
```

**Expected:**
- 201 Created (if questions exist)
- 422 Unprocessable (if no questions, with helpful message)

---

## ✅ Success Criteria

Backend is **READY** when:

- [x] PHP syntax checks passed (already done)
- [ ] Database server running
- [ ] Database connection works
- [ ] Migration ran successfully
- [ ] Table `position_assessment_questions` exists
- [ ] All 18+ tests pass
- [ ] Can create questions in tinker
- [ ] Question selector works
- [ ] API endpoints respond correctly

---

## 🎯 Once Backend is Verified

**You are ready for frontend implementation!**

1. Mark items in `IMPLEMENTATION_CHECKLIST.md`:
   - ✅ Migration run successfully in development
   - ✅ All tests pass in development
   - ✅ Routes tested with Postman/Insomnia

2. Read `NEXT_STEPS.md` for frontend implementation guide

3. Start with Phase 1: Core HCM Question Bank UI (4-6 hours)

---

## 🆘 If Something Goes Wrong

**Database won't start:**
- Check if port 3306 is already in use
- Try stopping and starting MySQL service
- Check MySQL error logs

**Migration fails:**
- Read error message carefully
- Check `TROUBLESHOOTING.md`
- Verify `.env` database credentials
- Ensure `positions` table exists

**Tests fail:**
- Run: `php artisan config:clear`
- Run: `composer dump-autoload`
- Check that database seeder created permissions
- Verify test database is configured in `phpunit.xml`

**Tinker fails:**
- Check error message
- Ensure table exists: `php artisan migrate:status`
- Verify Position model exists and has data

**API returns 403:**
- User needs `Core HCM:Edit` permission
- Grant permission in tinker:
  ```php
  $user = \App\Models\SystemUser::find(1);
  $user->givePermissionTo('Core HCM:Edit');
  ```

**API returns 404:**
- Route not found - clear route cache:
  ```bash
  php artisan route:clear
  php artisan cache:clear
  ```

---

## 📚 Documentation Reference

- **QUICK_START.md** - You are here (simplified version)
- **TROUBLESHOOTING.md** - Detailed solutions for common issues
- **NEXT_STEPS.md** - Frontend implementation guide
- **README_ASSESSMENT_BANK.md** - Feature overview
- **IMPLEMENTATION_CHECKLIST.md** - Track your progress

---

## 🚀 Current Status

✅ **Backend Code**: 100% complete, all syntax validated  
⏳ **Database Verification**: Waiting for database server  
⏳ **Frontend**: Not started (pending backend verification)  

**Your immediate action**: Start your database server, then follow steps 2-6 above.

Good luck! 🎉
