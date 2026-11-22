# Final Interview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a per-position Final Interview round that reuses interview scheduling, appears in the applicant profile and pipeline tracker, and replaces the Initial interview score in the Final Evaluation when required.

**Architecture:** One `interviews` table gains a `round` discriminator; the interview assessment snapshot in `applicant_evaluations` gains the same discriminator. A `FinalInterviewRequirement` service mirrors the existing Assessment/Practical requirement services. The Final Evaluation controller picks the round score and gates on a passed Final round. Frontend reuses the existing interview panel and scheduling dialog with `round = "Final"`.

**Tech Stack:** Laravel 12, MySQL, PHPUnit feature tests, React 19, TypeScript, TanStack Router, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-11-22-final-interview-design.md`

## Global Constraints

- Weights stay `screening 20 / interview 30 / assessment 25 / practical 25` (`Modules/ApplicantManagement/config/config.php`).
- Round values are exactly `Initial` and `Final`. Existing rows default to `Initial`.
- Stage order is duplicated in three files and must change together:
  `Applicant.php:338-350`, `ApplicantManagementController.php:1019-1029`,
  `ApplicantManagement.tsx:357-367`.
- Stage order after this change: Screened 0, Accepted 1, Interview Scheduled 2, Assessed 3, Assessment Test 4, Practical Test 5, Final Interview 6, Final Evaluation 7, Offer 8, Hired 9.
- Initial interview stays mandatory for every applicant.
- No force push, no rebase, no amend of published commits (`frontend/AGENTS.md`).
- Backend tests: `php artisan test --filter=<TestClass>` against `hrms_test`.
- Frontend has no test runner. Verify with `npx tsc --noEmit` and `npm run lint`.

## Review Focus

- Existing `interviews` and `applicant_evaluations` rows after migration: a null `round` must never appear, or the gate silently skips the Initial round. Pinned by Task 1.
- Applicant who already has a completed Initial booking: the duplicate guard must be per round, or no high-level applicant can ever be booked for the Final round. Pinned by Task 3.
- Position flag turned off while an applicant sits at `Final Interview`: the applicant must still reach the Final Evaluation. Pinned by Task 5 and Task 8.
- Return-to-pipeline index shift: old index 6 meant Final Evaluation; new index 6 means Final Interview. Wrong thresholds delete the wrong records. Pinned by Task 6.
- Final-round assessment recorded with no Initial assessment: the Initial gate must not weaken. Pinned by Task 4.

---

### Task 1: Schema — rounds, position flags, stage CHECK

**Files:**
- Create: `backend-laravel/database/migrations/2026_11_22_000001_add_final_interview_support.php`
- Test: `backend-laravel/tests/Feature/FinalInterviewSchemaTest.php`

**Interfaces:**
- Produces: columns `interviews.round`, `applicant_evaluations.round`, `positions.requires_final_interview`, `job_posts.requires_final_interview`; stage CHECK accepts `Final Interview`.

- [ ] **Step 1: Write the failing test**

```php
namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewSchemaTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_round_columns_default_to_initial(): void
    {
        $this->assertTrue(Schema::hasColumn('interviews', 'round'));
        $this->assertTrue(Schema::hasColumn('applicant_evaluations', 'round'));
        $this->assertSame('Initial', DB::selectOne("SHOW COLUMNS FROM interviews LIKE 'round'")->Default);
        $this->assertSame(0, DB::table('applicant_evaluations')
            ->where('eval_type', 'interview_assessment')->whereNull('round')->count());
    }

    public function test_position_and_job_post_flags_exist(): void
    {
        $this->assertTrue(Schema::hasColumn('positions', 'requires_final_interview'));
        $this->assertTrue(Schema::hasColumn('job_posts', 'requires_final_interview'));
    }

    public function test_stage_check_accepts_final_interview(): void
    {
        $create = DB::selectOne('SHOW CREATE TABLE applicants')->{'Create Table'};
        $this->assertStringContainsString("'Final Interview'", $create);
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewSchemaTest`
Expected: FAIL — columns missing.

- [ ] **Step 3: Write the migration**

Copy the drop/recreate pattern from
`Modules/ApplicantManagement/database/migrations/2026_09_05_000008_extend_applicants_stage_check.php`,
including the MariaDB/MySQL `DROP CHECK` vs `DROP CONSTRAINT` branch. In `up()`:

- `interviews.round` string(10), default `'Initial'`, after `mode`; index `(applicant_id, round)`; CHECK `round IN ('Initial','Final')`.
- `applicant_evaluations.round` string(10), nullable, after `eval_type`; backfill `UPDATE applicant_evaluations SET round = 'Initial' WHERE eval_type = 'interview_assessment' AND round IS NULL`; CHECK `round IS NULL OR round IN ('Initial','Final')`.
- `positions.requires_final_interview` boolean, default false, after `requires_practical`.
- `job_posts.requires_final_interview` boolean, default false, after `requires_assessment`.
- Recreate `chk_applicants_stage` with the full stage list from Global Constraints.

`down()` drops the columns, drops both new CHECKs, and restores the previous stage CHECK.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewSchemaTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/database/migrations/2026_11_22_000001_add_final_interview_support.php backend-laravel/tests/Feature/FinalInterviewSchemaTest.php
git commit -m "feat(recruitment): add final interview schema"
```

---

### Task 2: Position toggle, requirement service, API exposure

**Files:**
- Create: `backend-laravel/Modules/ApplicantManagement/app/Services/FinalInterviewRequirement.php`
- Modify: `backend-laravel/app/Models/Position.php`
- Modify: `backend-laravel/Modules/CoreHCM/app/Http/Requests/StorePositionRequest.php`
- Modify: `backend-laravel/Modules/CoreHCM/app/Http/Requests/UpdatePositionRequest.php`
- Modify: `backend-laravel/Modules/CoreHCM/app/Http/Resources/PositionResource.php`
- Modify: `backend-laravel/Modules/CoreHCM/app/Http/Controllers/PositionController.php:91-113`
- Modify: `backend-laravel/Modules/RecruitmentManagement/app/Models/JobPost.php`
- Modify: `backend-laravel/Modules/RecruitmentManagement/app/Http/Resources/JobPostResource.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Resources/ApplicantResource.php`
- Test: `backend-laravel/tests/Feature/FinalInterviewRequirementTest.php`

**Interfaces:**
- Produces: `FinalInterviewRequirement::required(?JobPost $jobPost, ?string $position = null, ?CorePosition $corePosition = null): bool`
- Produces: `positions.requires_final_interview` in `PositionResource`, `job_posts.requires_final_interview` in `JobPostResource`, `requires_final_interview` in `ApplicantResource`.

- [ ] **Step 1: Write the failing test**

```php
namespace Tests\Feature;

use App\Models\Position;
use Modules\ApplicantManagement\Services\FinalInterviewRequirement;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewRequirementTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_position_flag_copies_down_to_job_posts(): void
    {
        $token = $this->loginViaOtp();
        $position = Position::query()->firstOrFail();

        $this->putJson("/api/v1/positions/{$position->position_id}", [
            'title' => $position->title,
            'department_id' => $position->department_id,
            'requires_final_interview' => true,
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('positions', [
            'position_id' => $position->position_id,
            'requires_final_interview' => 1,
        ]);
        $this->assertSame(0, JobPost::where('position_id', $position->position_id)
            ->where('requires_final_interview', false)->count());
    }

    public function test_requirement_reads_position_flag(): void
    {
        $post = JobPost::query()->firstOrFail();
        $post->position->update(['requires_final_interview' => true]);

        $this->assertTrue(FinalInterviewRequirement::required(
            $post->fresh(), $post->title, $post->position
        ));
    }

    public function test_requirement_defaults_false(): void
    {
        $post = JobPost::query()->firstOrFail();
        $post->position->update(['requires_final_interview' => false]);

        $this->assertFalse(FinalInterviewRequirement::required(
            $post->fresh(), $post->title, $post->position
        ));
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewRequirementTest`
Expected: FAIL — class not found.

- [ ] **Step 3: Implement the service and wiring**

`FinalInterviewRequirement::required()` resolves in this order: Core HCM position flag, then legacy `job_posts.requires_final_interview`, then `false`. No global switch, no title list.

Add `requires_final_interview` to the Position and JobPost `$fillable` and `$casts` as boolean, to both position request validators as `['sometimes', 'boolean']`, and to all three resources.

`PositionController::update()` already copies flags to job posts — add the new flag to that copy.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewRequirementTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Services/FinalInterviewRequirement.php backend-laravel/app/Models/Position.php backend-laravel/Modules/CoreHCM backend-laravel/Modules/RecruitmentManagement backend-laravel/Modules/ApplicantManagement/app/Http/Resources/ApplicantResource.php backend-laravel/tests/Feature/FinalInterviewRequirementTest.php
git commit -m "feat(recruitment): add final interview position requirement"
```

---

### Task 3: Interview round, booking rules, stage

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Models/Interview.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Requests/StoreInterviewRequest.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/InterviewController.php:63-162,381-517`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Resources/InterviewResource.php`
- Test: `backend-laravel/tests/Feature/FinalInterviewBookingTest.php`

**Interfaces:**
- Consumes: `FinalInterviewRequirement` from Task 2 (not required for the booking gate).
- Produces: `Interview::scopeRound($query, string $round)`; `round` accepted by `POST /api/v1/interviews` and `PUT /api/v1/interviews/{id}`; Final booking sets stage `Final Interview`.

- [ ] **Step 1: Write the failing test**

```php
namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewBookingTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicant(string $stage = 'Assessed'): Applicant
    {
        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => JobPost::query()->firstOrFail()->job_post_id,
            'name' => 'Final Round Candidate',
            'email' => 'final.round@example.com',
            'status' => 'fit',
            'stage' => $stage,
        ]);
    }

    private function initialPassed(Applicant $a): void
    {
        ApplicantAssessment::create([
            'applicant_id' => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'total_score' => 80,
            'result' => 'Passed',
            'round' => 'Initial',
        ]);
    }

    public function test_final_booking_requires_passed_initial_interview(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();

        $this->postJson('/api/v1/interviews', [
            'applicant_id' => $a->applicant_id,
            'scheduled_date' => now()->addDay()->toDateString(),
            'scheduled_time' => '09:00',
            'mode' => 'On-site',
            'interviewer_name' => 'Panel',
            'round' => 'Final',
        ], $this->authHeaders($token))->assertStatus(422);
    }

    public function test_final_booking_moves_stage_and_blocks_duplicate_round(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();
        $this->initialPassed($a);

        $payload = [
            'applicant_id' => $a->applicant_id,
            'scheduled_date' => now()->addDay()->toDateString(),
            'scheduled_time' => '09:00',
            'mode' => 'On-site',
            'interviewer_name' => 'Panel',
            'round' => 'Final',
        ];

        $this->postJson('/api/v1/interviews', $payload, $this->authHeaders($token))->assertCreated();
        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage' => 'Final Interview',
        ]);

        $this->postJson('/api/v1/interviews', $payload, $this->authHeaders($token))->assertStatus(422);
    }

    public function test_cancel_keeps_final_interview_stage(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();
        $this->initialPassed($a);

        $created = $this->postJson('/api/v1/interviews', [
            'applicant_id' => $a->applicant_id,
            'scheduled_date' => now()->addDay()->toDateString(),
            'scheduled_time' => '09:00',
            'mode' => 'On-site',
            'interviewer_name' => 'Panel',
            'round' => 'Final',
        ], $this->authHeaders($token))->json('data');

        $this->putJson("/api/v1/interviews/{$created['interview_id']}", [
            'status' => 'Cancelled',
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage' => 'Final Interview',
        ]);
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewBookingTest`
Expected: FAIL — `round` ignored, stage not set.

- [ ] **Step 3: Implement**

- `Interview`: `round` in `$fillable`, `scopeRound`.
- `StoreInterviewRequest`: `'round' => ['sometimes', 'string', 'in:Initial,Final']`.
- `store()`: default `$round = $data['round'] ?? 'Initial'`. Duplicate guard adds `->where('round', $round)`. For `Final`: require an Initial assessment with `result = 'Passed'`; require Assessment Test `Passed` when `AssessmentRequirement::required(...)`; require Practical Test `Passed` when `PracticalRequirement::required(...)`; require `$applicant->stage` in `['Assessed','Assessment Test','Practical Test']`; then `update(['stage' => 'Final Interview'])`. Keep the existing Initial stage advance.
- `update()`: the cancellation branch returns the applicant to `Screened` only when `$model->round === 'Initial'`; for `Final` leave the stage unchanged. Reactivation and stale-stage corrections stay Initial-only.
- `destroy()`: return to `Screened` only for `Initial`; `Final` keeps the stage.
- `InterviewResource`: expose `round`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewBookingTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Models/Interview.php backend-laravel/Modules/ApplicantManagement/app/Http/Requests/StoreInterviewRequest.php backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/InterviewController.php backend-laravel/Modules/ApplicantManagement/app/Http/Resources/InterviewResource.php backend-laravel/tests/Feature/FinalInterviewBookingTest.php
git commit -m "feat(recruitment): book final interview round"
```

---

### Task 4: Interview assessment round

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Models/ApplicantAssessment.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Requests/StoreAssessmentRequest.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/ApplicantAssessmentController.php:52-93`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Resources/AssessmentResource.php`
- Test: `backend-laravel/tests/Feature/FinalInterviewAssessmentTest.php`

**Interfaces:**
- Consumes: `applicant_evaluations.round` from Task 1.
- Produces: `ApplicantAssessment` defaults `round = 'Initial'` on create; `round` accepted by `POST /api/v1/applicants/{id}/assessments` and exposed in `AssessmentResource`.

- [ ] **Step 1: Write the failing test**

```php
namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewAssessmentTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicant(string $stage = 'Final Interview'): Applicant
    {
        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => JobPost::query()->firstOrFail()->job_post_id,
            'name' => 'Final Assessment Candidate',
            'email' => 'final.assessment@example.com',
            'status' => 'fit',
            'stage' => $stage,
        ]);
    }

    public function test_final_assessment_requires_initial_assessment(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/assessments", [
            'evaluation_date' => now()->toDateString(),
            'total_score' => 90,
            'result' => 'Passed',
            'round' => 'Final',
        ], $this->authHeaders($token))->assertStatus(422);
    }

    public function test_passed_final_assessment_keeps_final_interview_stage(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();
        ApplicantAssessment::create([
            'applicant_id' => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'total_score' => 80,
            'result' => 'Passed',
            'round' => 'Initial',
        ]);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/assessments", [
            'evaluation_date' => now()->toDateString(),
            'total_score' => 90,
            'result' => 'Passed',
            'round' => 'Final',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage' => 'Final Interview',
        ]);
    }

    public function test_failed_final_assessment_rejects_applicant(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();
        ApplicantAssessment::create([
            'applicant_id' => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'total_score' => 80,
            'result' => 'Passed',
            'round' => 'Initial',
        ]);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/assessments", [
            'evaluation_date' => now()->toDateString(),
            'total_score' => 40,
            'result' => 'Failed',
            'round' => 'Final',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage' => 'Rejected',
        ]);
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewAssessmentTest`
Expected: FAIL — `round` not accepted.

- [ ] **Step 3: Implement**

- `ApplicantAssessment`: add `round` to `$fillable`; in the `creating` hook set `round = $model->round ?: 'Initial'`.
- `StoreAssessmentRequest`: `'round' => ['sometimes', 'string', 'in:Initial,Final']`.
- `ApplicantAssessmentController::store()`: when `round === 'Final'`, require an existing `round = 'Initial'` assessment for the applicant, else 422 `'Complete the initial interview assessment before the final interview.'`. Keep the `Failed` rejection for both rounds. Only advance to `Assessed` for `Initial` and only from `Screened`/`Interview Scheduled`. Keep `fit_score` syncing from the Initial round only.
- `AssessmentResource`: expose `round`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewAssessmentTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Models/ApplicantAssessment.php backend-laravel/Modules/ApplicantManagement/app/Http/Requests/StoreAssessmentRequest.php backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/ApplicantAssessmentController.php backend-laravel/Modules/ApplicantManagement/app/Http/Resources/AssessmentResource.php backend-laravel/tests/Feature/FinalInterviewAssessmentTest.php
git commit -m "feat(recruitment): record final interview assessment round"
```

---

### Task 5: Final evaluation round selection, gate, marker

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php:73-259,567-636`
- Test: `backend-laravel/tests/Feature/FinalEvaluationRoundTest.php`

**Interfaces:**
- Consumes: `FinalInterviewRequirement::required()` (Task 2), `applicant_evaluations.round` (Task 4).
- Produces: `score_breakdown_json.interview_round` = `Initial` or `Final`; preview payload `requirements.final_interview_passed` and `scores.interview_round`.

- [ ] **Step 1: Write the failing test**

```php
namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalEvaluationRoundTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicant(bool $requiresFinal): Applicant
    {
        $post = JobPost::query()->firstOrFail();
        $post->position->update([
            'requires_final_interview' => $requiresFinal,
            'requires_assessment' => false,
            'requires_practical' => false,
        ]);

        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => $post->job_post_id,
            'name' => 'Final Eval Candidate',
            'email' => 'final.eval@example.com',
            'status' => 'fit',
            'stage' => 'Final Interview',
            'fit_score' => 80,
        ]);
    }

    private function assessment(Applicant $a, string $round, int $score): void
    {
        ApplicantAssessment::create([
            'applicant_id' => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'total_score' => $score,
            'result' => 'Passed',
            'round' => $round,
        ]);
    }

    public function test_required_final_interview_blocks_evaluation_without_it(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant(true);
        $this->assessment($a, 'Initial', 80);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/final-evaluations", [
            'evaluation_date' => now()->toDateString(),
            'recommendation' => 'Recommended for Hire',
        ], $this->authHeaders($token))->assertStatus(422);
    }

    public function test_final_round_score_replaces_initial_score(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant(true);
        $this->assessment($a, 'Initial', 70);
        $this->assessment($a, 'Final', 95);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/final-evaluations", [
            'evaluation_date' => now()->toDateString(),
            'recommendation' => 'Recommended for Hire',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicant_evaluations', [
            'applicant_id' => $a->applicant_id,
            'eval_type' => 'final_evaluation',
            'interview_score' => 95,
        ]);
        $row = \DB::table('applicant_evaluations')->where('applicant_id', $a->applicant_id)
            ->where('eval_type', 'final_evaluation')->first();
        $this->assertSame('Final', json_decode($row->score_breakdown_json, true)['interview_round']);
    }

    public function test_toggle_off_uses_initial_score(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant(false);
        $this->assessment($a, 'Initial', 70);
        $this->assessment($a, 'Final', 95);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/final-evaluations", [
            'evaluation_date' => now()->toDateString(),
            'recommendation' => 'Recommended for Hire',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicant_evaluations', [
            'applicant_id' => $a->applicant_id,
            'eval_type' => 'final_evaluation',
            'interview_score' => 70,
        ]);
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-laravel && php artisan test --filter=FinalEvaluationRoundTest`
Expected: FAIL — gate missing, score still Initial.

- [ ] **Step 3: Implement**

In `store()` and `buildPreview()`:

- Add `$requiresFinalInterview = FinalInterviewRequirement::required($model->jobPost, $positionTitle, $model->jobPost?->position)`.
- Replace `$model->assessment()->first()` with `ApplicantAssessment::where('applicant_id', $applicant)->where('round', 'Initial')->latest('evaluation_id')->first()`. This is gate 1 and stays mandatory.
- Add gate 2 when `$requiresFinalInterview`: latest `round = 'Final'` assessment must exist and be `Passed`, else 422 `'Complete the final interview assessment (Passed) before the final evaluation.'`
- `$scoredAssessment = $requiresFinalInterview ? $finalAssessment : $initialAssessment`; use its `total_score` for `$interviewScore` and its `result` for `interview_result`.
- Add `'interview_round' => $requiresFinalInterview ? 'Final' : 'Initial'` to `score_breakdown_json`.
- Mirror all of it in `buildPreview()`, including `requirements.final_interview_required` and `requirements.final_interview_passed`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-laravel && php artisan test --filter=FinalEvaluationRoundTest`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php backend-laravel/tests/Feature/FinalEvaluationRoundTest.php
git commit -m "feat(recruitment): score final evaluation from final interview round"
```

---

### Task 6: Stage order, return-to-pipeline, rejection inference

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Models/Applicant.php:338-352`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/ApplicantManagementController.php:1019-1103,1236-1307`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Requests/StoreApplicantRequest.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Requests/UpdateApplicantRequest.php`
- Test: `backend-laravel/tests/Feature/FinalInterviewReturnTest.php`

**Interfaces:**
- Produces: `Final Interview` at index 6 in every backend stage map; `performReturnCleanup()` thresholds shifted.

- [ ] **Step 1: Write the failing test**

```php
namespace Tests\Feature;

use App\Models\SystemUser;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\ApplicantManagement\Models\Interview;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewReturnTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_return_to_final_interview_clears_result_and_resets_booking(): void
    {
        $admin = SystemUser::whereHas('role', fn ($q) => $q->where('is_super_admin', true))->firstOrFail();
        $token = $admin->createToken('test')->plainTextToken;

        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => JobPost::query()->firstOrFail()->job_post_id,
            'name' => 'Return Final',
            'email' => 'return.final@example.com',
            'status' => 'fit',
            'stage' => 'Offer',
        ]);

        $booking = Interview::create([
            'interview_code' => Interview::generateCode(),
            'applicant_id' => $applicant->applicant_id,
            'scheduled_date' => now()->toDateString(),
            'scheduled_time' => '09:00',
            'mode' => 'On-site',
            'interviewer_name' => 'Panel',
            'status' => 'Completed',
            'round' => 'Final',
        ]);

        ApplicantAssessment::create([
            'applicant_id' => $applicant->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'total_score' => 90,
            'result' => 'Passed',
            'round' => 'Final',
        ]);

        FinalEvaluation::create([
            'applicant_id' => $applicant->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'recommendation' => 'Recommended for Hire',
            'overall_score' => 90,
            'score_breakdown_json' => ['weights' => ['screening' => 20, 'interview' => 30, 'assessment' => 25, 'practical' => 25], 'breakdown' => []],
        ]);

        $this->postJson("/api/v1/applicants/{$applicant->applicant_id}/return-to-pipeline", [
            'target_stage' => 'Final Interview',
            'reason' => 'Redo the panel round.',
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('interviews', [
            'interview_id' => $booking->interview_id,
            'status' => 'Scheduled',
        ]);
        $this->assertSame(0, ApplicantAssessment::where('applicant_id', $applicant->applicant_id)
            ->where('round', 'Final')->count());
        $this->assertSame(0, FinalEvaluation::where('applicant_id', $applicant->applicant_id)->count());
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewReturnTest`
Expected: FAIL — `Final Interview` not an allowed stage.

- [ ] **Step 3: Implement**

- `Applicant` stage order map and active list: insert `Final Interview` at 6, shift Final Evaluation/Offer/Hired to 7/8/9.
- `ApplicantManagementController::RETURN_STAGE_ORDER`: same shift.
- `performReturnCleanup()` thresholds: `<= 7` Final Evaluation; `<= 5` Practical; `<= 4` Assessment Test + invites; `<= 6` Final-round assessment delete; `<= 2` Initial assessment delete; `=== 2` reset Initial bookings; `<= 1` delete all interviews.
  Add `ApplicantAssessment::where('applicant_id', ...)->where('round', 'Final')->delete()` under `<= 6`, and `$model->interviews()->where('round', 'Final')->where('status', 'Completed')->update(['status' => 'Scheduled'])` when the target is exactly 6.
- `rejectedAtStage()`: before the generic interview check, return `Final Interview` when a `round = 'Final'` assessment exists.
- Both applicant request validators: add `Final Interview` to the stage `in:` list.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-laravel && php artisan test --filter=FinalInterviewReturnTest`
Expected: PASS.

- [ ] **Step 5: Run the existing pipeline suite**

Run: `cd backend-laravel && php artisan test --filter=ReturnToPipelineTest`
Expected: PASS — no regression from the index shift.

- [ ] **Step 6: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Models/Applicant.php backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/ApplicantManagementController.php backend-laravel/Modules/ApplicantManagement/app/Http/Requests/StoreApplicantRequest.php backend-laravel/Modules/ApplicantManagement/app/Http/Requests/UpdateApplicantRequest.php backend-laravel/tests/Feature/FinalInterviewReturnTest.php
git commit -m "feat(recruitment): add final interview to stage order and return flow"
```

---

### Task 7: Frontend types and Edit Position toggle

**Files:**
- Modify: `frontend/src/lib/api.ts` (position, job post, applicant, interview, assessment types)
- Modify: `frontend/src/data/applicants.ts` (applicant type)
- Modify: `frontend/src/components/modules/CoreHCM.tsx:575-576,4089-4090,4202-4214,4303-4330,4609-4610,4737-4745,5026-5059`
- Modify: `frontend/src/components/modules/RecruitmentManagement.tsx:221-222,8393-8424`

**Interfaces:**
- Consumes: API fields from Tasks 1, 2, 3, 4.
- Produces: `requires_final_interview` in frontend types; `requiresFinalInterview` boolean on the UI position; third toggle in Edit Position.

- [ ] **Step 1: Add the types**

Add `requires_final_interview?: boolean` beside the two existing flags in every position/job-post/applicant type in `api.ts` and `data/applicants.ts`. Add `round?: "Initial" | "Final"` to the interview and assessment API types. Add `requiresFinalInterview?: boolean` to the UI `Applicant` and position types.

- [ ] **Step 2: Wire Edit Position**

Mirror the Assessment toggle exactly:

- state `posRequiresFinalInterview`, baseline `origPosRequiresFinalInterview`
- reset to `false` on new position
- load from `p.requires_final_interview` on Edit
- include in `posHasChanges`
- include in create and update payloads
- `toUiPosition` maps `requiresFinalInterview`
- add a third switch row in the block at `CoreHCM.tsx:5026-5059`, label `Final Interview`, description `Second-round panel for high-level roles.`

- [ ] **Step 3: Show read-only badges**

In `RecruitmentManagement.tsx:8393-8424`, add a `Final Interview required / not required` badge beside the other two.

- [ ] **Step 4: Verify**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/data/applicants.ts frontend/src/components/modules/CoreHCM.tsx frontend/src/components/modules/RecruitmentManagement.tsx
git commit -m "feat(recruitment): add final interview toggle to edit position"
```

---

### Task 8: Applicant profile — rail, panel, readiness, scheduling

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx` (types ~118, mapping ~296-310, rail 1137-1242, milestones 6029-6055, view screen 6133-6260, panel switch 6668-6680, interview panel ~7000-7350, schedule create ~10529-10560, assessment save ~10941-11125)

**Interfaces:**
- Consumes: `round` on interviews and assessments (Tasks 3, 4); `requiresFinalInterview` flag (Task 7).
- Produces: `finalInterview` ViewPanel, `Final Interview` milestone, Final round scheduling and assessment.

- [ ] **Step 1: Extend the data mapping**

Map `round` into the UI `Interview` and `Assessment` rows. Compute four values in the view screen: `initialInterview`, `finalInterview`, `initialAssessment`, `finalAssessment`, each filtered by round. Keep existing `interview`/`assessment` names bound to the Initial round so current logic does not change.

- [ ] **Step 2: Extend the rail and milestones**

- `ViewPanel` union: add `"finalInterview"`.
- `VIEW_MILESTONES`: insert `{ key: "finalInterview", label: "Final Interview" }` before `final` only when required. Convert to a function `viewMilestones(requiresFinalInterview)` and update both call sites.
- `milestoneIndexOf(a, requiresFinalInterview)`: `Final Interview` stage maps to the Final Interview index; later stages map past it.
- `APPLICANT_PROFILE_STEPS`: add `{ label: "Final Interview", icon: Users }`; `ProfileStageRail` takes `showFinalInterview` and builds its steps array locally.
- `applicantProfileStageIndex(a, showFinalInterview)`: `Final Interview` → index 3, Final Evaluation/Offer/Hired → 4 when shown, else current values.

- [ ] **Step 3: Readiness and gating**

- `readyForFinal`: add `a.stage === "Final Interview"` to the accepted stages unconditionally, so an applicant is never stranded when the flag is turned off. When `requiresFinalInterview`, also require `finalAssessment?.result === "Passed"`.
- `stepStates`: insert the Final Interview node when required, driven by `finalAssessment`.
- Auto-advance: `flowKey` includes `finalAssessment?.result`; skipped-stage resolution maps `finalInterview` → `final` when not required.
- `openMilestone`: redirect a non-required `finalInterview` to `final`.

- [ ] **Step 4: Panel and forms**

- `case "interview": case "finalInterview":` share one JSX branch. Derive `const isFinalRound = panel === "finalInterview"` and use `finalInterview` / `finalAssessment` for display when true, `initial*` otherwise.
- Scheduling create call: send `round: isFinalRound ? "Final" : "Initial"`.
- Assessment save: send `round: isFinalRound ? "Final" : "Initial"`.
- Titles and empty states read `Final Interview` when `isFinalRound`.
- Hide the schedule action for the Final panel when `!requiresFinalInterview`.

- [ ] **Step 5: Verify**

Run: `cd frontend && npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/modules/ApplicantManagement.tsx
git commit -m "feat(recruitment): add final interview to applicant profile"
```

---

### Task 9: Tracker, row actions, drawer, final queue

**Files:**
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx` (stage order 357-367, tracker 1279-1330, counts 12427-12439, row actions 15593-15662, drawer 15975-16008, final queue 12672-12704, final tab list ~16500)

**Interfaces:**
- Consumes: `finalInterview` milestone and `requiresFinalInterview` from Task 8.
- Produces: tracker step and counts, row action, drawer readiness, final tab inclusion.

- [ ] **Step 1: Stage order**

Add `Final Interview: 6` and shift Final Evaluation/Offer/Hired to 7/8/9 in `APPLICANT_STAGE_ORDER` and `RETURN_TARGET_STAGES`.

- [ ] **Step 2: Tracker**

- `PipelineStageKey`: add `"finalInterview"`.
- `PIPELINE_STAGE_STEPS`: insert `{ key: "finalInterview", tab: "final", label: "Final Interview", hint: "Panel round", icon: Users }` before `final`.
- `pipelineStageCounts`: add `finalInterview: rows.filter((a) => a.stage === "Final Interview").length`; remove `Final Interview` from any other bucket.
- Final tab list: include `a.stage === "Final Interview"` and show a `Final interview` badge on those rows.

- [ ] **Step 3: Row actions and drawer**

- Row actions: show `Schedule final interview` when `a.requiresFinalInterview && a.stage` is `Assessed`/`Assessment Test`/`Practical Test`/`Final Interview` and no Final assessment; show `View final result` when `finalAssessment` exists.
- Right-drawer profile (`15975-16008`): same requirement and readiness computation as the main view screen.
- Final Evaluation queue (`12672-12704`): `ready` requires a passed Final-round assessment when required.

- [ ] **Step 4: Verify**

Run: `cd frontend && npx tsc --noEmit && npm run lint`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/modules/ApplicantManagement.tsx
git commit -m "feat(recruitment): surface final interview in tracker and actions"
```

---

## Final verification

- [ ] Run the full backend suite: `cd backend-laravel && php artisan test`
- [ ] Run frontend checks: `cd frontend && npx tsc --noEmit && npm run lint`
- [ ] Manual smoke: create a position with the toggle on, run an applicant through Initial → tests → Final interview → Final evaluation, confirm the overall score uses the Final score and the tracker shows the stage.
