# Counter-Wage Offer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let HR send a monthly wage with an offer, record optional applicant counters as numbered rounds, and carry the agreed wage onto the new hire and the employee record that payroll reads.

**Architecture:** `offer_negotiations` stores every round. `OfferWageBand` is the only band calculator, shared by validation and `ApplicantResource`. `OfferService` owns expiry and withdrawing a pending round. `NewHireIntakeService` is the only writer of `employees.monthly_rate`. The canonical send stays `POST /applicants/{id}/offer`; the three older offer-mail paths are left alone.

**Tech Stack:** Laravel 12, MySQL, PHPUnit feature tests, React 19, TypeScript, TanStack, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-11-23-counter-wage-offer-design.md`

## Global Constraints

- Wage is a monthly PHP amount, `decimal(12,2)`, nullable on existing rows.
- Counter is optional. Accepting the original offer uses the existing accept flow.
- Status values are exactly `Pending`, `Accepted`, `Rejected`, `Withdrawn`.
- Out of band means below `min` or above `max`. Allowed only when `$user->isSuperAdmin() || $user->role?->role_name === 'Admin'`. A missing band never blocks.
- A pending counter blocks the 7-day expiry. Expiry does not withdraw that round, because the offer is not allowed to lapse while the round is open.
- `Withdrawn` sets `decided_at = now()` and leaves `decided_by_user_id` null.
- First offer email failure writes nothing. Accepted-counter email failure keeps the wage change and returns HTTP 200 with `mail_warning`.
- No payroll rows are created. No applicant portal.
- Feature tests use `RefreshesSeededDatabase` and `php artisan test --filter=<TestClass>` from `backend-laravel`.
- Frontend has no test runner. Verify with `npx tsc --noEmit` and `npm run lint` from `frontend`.
- No force push, rebase, or amend of published commits.

## Review Focus

- `offerResponseExpired()` must return false while a counter is `Pending`, or `respondToOffer` will decline an offer that `expireOverdue()` correctly skipped.
- Accepting a counter commits the wage before the email. A 500 after that commit makes the UI retry a round that is no longer pending. Return 200 plus `mail_warning`.
- `ensureEmployeeRecord` fills `monthly_rate` and `salary_grade_id` only when those columns are null, on the create path and on both reuse paths. It never changes `position_id`.
- `fileApplicant` must fill a null `new_hires.offer_salary` on an existing row. Returning the existing row untouched drops the wage.
- Only `FinalEvaluationController::offer` requires `salary`. `hire`, stage-to-Offer, and `sendEmail` must keep working with no wage.

---

### Task 1: Schema and models

**Files:**
- Create: `backend-laravel/database/migrations/2026_11_25_000001_add_offer_wage_and_negotiations.php`
- Create: `backend-laravel/Modules/ApplicantManagement/app/Models/OfferNegotiation.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Models/Applicant.php`
- Modify: `backend-laravel/Modules/NewHireOnboarding/app/Models/NewHire.php`
- Modify: `backend-laravel/app/Models/Employee.php`
- Test: `backend-laravel/tests/Feature/OfferWageSchemaTest.php`

**Interfaces:**
- Produces: `Applicant::negotiations(): HasMany`, `applicants.offer_salary`, `new_hires.offer_salary`, `employees.monthly_rate`, table `offer_negotiations`.

- [ ] **Step 1: Write the failing test**

```php
<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\OfferNegotiation;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferWageSchemaTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_wage_columns_exist_and_are_nullable(): void
    {
        $this->assertTrue(Schema::hasColumn('applicants', 'offer_salary'));
        $this->assertTrue(Schema::hasColumn('new_hires', 'offer_salary'));
        $this->assertTrue(Schema::hasColumn('employees', 'monthly_rate'));
        $this->assertNull(DB::selectOne("SHOW COLUMNS FROM applicants LIKE 'offer_salary'")->Default);
    }

    public function test_negotiation_status_check_and_unique_round(): void
    {
        $create = DB::selectOne('SHOW CREATE TABLE offer_negotiations')->{'Create Table'};
        $this->assertStringContainsString("'Pending'", $create);
        $this->assertStringContainsString("'Withdrawn'", $create);

        $jobPost = JobPost::query()->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => $jobPost->job_post_id,
            'name' => 'Schema Wage',
            'email' => 'schema.wage@example.com',
            'status' => 'fit',
            'stage' => 'Offer',
        ]);

        OfferNegotiation::create([
            'applicant_id' => $applicant->applicant_id,
            'round' => 1,
            'amount' => 25000,
            'status' => 'Pending',
        ]);

        $this->expectException(\Illuminate\Database\QueryException::class);
        OfferNegotiation::create([
            'applicant_id' => $applicant->applicant_id,
            'round' => 1,
            'amount' => 26000,
            'status' => 'Pending',
        ]);
    }
}
```

- [ ] **Step 2: Run the test and confirm it fails**

Run from `backend-laravel`: `php artisan test --filter=OfferWageSchemaTest`

Expected: FAIL because `offer_negotiations` does not exist.

- [ ] **Step 3: Add the migration and models**

Migration `up()`:

- `Schema::table('applicants')` add `decimal('offer_salary', 12, 2)->nullable()->after('offer_response_recorded_by')`.
- `Schema::table('new_hires')` add `decimal('offer_salary', 12, 2)->nullable()->after('start_date')`.
- `Schema::table('employees')` add `decimal('monthly_rate', 12, 2)->nullable()->after('salary_grade_id')`.
- Create `offer_negotiations` with `offer_negotiation_id` primary key, `applicant_id` foreign key to `applicants.applicant_id` cascade delete, `unsignedSmallInteger('round')`, `decimal('amount', 12, 2)`, `text('note')->nullable()`, `string('status', 20)`, `timestamp('decided_at')->nullable()`, `foreignId('decided_by_user_id')->nullable()->constrained('system_users')->nullOnDelete()`, `text('decision_note')->nullable()`, timestamps.
- Unique `['applicant_id', 'round']`. Index `applicant_id`. Index `status`.
- `DB::statement("ALTER TABLE offer_negotiations ADD CONSTRAINT chk_offer_negotiations_status CHECK (status IN ('Pending', 'Accepted', 'Rejected', 'Withdrawn'))");`
- `down()` drops the check with the MariaDB guard from `2026_11_22_000001_add_final_interview_support.php` (`DROP CONSTRAINT` vs `DROP CHECK`), then drops the table and the three columns.

`OfferNegotiation`: table `offer_negotiations`, primary key `offer_negotiation_id`, fillable `applicant_id`, `round`, `amount`, `note`, `status`, `decided_at`, `decided_by_user_id`, `decision_note`. Cast `amount` to `decimal:2`, `decided_at` to `datetime`. `applicant(): BelongsTo` and `decidedBy(): BelongsTo` `SystemUser`.

Add `offer_salary` to `Applicant` and `NewHire` fillable and casts. Add `monthly_rate` to `Employee` fillable and casts. Add:

```php
public function negotiations(): HasMany
{
    return $this->hasMany(OfferNegotiation::class, 'applicant_id', 'applicant_id');
}
```

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferWageSchemaTest`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/database/migrations/2026_11_25_000001_add_offer_wage_and_negotiations.php backend-laravel/Modules/ApplicantManagement/app/Models/OfferNegotiation.php backend-laravel/Modules/ApplicantManagement/app/Models/Applicant.php backend-laravel/Modules/NewHireOnboarding/app/Models/NewHire.php backend-laravel/app/Models/Employee.php backend-laravel/tests/Feature/OfferWageSchemaTest.php
git commit -m "feat(recruitment): add offer wage columns and negotiation rounds"
```

---

### Task 2: Salary band service

**Files:**
- Create: `backend-laravel/Modules/ApplicantManagement/app/Services/OfferWageBand.php`
- Test: `backend-laravel/tests/Feature/OfferWageBandTest.php`

**Interfaces:**
- Consumes: `Applicant` with `jobPost.position.salaryGrade` and `finalEvaluation.recommendedJobPost.position.salaryGrade`.
- Produces: `OfferWageBand::forApplicant(Applicant $applicant): ?array` returning `['min' => float, 'max' => float]` or `null`. `OfferWageBand::violation(Applicant $applicant, float $amount, ?SystemUser $user): ?string` returning an error message or `null`.

- [ ] **Step 1: Write the failing test**

Cover four cases against seeded rows (the refresh trait rebuilds them):

1. A job post whose position has a salary grade returns that grade's `min_salary` and `max_salary`.
2. Set that position's `salary_grade_id` to null and set the job post `salary_min` / `salary_max`. The band is the job post range.
3. Clear the grade and both job-post amounts. `forApplicant` returns null, and `violation` returns null for any positive amount.
4. Create a second job post, point the applicant's latest `FinalEvaluation.recommended_job_post_id` at it with recommendation `For Another Position`. The band comes from the recommended post, not the applied post.

`positions.salary_grade_id` is nullable. Use `JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail()`.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=OfferWageBandTest`

