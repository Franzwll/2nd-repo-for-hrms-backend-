# Troubleshooting - Assessment Bank Feature

## Common Issues & Solutions

### Migration Issues

#### Error: "SQLSTATE[42S01]: Base table or view already exists"
**Cause**: Migration already ran or table exists

**Solution**:
```bash
# Check if migration ran
php artisan migrate:status

# If needed, rollback and re-run
php artisan migrate:rollback --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php
php artisan migrate --path=Modules/CoreHCM/database/migrations/2026_11_25_115400_create_position_assessment_questions_table.php
```

#### Error: "SQLSTATE[HY000] [2002] Connection refused"
**Cause**: Database server not running

**Solution**:
```bash
# Windows (XAMPP/WAMP)
# Start MySQL from control panel

# Check .env file
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=hotel_hr
DB_USERNAME=root
DB_PASSWORD=
```

#### Error: "SQLSTATE[42S02]: Base table 'positions' doesn't exist"
**Cause**: Core tables not migrated

**Solution**:
```bash
# Run all migrations
php artisan migrate
```

#### Error: "SQLSTATE[23000]: Foreign key constraint fails"
**Cause**: Trying to add questions to non-existent position

**Solution**:
```bash
# Verify positions exist
php artisan tinker
>>> \App\Models\Position::count()
```

### Test Failures

#### "Class 'DatabaseSeeder' not found"
**Cause**: Seeder class missing or not autoloaded

**Solution**:
```bash
# Regenerate autoload files
composer dump-autoload

# If seeder doesn't exist, create basic one
php artisan make:seeder DatabaseSeeder
```

#### "Call to undefined method givePermissionTo()"
**Cause**: Spatie permission package not installed or not set up

**Solution**:
```bash
# Check if installed
composer show spatie/laravel-permission

# If missing, install
composer require spatie/laravel-permission

# Publish and migrate
php artisan vendor:publish --provider="Spatie\Permission\PermissionServiceProvider"
php artisan migrate
```

#### Tests pass but database unchanged
**Cause**: Using wrong database or transactions rolling back

**Solution**:
```bash
# Check test database config
# tests are using RefreshDatabase trait which resets after each test
# Check actual database (not test database)
php artisan tinker
>>> DB::connection()->getDatabaseName()
```

### API Issues

#### 422: "This position has no assessment questions yet"
**Cause**: Expected behavior - position has no questions

**Solution**: Create questions first
```bash
# Via API
POST /api/v1/positions/1/assessment-questions
{
  "title": "Test Question",
  "options": ["A", "B", "C", "D"],
  "correct_index": 0
}

# Or via tinker
php artisan tinker
>>> $q = new \App\Models\PositionAssessmentQuestion([
  'position_id' => 1,
  'title' => 'Test',
  'options_json' => ['A','B','C','D'],
  'correct_index' => 0
]);
>>> $q->save();
```

#### 403: "Forbidden"
**Cause**: User lacks required permission

**Solution**: Grant permission
```bash
php artisan tinker
>>> $user = \App\Models\SystemUser::find(1);
>>> $user->givePermissionTo('Core HCM:Edit');
```

#### 404: "Not Found" on assessment-questions endpoint
**Cause**: Route not registered or cached

**Solution**:
```bash
# Clear route cache
php artisan route:clear
php artisan cache:clear

# Check routes registered
php artisan route:list | grep assessment-questions
```

#### 500: "Call to undefined method assessmentQuestions()"
**Cause**: Position model not updated with relationship

**Solution**: Verify `app/Models/Position.php` has:
```php
public function assessmentQuestions(): HasMany
{
    return $this->hasMany(PositionAssessmentQuestion::class, 'position_id', 'position_id');
}
```

### AI Generation Issues

#### 422: "No AI provider is configured"
**Cause**: No API keys in .env

**Solution**: Add at least one provider
```bash
# .env file
GEMINI_API_KEY=AIza...
# Or
CHAT_GROQ_API_KEY=gsk_...
# Or
CHAT_OPENROUTER_API_KEY=sk-or-v1-...
```

#### 422: "Publish a job post for this position first"
**Cause**: Position has no job post

**Solution**: Create job post
```bash
php artisan tinker
>>> $jp = \Modules\RecruitmentManagement\Models\JobPost::create([
  'position_id' => 1,
  'title' => 'Test Job',
  'summary' => 'Summary',
  'description' => 'Description',
  'responsibilities_json' => ['Task 1', 'Task 2'],
  'skills_json' => ['Skill 1', 'Skill 2'],
  'status' => 'Published'
]);
```

#### 422: "The job post has no usable content"
**Cause**: Job post exists but all text fields empty

**Solution**: Add content to job post
```bash
php artisan tinker
>>> $jp = \Modules\RecruitmentManagement\Models\JobPost::where('position_id', 1)->first();
>>> $jp->responsibilities_json = ['Serve guests', 'Maintain cleanliness'];
>>> $jp->skills_json = ['Communication', 'Attention to detail'];
>>> $jp->save();
```

#### 422: Provider error (rate limit, quota, auth)
**Cause**: AI provider issue

**Solution**: Check provider status
```bash
# Check cooldown cache
php artisan tinker
>>> use Illuminate\Support\Facades\Cache;
>>> Cache::get('lms_ai_last_success')
>>> Cache::flush() // Clear cooldowns if needed

# Try different provider by updating keys in .env
```

### Question Selector Issues

#### Invite created but has fewer questions than requested
**Cause**: Not enough active questions in bank

**Solution**: 
- Expected behavior when bank is smaller than count
- Add more questions or reduce count

#### All questions from same category
**Cause**: Only one category has active questions