Expected: FAIL with class `OfferWageBand` not found.

- [ ] **Step 3: Implement the service**

```php
<?php

namespace Modules\ApplicantManagement\Services;

use App\Models\SystemUser;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\RecruitmentManagement\Models\JobPost;

class OfferWageBand
{
    /** @return array{min: float, max: float}|null */
    public static function forApplicant(Applicant $applicant): ?array
    {
        $applicant->loadMissing([
            'jobPost.position.salaryGrade',
            'finalEvaluation.recommendedJobPost.position.salaryGrade',
        ]);

        $final = $applicant->finalEvaluation;
        $post = $final
            && $final->recommendation === 'For Another Position'
            && $final->recommendedJobPost
            ? $final->recommendedJobPost
            : $applicant->jobPost;

        return self::fromPost($post);
    }

    /** @return array{min: float, max: float}|null */
    private static function fromPost(?JobPost $post): ?array
    {
        $grade = $post?->position?->salaryGrade;
        if ($grade && $grade->min_salary !== null && $grade->max_salary !== null) {
            return ['min' => (float) $grade->min_salary, 'max' => (float) $grade->max_salary];
        }

        if ($post && $post->salary_min !== null && $post->salary_max !== null) {
            return ['min' => (float) $post->salary_min, 'max' => (float) $post->salary_max];
        }

        return null;
    }

    public static function violation(Applicant $applicant, float $amount, ?SystemUser $user): ?string
    {
        $band = self::forApplicant($applicant);
        if ($band === null || ($amount >= $band['min'] && $amount <= $band['max'])) {
            return null;
        }

        $privileged = $user && ($user->isSuperAdmin() || $user->role?->role_name === 'Admin');
        if ($privileged) {
            return null;
        }

        return 'This wage is outside the salary band of '
            . number_format($band['min'], 2) . '–' . number_format($band['max'], 2)
            . '. An Admin or Super Admin must send it.';
    }
}
```

Confirm `FinalEvaluation` has `recommendedJobPost(): BelongsTo`. Add it if the relation is missing. Confirm `Position::salaryGrade()` exists; the Core HCM position resource already calls it.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferWageBandTest`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Services/OfferWageBand.php backend-laravel/tests/Feature/OfferWageBandTest.php
git commit -m "feat(recruitment): compute the offer wage band from the offered position"
```

---

### Task 3: Canonical offer requires a wage

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php` (`offer`, around line 318)
- Modify: `backend-laravel/app/Mail/OfferNewJobMail.php`
- Modify: `backend-laravel/resources/views/emails/applicant-offer.blade.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Resources/ApplicantResource.php`
- Test: `backend-laravel/tests/Feature/OfferWageSendTest.php`

**Interfaces:**
- Consumes: `OfferWageBand::violation`, `OfferWageBand::forApplicant`.
- Produces: `POST /api/v1/applicants/{applicant}/offer` body `salary` (required, numeric, gt:0) and optional `details`. Response `offer_salary` and `offer_salary_band`. Mail constructor gains optional `?string $monthlyWage = null` as the last argument so the four existing callers stay valid.

- [ ] **Step 1: Write the failing test**

Use the applicant setup from `OfferResponseMediumTest::applicantWithOffer`, but start the applicant at `Final Evaluation` with `offer_status` null. Authenticate with `$this->superAdminToken()`.

Assert:

- POST without `salary` returns 422.
- POST `salary` inside the band, with `Mail::fake()`, sets `offer_salary`, `stage = Offer`, `offer_status = Pending`, and `Mail::assertSent(OfferNewJobMail::class, fn ($mail) => $mail->monthlyWage !== null)`.
- A non-admin token posting a salary above `max` returns 422 and does not change the stage. Build that token from `SystemUser::whereHas('role', fn ($q) => $q->where('role_name', 'Employee'))->firstOrFail()->createToken('test')->plainTextToken`.
- The same above-max salary from `superAdminToken()` returns 200.
- Force `Mail::shouldReceive('to->send')` to throw. The response is 500 and `offer_salary` stays null.
- `POST /api/v1/applicants/{id}/send-email` with `type=offer` and no salary still returns 200 and leaves `offer_salary` null. Do not change `hire` or the stage-update mailers; assert by reading those three call sites that they still construct `OfferNewJobMail` without `monthlyWage`.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=OfferWageSendTest`