**Solution**: Add questions to other categories or mark more as active

#### Random starting category not working
**Cause**: Might be working but not noticeable with small dataset

**Solution**: 
- Create multiple questions per category
- Call selector multiple times and verify different starting points

### Frontend Integration Issues

#### CORS errors when calling API
**Cause**: CORS not configured

**Solution**: Add to `.env`
```bash
FRONTEND_URL=http://localhost:3000
```

And verify `config/cors.php` allows frontend origin.

#### "questions_json is required" error
**Cause**: Frontend still sending old request format

**Solution**: Update frontend to remove questions_json and add count instead
```typescript
// Old (remove)
{ test_title, questions_json, passing_score }

// New
{ count: 10, test_title?, passing_score? }
```

#### Category not showing on public page
**Cause**: Frontend not reading category field

**Solution**: Verify question mapping includes category
```typescript
questions.map(q => ({
  title: q.title,
  category: q.category, // Add this
  scenario: q.scenario,
  options: q.options,
  points: q.points
}))
```

### Performance Issues

#### Slow question selection
**Cause**: Missing indexes

**Solution**: Verify indexes exist
```sql
SHOW INDEX FROM position_assessment_questions;
```

Should see indexes on:
- position_id
- (position_id, is_active)
- (position_id, category)

#### Slow AI generation
**Cause**: Provider timeouts or multiple retries

**Solution**: Adjust budget
```bash
# .env
ESS_LMS_QUIZ_BUDGET=60  # Increase from default 45
```

### Data Issues

#### Questions not showing after creation
**Cause**: is_active = false

**Solution**:
```bash
php artisan tinker
>>> $q = \App\Models\PositionAssessmentQuestion::find(1);
>>> $q->is_active = true;
>>> $q->save();
```

#### Deleted position left orphan questions
**Cause**: Cascade not working (shouldn't happen with proper FK)

**Solution**: Verify foreign key exists
```sql
SELECT 
  CONSTRAINT_NAME,
  DELETE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE 
  TABLE_NAME = 'position_assessment_questions'
  AND CONSTRAINT_SCHEMA = 'hotel_hr';
```

Should show CASCADE on delete.

#### correctIndex showing in public API
**Cause**: Frontend reading wrong endpoint or backend stripping not working

**Solution**: Verify using public endpoint (without auth)
```bash
# Should NOT include correctIndex
GET /api/v1/assessment-invites/{token}

# SHOULD include correctIndex (staff only)
GET /api/v1/assessment-invites?applicant_id=1
Authorization: Bearer {token}
```

## Debug Commands

### Check tables exist
```bash
php artisan tinker
>>> Schema::hasTable('position_assessment_questions')
>>> Schema::hasTable('positions')
>>> Schema::hasTable('applicant_evaluations')
```

### Check question count
```bash
php artisan tinker
>>> \App\Models\PositionAssessmentQuestion::count()
>>> \App\Models\PositionAssessmentQuestion::where('is_active', true)->count()
```

### Check relationships work
```bash
php artisan tinker
>>> $p = \App\Models\Position::first();
>>> $p->assessmentQuestions()->count()
>>> $q = \App\Models\PositionAssessmentQuestion::first();
>>> $q->position->title
```

### Test question selector
```bash
php artisan tinker
>>> $selector = new \App\Services\AssessmentQuestionSelector();
>>> $position = \App\Models\Position::first();
>>> $result = $selector->selectForTest($position, 10);
>>> count($result['questions'])
>>> print_r(array_column($result['questions'], 'category'))
```

### Test AI generator (requires API key)
```bash
php artisan tinker
>>> $generator = new \App\Services\AssessmentQuestionGenerator();
>>> $position = \App\Models\Position::first();
>>> $result = $generator->forPosition($position, 5);
>>> print_r($result);
```

### Check permissions
```bash
php artisan tinker
>>> $user = \App\Models\SystemUser::find(1);
>>> $user->getAllPermissions()->pluck('name')
>>> $user->hasPermissionTo('Core HCM:Edit')
```

### Clear all caches
```bash
php artisan cache:clear
php artisan config:clear
php artisan route:clear
php artisan view:clear
composer dump-autoload
```

## Still Having Issues?

### Check these files exist and are correct:
- ✅ `app/Models/PositionAssessmentQuestion.php`
- ✅ `app/Models/Position.php` (has assessmentQuestions relationship)
- ✅ `app/Services/AssessmentQuestionGenerator.php`
- ✅ `app/Services/AssessmentQuestionSelector.php`
- ✅ `app/Services/LmsQuizGenerator.php` (has providerChain method)
- ✅ `app/Policies/PositionAssessmentQuestionPolicy.php`
- ✅ `Modules/CoreHCM/app/Http/Controllers/PositionAssessmentQuestionController.php`
- ✅ `Modules/CoreHCM/routes/api.php` (has assessment-questions routes)
- ✅ `Modules/ApplicantManagement/app/Http/Controllers/AssessmentInviteController.php` (updated store method)

### Check logs:
```bash
tail -f storage/logs/laravel.log
```

### Run full test suite:
```bash
php artisan test
```

### Verify syntax:
```bash
php -l app/Models/PositionAssessmentQuestion.php
php -l app/Services/AssessmentQuestionGenerator.php
php -l app/Services/AssessmentQuestionSelector.php
```

### Get implementation details:
- Read `ASSESSMENT_BANK_IMPLEMENTATION.md`
- Read `docs/assessment-bank-feature.md`
- Read original spec: `docs/superpowers/specs/2026-11-25-position-assessment-bank-design.md`

If issue persists, provide:
1. Full error message
2. Steps to reproduce
3. Output of debug commands above
4. Laravel log excerpt