Expected: FAIL because `salary` is not validated.

- [ ] **Step 3: Implement the send**

In `offer()` validate `salary` as `required|numeric|gt:0` and `details` as `nullable|string`. After the existing recommendation checks, call `OfferWageBand::violation`. On a string, return 422 with that message.

Pass `monthlyWage: number_format((float) $data['salary'], 2)` into `OfferNewJobMail`. Keep the current order: send the mail first, and only then update `stage`, `offer_status`, `offer_sent_at`, `offer_expires_at`, and `offer_salary`. The existing catch already returns 500 before the update.

In the blade, immediately after the opening paragraph, when `$monthlyWage` is not empty:

```blade
<p style="margin:0 0 16px;font-size:14px;color:#4b5563;line-height:1.6;">
  The offered monthly wage is <strong>PHP {{ $monthlyWage }}</strong>.
</p>
```

In `ApplicantResource`, add `offer_salary` as a float or null, and `offer_salary_band` from `OfferWageBand::forApplicant($this->resource)`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferWageSendTest`

Expected: PASS. Then run `php artisan test --filter=OfferResponseMediumTest` and expect PASS, because those tests never call the send endpoint.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php backend-laravel/app/Mail/OfferNewJobMail.php backend-laravel/resources/views/emails/applicant-offer.blade.php backend-laravel/Modules/ApplicantManagement/app/Http/Resources/ApplicantResource.php backend-laravel/tests/Feature/OfferWageSendTest.php
git commit -m "feat(recruitment): require a wage when sending an offer"
```

---

### Task 4: Record a counter

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/routes/api.php` (after the offer send route, around line 268)
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Resources/ApplicantResource.php`
- Test: `backend-laravel/tests/Feature/OfferCounterTest.php`

**Interfaces:**
- Consumes: `OfferService::expireOverdue()`, `Applicant::negotiations()`.
- Produces: `POST /api/v1/applicants/{applicant}/offer/counter` with `amount` (required, numeric, gt:0) and `note` (nullable string). `FinalEvaluationController::counter`. Resource key `offer_negotiations`: `offer_negotiation_id`, `round`, `amount`, `note`, `status`, `decided_at`, `decided_by`, `decision_note`.

- [ ] **Step 1: Write the failing test**

- A pending offer with no rounds accepts `amount` and creates round 1, `Pending`. Stage and `offer_expires_at` stay the same.
- A second POST while round 1 is pending returns 422.
- An applicant at `Final Evaluation` returns 422.
- An offer whose `offer_expires_at` is yesterday returns 422, and the applicant becomes `Rejected` / `Declined` via the existing expiry, with no negotiation row.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=OfferCounterTest`

Expected: FAIL with 404.

- [ ] **Step 3: Implement the endpoint**

Route, inside the existing applicant auth group:

```php
Route::post('applicants/{applicant}/offer/counter', [FinalEvaluationController::class, 'counter'])
    ->name('applicants.offer.counter');
```

`counter()` calls `OfferService::expireOverdue()` first, then locks the applicant. Reject unless `stage === 'Offer'` and `offer_status === 'Pending'`. Reject when a `Pending` negotiation exists. `round` is `(int) $model->negotiations()->max('round') + 1`. Create the row. Do not change the offer columns. Audit `Counter-offer recorded`. Return `ApplicantResource` with `negotiations` loaded.

Resource list, newest round first:

```php
'offer_negotiations' => $this->negotiations
    ->sortByDesc('round')
    ->values()
    ->map(fn ($row) => [
        'offer_negotiation_id' => $row->offer_negotiation_id,
        'round' => $row->round,
        'amount' => (float) $row->amount,
        'note' => $row->note,
        'status' => $row->status,
        'decided_at' => $row->decided_at?->toISOString(),
        'decided_by' => $row->decidedBy?->full_name,
        'decision_note' => $row->decision_note,
    ]),
```

Load `negotiations.decidedBy` from the offer controller responses. When the relation is not loaded, return an empty list rather than querying accidentally: use `$this->whenLoaded` only if the controller always loads it. For this feature, eager-load it in `offer`, `counter`, `decideCounter`, and `respondToOffer` responses, and in the applicant show method if one already returns `ApplicantResource`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferCounterTest`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php backend-laravel/Modules/ApplicantManagement/routes/api.php backend-laravel/Modules/ApplicantManagement/app/Http/Resources/ApplicantResource.php backend-laravel/tests/Feature/OfferCounterTest.php
git commit -m "feat(recruitment): record an applicant counter-offer as a numbered round"
```

---

### Task 5: Accept or reject a counter

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/routes/api.php`
- Test: `backend-laravel/tests/Feature/OfferCounterDecisionTest.php`

**Interfaces:**
- Consumes: `OfferWageBand::violation`, `OfferNewJobMail` with `monthlyWage`.
- Produces: `POST /api/v1/applicants/{applicant}/offer/counter/{negotiation}/decision` with `decision` in `accepted|rejected` and optional `note`. `FinalEvaluationController::decideCounter`.

- [ ] **Step 1: Write the failing test**

- Accept inside the band: `offer_salary` becomes the counter amount, `offer_expires_at` moves about 7 days forward, the round is `Accepted`, `decision_note` is stored, and the mail is sent with that wage.
- Reject: round is `Rejected` with `decision_note`, and `offer_salary` plus `offer_expires_at` are unchanged. A later counter creates round 2.
- Deciding a round that is already `Rejected` returns 422.
- A non-admin accepting an amount above the band returns 422 and the round stays `Pending`.
- Super Admin accepting that amount returns 200.
- When the accept mail throws, the response is 200, JSON contains `mail_warning`, and `offer_salary` is the new amount.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=OfferCounterDecisionTest`

Expected: FAIL with 404.

- [ ] **Step 3: Implement the decision**

```php
Route::post('applicants/{applicant}/offer/counter/{negotiation}/decision', [FinalEvaluationController::class, 'decideCounter'])
    ->name('applicants.offer.counter.decision');
```

Load the negotiation for that applicant. Reject unless its status is `Pending` and the applicant is still `Offer` / `Pending`. On `rejected`, update the round and return the resource. On `accepted`, run `OfferWageBand::violation` against the round amount. Inside a transaction, set `offer_salary`, `offer_sent_at`, `offer_expires_at = now()->addDays(OfferService::RESPONSE_WINDOW_DAYS)`, and mark the round `Accepted` with the acting user id, `decided_at`, and `decision_note`. Commit that transaction, then send the mail. On mail failure, log it, audit it, and return 200:

```php
return response()->json([
    'data' => new ApplicantResource($fresh),
    'mail_warning' => 'The wage was updated, but the offer email could not be sent.',
]);
```

Match the existing offer response shape if `ApplicantResource` is returned without a `data` wrapper today. `offer()` returns the resource as the JSON body, so return the resource directly on success and, on mail failure, return the resource fields plus `mail_warning` at the top level by wrapping: `response()->json(array_merge((new ApplicantResource($fresh))->resolve(), ['mail_warning' => '...']))`.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferCounterDecisionTest`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php backend-laravel/Modules/ApplicantManagement/routes/api.php backend-laravel/tests/Feature/OfferCounterDecisionTest.php
git commit -m "feat(recruitment): accept or reject a counter-offer"
```

---

### Task 6: Withdraw a pending round, and do not expire past one

**Files:**
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Services/OfferService.php`
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Models/Applicant.php` (`offerResponseExpired`)
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php` (`store` around the offer-clearing updates, and `respondToOffer`)
- Modify: `backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/ApplicantManagementController.php` (`performReturnCleanup`)
- Test: `backend-laravel/tests/Feature/OfferNegotiationCloseoutTest.php`

**Interfaces:**
- Produces: `OfferService::withdrawPending(Applicant $applicant): void`.

- [ ] **Step 1: Write the failing test**

- `expireOverdue()` leaves an overdue offer at `Pending` when a counter is `Pending`, and `offerResponseExpired()` is false.
- The same overdue offer with no pending counter still becomes `Declined` / `Rejected`.
- Accepting the original offer (`/offer/response`) marks the pending round `Withdrawn` with `decided_by_user_id` null.
- Declining does the same.
- Saving a new final evaluation that clears the offer (applicant not already `offer_status = Pending`) marks the pending round `Withdrawn`.
- `POST /applicants/{id}/return-to-pipeline` back to `Final Evaluation` as Super Admin marks the pending round `Withdrawn`.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=OfferNegotiationCloseoutTest`

Expected: FAIL because the overdue offer is declined despite the pending counter.

- [ ] **Step 3: Implement the close-out**

```php
public static function withdrawPending(Applicant $applicant): void
{
    $applicant->negotiations()->where('status', 'Pending')->update([
        'status' => 'Withdrawn',
        'decided_at' => now(),
        'decided_by_user_id' => null,
    ]);
}
```

In `expireOverdue()`, add `whereDoesntHave('negotiations', fn ($q) => $q->where('status', 'Pending'))`. Do not withdraw inside that method.

`offerResponseExpired()` returns false first when `$this->negotiations()->where('status', 'Pending')->exists()`.

Call `withdrawPending` immediately before the applicant update in:

- `respondToOffer` for both `accepted` and `declined`.
- `FinalEvaluationController::store` in the `Not Recommended` branch and in the recommend branch when `$keepOffer` is false.
- `performReturnCleanup`, before `forceFill` clears the offer columns.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferNegotiationCloseoutTest`

Expected: PASS. Then run `php artisan test --filter=OfferResponseMediumTest` and expect PASS.

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/ApplicantManagement/app/Services/OfferService.php backend-laravel/Modules/ApplicantManagement/app/Models/Applicant.php backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/FinalEvaluationController.php backend-laravel/Modules/ApplicantManagement/app/Http/Controllers/ApplicantManagementController.php backend-laravel/tests/Feature/OfferNegotiationCloseoutTest.php
git commit -m "fix(recruitment): keep an offer open while a counter is pending"
```

---

### Task 7: Carry the wage to the new hire and the employee

**Files:**
- Modify: `backend-laravel/Modules/NewHireOnboarding/app/Services/NewHireIntakeService.php`
- Modify: `backend-laravel/Modules/NewHireOnboarding/app/Http/Resources/NewHireResource.php`
- Modify: `backend-laravel/Modules/CoreHCM/app/Http/Resources/EmployeeResource.php`
- Test: `backend-laravel/tests/Feature/OfferWageHandoffTest.php`

**Interfaces:**
- Consumes: `applicants.offer_salary`, `new_hires.offer_salary`.
- Produces: `NewHireIntakeService::applyAgreedWage(Employee $employee, NewHire $newHire): void`.

- [ ] **Step 1: Write the failing test**

- Accept an offer whose `offer_salary` is `28000`. The created `new_hires.offer_salary` is `28000`.
- Call `fileApplicant` again. The same row keeps `28000`.
- Create a new hire with null `offer_salary` for an applicant who has `offer_salary`, then call `fileApplicant`. The null is filled.
- Promote that hire to Probationary through the existing promote route, or call `ensureEmployeeRecord` directly. The new employee has `monthly_rate = 28000` and `salary_grade_id` equal to the position's grade.
- Pre-create an employee with the hire's email, `monthly_rate = 31000`, and a non-null `salary_grade_id`. Call `ensureEmployeeRecord`. The rate stays `31000`, the grade stays, and `position_id` stays.
- Pre-create an employee with null `monthly_rate` and null `salary_grade_id`. The call fills both and still does not change `position_id`.

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=OfferWageHandoffTest`

Expected: FAIL because `new_hires.offer_salary` is null.

- [ ] **Step 3: Implement the handoff**

In `fileApplicant`, when `$existing` is found and its `offer_salary` is null while the applicant's is not, update that column and return `$existing->fresh()`. Include `'offer_salary' => $applicant->offer_salary` in the create array.

```php
public static function applyAgreedWage(Employee $employee, NewHire $newHire): void
{
    $updates = [];
    if ($employee->monthly_rate === null && $newHire->offer_salary !== null) {
        $updates['monthly_rate'] = $newHire->offer_salary;
    }
    if ($employee->salary_grade_id === null && $newHire->position_id) {
        $gradeId = Position::where('position_id', $newHire->position_id)->value('salary_grade_id');
        if ($gradeId !== null) {
            $updates['salary_grade_id'] = $gradeId;
        }
    }
    if ($updates !== []) {
        $employee->forceFill($updates)->save();
    }
}
```

Call `applyAgreedWage` on the already-linked employee, on the email-matched employee, and on the newly created employee before returning. Also set `monthly_rate` and `salary_grade_id` in the `Employee::create` payload when the new-hire wage and the position grade exist.

Add `offer_salary` to `NewHireResource` as a float or null. Add `monthly_rate` to `EmployeeResource` as a float or null.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=OfferWageHandoffTest`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/NewHireOnboarding/app/Services/NewHireIntakeService.php backend-laravel/Modules/NewHireOnboarding/app/Http/Resources/NewHireResource.php backend-laravel/Modules/CoreHCM/app/Http/Resources/EmployeeResource.php backend-laravel/tests/Feature/OfferWageHandoffTest.php
git commit -m "feat(onboarding): carry the agreed wage onto the employee record"
```

---

### Task 8: Employee self-service reads the monthly rate

**Files:**
- Modify: `backend-laravel/Modules/EmployeeSelfService/app/Http/Controllers/EssPortalController.php` (`resolveBaseSalary`, and the overview payload around line 453)
- Test: `backend-laravel/tests/Feature/EssPayrollPayslipTest.php`

**Interfaces:**
- Consumes: `employees.monthly_rate`.

- [ ] **Step 1: Write the failing test**

Add this test to `EssPayrollPayslipTest`. Stored payslip rows keep their own `gross_pay`; the estimate fields `baseSalary` and `payroll_summary.base_salary` are what `resolveBaseSalary` feeds.

```php
public function test_estimate_uses_monthly_rate_before_the_grade_minimum(): void
{
    $user = \App\Models\SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
    $employee = \App\Models\Employee::findOrFail($user->employee_id);
    $employee->update(['monthly_rate' => 45000]);

    $headers = $this->authHeaders($this->superAdminToken());

    $this->getJson('/api/v1/ess/my-payroll', $headers)
        ->assertOk()
        ->assertJsonPath('baseSalary', 45000)
        ->assertJsonPath('gross', 45000);

    $this->getJson('/api/v1/ess/my-overview', $headers)
        ->assertOk()
        ->assertJsonPath('payroll_summary.base_salary', 45000)
        ->assertJsonPath('employee.monthly_rate', 45000);

    $employee->update(['monthly_rate' => null]);

    $this->getJson('/api/v1/ess/my-payroll', $this->authHeaders($this->superAdminToken()))
        ->assertOk()
        ->assertJsonPath('baseSalary', fn ($value) => (float) $value !== 45000.0);
}
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `php artisan test --filter=EssPayrollPayslipTest`

Expected: FAIL because `baseSalary` is still the grade minimum and `employee.monthly_rate` is missing.

- [ ] **Step 3: Prefer the monthly rate**

```php
private function resolveBaseSalary(?Employee $employee): float
{
    if ($employee?->monthly_rate !== null) {
        return (float) $employee->monthly_rate;
    }

    $grade = $employee?->salaryGrade ?? $employee?->position?->salaryGrade;
    $min = $grade?->min_salary;

    return $min !== null ? (float) $min : 0.0;
}
```

Add `'monthly_rate' => $employee->monthly_rate !== null ? (float) $employee->monthly_rate : null` beside `salary_grade` in the overview employee array at line 453.

- [ ] **Step 4: Run the test and confirm it passes**

Run: `php artisan test --filter=EssPayrollPayslipTest`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend-laravel/Modules/EmployeeSelfService/app/Http/Controllers/EssPortalController.php backend-laravel/tests/Feature/EssPayrollPayslipTest.php
git commit -m "feat(ess): use the employee monthly rate for pay views"
```

---

### Task 9: Offer, profile, new-hire, and employee screens

**Files:**
- Modify: `frontend/src/lib/api.ts` (`ApiApplicant` near line 198, `sendOffer` near line 656, `ApiNewHire` near line 1559, `ApiEmployee` near line 2046)
- Modify: `frontend/src/components/modules/ApplicantManagement.tsx` (`sendOfferEmail` near line 9491, Offer Status block near line 7813)
- Modify: `frontend/src/components/modules/NewHireOnboarding.tsx` (start-date line near line 2490)
- Modify: `frontend/src/components/modules/ProfilePage.tsx` (Salary Band block near line 1424)
- Modify: `frontend/src/components/modules/CoreHCM.tsx` (`toUiEmployee` near line 502)

**Interfaces:**
- Consumes: `offer_salary`, `offer_salary_band`, `offer_negotiations`, `mail_warning`, `new_hires.offer_salary`, `employees.monthly_rate`, overview `employee.monthly_rate`.

- [ ] **Step 1: Extend the API client**

Add to `ApiApplicant`:

```ts
offer_salary?: number | null;
offer_salary_band?: { min: number; max: number } | null;
offer_negotiations?: {
  offer_negotiation_id: number;
  round: number;
  amount: number;
  note?: string | null;
  status: "Pending" | "Accepted" | "Rejected" | "Withdrawn";
  decided_at?: string | null;
  decided_by?: string | null;
  decision_note?: string | null;
}[];
```

Change `sendOffer` so it posts `{ salary, details? }`. Add `recordCounter(id, { amount, note? })` and `decideCounter(id, negotiationId, { decision, note? })`. Add `offer_salary` to `ApiNewHire` and `monthly_rate` to `ApiEmployee`.

- [ ] **Step 2: Replace the one-click send with a wage dialog**

`sendOfferEmail` opens a dialog instead of posting immediately. Prefill the wage with `offer_salary_band.min` when the band exists, otherwise leave it empty. Submitting a non-positive amount shows a toast and does not call the API. On success, keep the current toast. If the returned JSON has `mail_warning`, show that string as a warning toast after the success toast.

The dialog copy is: label `Monthly wage (PHP)`, optional details field with the same meaning as today's details, buttons `Send offer` and `Cancel`.

- [ ] **Step 3: Show the wage and the rounds**

In the Offer Status block, under the existing status line, show `Monthly wage: PHP {amount}` when `offer_salary` is not null, and `No wage recorded` when an offer exists but the wage is null. List `offer_negotiations` newest first as `Round {n}: PHP {amount} — {status}`. When the latest round is `Pending` and the offer is still pending, show `Record counter`, `Accept counter`, and `Reject counter`. Record asks for amount and note. Accept and Reject ask for an optional note. If the typed amount is outside `offer_salary_band`, show the text `Outside the salary band. Only an Admin or Super Admin can accept this.` and still allow the click; the API enforces the role.

Map the new API fields in the same applicant mapper that already copies `offer_status` (near line 9473), and on the profile Offer Status block as well as this panel. Both read the same mapper, so one mapping covers the full profile and the panel.

- [ ] **Step 4: Show the wage after hire**

In `NewHireOnboarding.tsx`, next to `Start date: {selected.startDate}`, add `Agreed wage: PHP {amount}` when `offer_salary` is not null.

In `ProfilePage.tsx`, under the Salary Band value, add `Monthly rate: PHP {amount}` when `monthly_rate` is not null. Thread the field from `essApi.overview()` into the profile state.

In `toUiEmployee`, set `monthlyRate: e.monthly_rate ?? null` on the UI employee type and render it beside the salary grade wherever that profile header already prints `salaryGrade`. Do not invent a second profile page if the header does not print the grade; the Profile page is the required surface.

- [ ] **Step 5: Typecheck and lint**

From `frontend`: `npx tsc --noEmit` and `npm run lint`.

Expected: both exit 0. Fix only the types this task introduced.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/components/modules/ApplicantManagement.tsx frontend/src/components/modules/NewHireOnboarding.tsx frontend/src/components/modules/ProfilePage.tsx frontend/src/components/modules/CoreHCM.tsx
git commit -m "feat(recruitment): show the offer wage and counter rounds"
```

---

## Spec coverage

- Band, privilege, and missing band: Task 2 and Task 3.
- Canonical send, mail line, and failed first send: Task 3.
- Legacy mailers stay unwaged: Task 3.
- Record counter, one pending round, lapsed offer rejected: Task 4.
- Accept rewrites the wage and restarts the window; reject does not; decision note: Task 5.
- Pending counter blocks expiry; accept, decline, new evaluation, and return withdraw the round: Task 6.
- New-hire copy, blank fill, employee rate, reuse fill-only: Task 7.
- ESS prefers `monthly_rate`: Task 8.
- Send dialog, rounds, profile, new-hire card, employee profile: Task 9.

Expiry does not withdraw a pending round. The spec's anti-goal forbids lapsing an offer while a counter is open, so there is no pending row for expiry to close.
