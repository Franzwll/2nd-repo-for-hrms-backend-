<?php

namespace Modules\NewHireOnboarding\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\Employee;
use App\Observers\ActivityObserver;
use App\Services\AuditLogger;
use App\Services\Hr3MockService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Modules\CoreHCM\Http\Controllers\Concerns\HcmCache;
use Modules\CoreHCM\Services\EmployeeLifecycleService;
use Modules\NewHireOnboarding\Http\Requests\StoreNewHireRequest;
use Modules\NewHireOnboarding\Http\Requests\UpdateNewHireRequest;
use Modules\NewHireOnboarding\Http\Resources\NewHireResource;
use Modules\NewHireOnboarding\Models\NewHire;
use Modules\NewHireOnboarding\Models\OnboardingChecklistTemplate;
use Modules\NewHireOnboarding\Services\NewHireIntakeService;

class NewHireController extends Controller
{
    /* ------------------------------------------------------------------ */
    /* GET /api/v1/new-hires                                               */
    /* ------------------------------------------------------------------ */

    public function index(Request $request): JsonResponse
    {
        $query = NewHire::with(['department', 'position', 'onboardingItems', 'applicant'])
            ->orderByDesc('start_date');

        if ($search = $request->query('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('new_hire_code', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }
        if ($stage = $request->query('stage')) {
            $query->where('stage', $stage);
        }
        if ($deptId = $request->query('department_id')) {
            $query->where('department_id', $deptId);
        }
        if ($employeeId = $request->query('employee_id')) {
            $query->where('employee_id', $employeeId);
        }

        $perPage = (int) $request->query('per_page', 15);
        $paginated = $query->paginate($perPage);

        return response()->json([
            'data' => NewHireResource::collection($paginated->items()),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/new-hires                                              */
    /* ------------------------------------------------------------------ */

    public function store(StoreNewHireRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['new_hire_code'] = NewHire::generateCode();

        // Derive position/department from the source applicant's job post
        // when the payload does not carry them, so new hires never end up
        // with NULL position_id / department_id (which surfaces as
        // "Position: Staff, Department: General" in the pre-onboarding list).
        if (
            isset($data['applicant_id'])
            && (empty($data['position_id']) || empty($data['department_id']))
        ) {
            $jobPost = \Modules\ApplicantManagement\Models\Applicant::with('jobPost')
                ->find($data['applicant_id'])?->jobPost;

            if ($jobPost) {
                $data['position_id'] = $data['position_id'] ?? $jobPost->position_id;
                $data['department_id'] = $data['department_id'] ?? $jobPost->department_id;
            }
        }

        // A hire entering Probationary/Regular immediately becomes a Core HCM
        // employee, which is impossible without an assignment. Reject the
        // request instead of silently creating a hire that never reaches the
        // org chart / employee roster.
        if (
            $data['stage'] !== 'Pre-onboarding'
            && (empty($data['position_id']) || empty($data['department_id']))
        ) {
            return response()->json([
                'message' => 'Select both a department and a position before adding a hire at Probationary or Regular stage.',
                'errors' => [
                    'position_id' => ['A position is required for this stage.'],
                    'department_id' => ['A department is required for this stage.'],
                ],
            ], 422);
        }

        $newHire = NewHire::create($data);

        AuditLogger::log(
            action: 'New Hire Created',
            module: 'New Hire Onboarding',
            targetType: 'New Hire',
            targetId: (string) $newHire->getKey(),
            details: "Created new hire record (code: {$newHire->new_hire_code}).",
        );

        // Auto-apply matching Active checklist templates to the new hire
        OnboardingChecklistTemplate::applyAllFor($newHire);

        // Welcome email is sent by NewHireIntakeService::fileApplicant() for hires
        // coming from Applicant Management. For direct hires, send it here.
        if ($newHire->stage === 'Pre-onboarding') {
            NewHireIntakeService::sendWelcomeEmail($newHire);
        }

        // Hires added straight at Probationary/Regular are Core HCM employees;
        // Pre-onboarding hires are not employees yet and get their record when
        // they are promoted (see promoteStage).
        if ($newHire->stage !== 'Pre-onboarding') {
            NewHireIntakeService::ensureEmployeeRecord($newHire, $newHire->stage);
            // For direct hires at Probationary/Regular, also create portal account & send credentials
            $account = NewHireIntakeService::ensurePortalAccount($newHire);
            NewHireIntakeService::sendCredentialsEmail($newHire, $account);
        }

        HcmCache::flush();

        return response()->json(
            new NewHireResource($newHire->load(['department', 'position', 'onboardingItems', 'applicant'])),
            201
        );
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/new-hires/{new_hire}                                    */
    /* ------------------------------------------------------------------ */

    public function show(int $new_hire): JsonResponse
    {
        $model = NewHire::with(['department', 'position', 'onboardingItems', 'applicant'])
            ->findOrFail($new_hire);

        return response()->json(new NewHireResource($model));
    }

    /* ------------------------------------------------------------------ */
    /* PUT /api/v1/new-hires/{new_hire}                                    */
    /* ------------------------------------------------------------------ */

    public function update(UpdateNewHireRequest $request, int $new_hire): JsonResponse
    {
        $model = NewHire::findOrFail($new_hire);
        $data = $request->validated();
        $previousStage = $model->stage;
        $previousStartDate = $model->start_date?->toDateString();

        $stage = $data['stage'] ?? $model->stage;
        $positionId = array_key_exists('position_id', $data)
            ? $data['position_id']
            : $model->position_id;
        $departmentId = array_key_exists('department_id', $data)
            ? $data['department_id']
            : $model->department_id;

        // Probation cannot start before the first working day. Moving out of
        // Pre-onboarding early would start the days-of-work clock (and
        // date_hired) while the person is still only completing requirements.
        $effectiveStartDate = $data['start_date'] ?? $model->start_date;
        if (
            $previousStage === 'Pre-onboarding'
            && $stage !== 'Pre-onboarding'
            && $effectiveStartDate !== null
            && \Illuminate\Support\Carbon::parse($effectiveStartDate)->startOfDay()->gt(now()->startOfDay())
        ) {
            return response()->json([
                'message' => 'Cannot move to Probationary before the start-of-work date (' . \Illuminate\Support\Carbon::parse($effectiveStartDate)->toDateString() . ').',
                'errors' => [
                    'stage' => ['The start-of-work date has not been reached yet.'],
                ],
            ], 422);
        }

        // Same blocking-item gate as promoteStage, so a plain stage edit
        // cannot bypass it. Soft items carry over; blocking items cannot.
        if ($previousStage === 'Pre-onboarding' && $stage !== 'Pre-onboarding') {
            $blocking = $model->blockingPendingItems();
            if ($blocking !== []) {
                return response()->json([
                    'message' => 'Cannot move to Probationary before required pre-employment items are complete: ' . implode(', ', $blocking) . '.',
                    'errors' => [
                        'checklist' => ['Required before deployment: ' . implode(', ', $blocking)],
                    ],
                ], 422);
            }
        }

        if ($stage !== 'Pre-onboarding' && (! $positionId || ! $departmentId)) {
            return response()->json([
                'message' => 'Select both a department and a position before moving this hire past Pre-onboarding.',
                'errors' => [
                    'position_id' => ['A position is required for this stage.'],
                    'department_id' => ['A department is required for this stage.'],
                ],
            ], 422);
        }

        $model->update($data);

        // Keep the linked Core HCM employee on the same assignment as the
        // hire. Without this, changing the hire's department/position left
        // the org chart showing the old (or no) department.
        $this->syncEmployeeAssignment($model, $positionId, $departmentId);

        if ($stage === 'Regular' && $previousStage !== 'Regular') {
            $this->regularizeEmployeeRecord($model);
        } elseif ($stage === 'Probationary' && ! $model->employee_id) {
            NewHireIntakeService::ensureEmployeeRecord($model);
        }

        HcmCache::flush();

        AuditLogger::log(
            action: 'New Hire Updated',
            module: 'New Hire Onboarding',
            targetType: 'New Hire',
            targetId: (string) $model->getKey(),
            details: "Updated new hire record (code: {$model->new_hire_code}, stage: {$model->stage})."
                . (isset($data['start_date']) && $previousStartDate !== null
                    && \Illuminate\Support\Carbon::parse($data['start_date'])->toDateString() !== $previousStartDate
                    ? ' Start date changed: ' . $previousStartDate . ' -> ' . \Illuminate\Support\Carbon::parse($data['start_date'])->toDateString()
                        . ' (agreed date on applicant record unchanged).'
                    : ''),
        );

        return response()->json(
            new NewHireResource($model->load(['department', 'position', 'onboardingItems', 'applicant']))
        );
    }

    /**
     * Mirrors a hire's department/position change onto its linked employee so
     * the org chart and employee roster stay in step, including the position
     * history + filled-count bookkeeping Core HCM's lifecycle service owns.
     */
    private function syncEmployeeAssignment(NewHire $newHire, ?int $positionId, ?int $departmentId): void
    {
        if (! $newHire->employee_id || ! $positionId || ! $departmentId) {
            return;
        }

        $employee = \App\Models\Employee::find($newHire->employee_id);
        if (! $employee) {
            return;
        }

        if (
            (int) $employee->position_id === (int) $positionId
            && (int) $employee->department_id === (int) $departmentId
        ) {
            return;
        }

        try {
            app(EmployeeLifecycleService::class)->applyPositionChange(
                $employee,
                (int) $positionId,
                (int) $departmentId,
                null,
                'Transfer',
                now()->toDateString(),
                'Updated from the new hire record.',
                'update',
            );
        } catch (\Throwable $e) {
            Log::warning('Could not sync new hire assignment to employee record', [
                'new_hire_id' => $newHire->new_hire_id,
                'employee_id' => $employee->employee_id,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /* ------------------------------------------------------------------ */
    /* DELETE /api/v1/new-hires/{new_hire}                                 */
    /* ------------------------------------------------------------------ */

    public function destroy(int $new_hire): JsonResponse
    {
        NewHire::findOrFail($new_hire)->delete();
        HcmCache::flush();

        AuditLogger::log(
            action: 'New Hire Removed',
            module: 'New Hire Onboarding',
            severity: 'Warning',
            targetType: 'New Hire',
            targetId: (string) $new_hire,
            details: "Removed new hire record (ID: {$new_hire}).",
        );

        return response()->json(['message' => 'New hire record removed.']);
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/new-hires/{new_hire}/promote-stage                     */
    /* Advance: Pre-onboarding → Probationary → Regular                   */
    /* ------------------------------------------------------------------ */

    public function promoteStage(Request $request, int $new_hire): JsonResponse
    {
        $validated = $request->validate([
            'start_date' => ['sometimes', 'nullable', 'date'],
        ]);

        $model = NewHire::findOrFail($new_hire);

        // Alternative A semantics: applicants.offer_start_date stays the
        // agreed Day 1 forever. At promotion HR may confirm the actual
        // reporting day via start_date; new_hires.start_date then becomes
        // actual and anchors date_hired / the probation clock. Variance
        // remains derivable from the two existing columns.
        $previousStartDate = $model->start_date?->toDateString();
        $actualStartDate = $validated['start_date']
            ?? $previousStartDate;
        $startDateChanged = $actualStartDate !== null
            && $previousStartDate !== null
            && $actualStartDate !== $previousStartDate;

        $nextStage = match ($model->stage) {
            'Pre-onboarding' => 'Probationary',
            'Probationary' => 'Regular',
            default => null,
        };

        if (!$nextStage) {
            return response()->json([
                'message' => "New hire is already at the final stage ({$model->stage}).",
            ], 422);
        }

        // Pre-onboarding is not employment yet: the probation clock (and the
        // Core HCM date_hired derived from start_date below) must not start
        // before the agreed first working day.
        if (
            $model->stage === 'Pre-onboarding'
            && $actualStartDate !== null
            && \Illuminate\Support\Carbon::parse($actualStartDate)->startOfDay()->gt(now()->startOfDay())
        ) {
            return response()->json([
                'message' => 'Cannot move to Probationary before the start-of-work date (' . $actualStartDate . ').',
                'errors' => [
                    'stage' => ['The start-of-work date has not been reached yet.'],
                ],
            ], 422);
        }

        // Deployment-blocking pre-employment items (contract, medical,
        // clearance) must clear before Day 1 deployment. Other incomplete
        // items are to-follow documents: they carry over into Probationary
        // for HR follow-up instead of blocking the start.
        if ($model->stage === 'Pre-onboarding') {
            $blocking = $model->blockingPendingItems();
            if ($blocking !== []) {
                return response()->json([
                    'message' => 'Cannot move to Probationary before required pre-employment items are complete: ' . implode(', ', $blocking) . '.',
                    'errors' => [
                        'checklist' => ['Required before deployment: ' . implode(', ', $blocking)],
                    ],
                ], 422);
            }
        }

        // Promotion is what turns a hire into a Core HCM employee. Without an
        // assignment the employee record used to be silently skipped, leaving
        // the person missing from the org chart while the stage advanced.
        if (! $model->position_id || ! $model->department_id) {
            return response()->json([
                'message' => 'Complete the hire\'s department and position before promoting them.',
                'errors' => [
                    'position_id' => ['A position is required before promotion.'],
                    'department_id' => ['A department is required before promotion.'],
                ],
            ], 422);
        }

        $completionAtPromotion = $model->stage === 'Pre-onboarding'
            ? $model->visibleCompletionPercentage()
            : null;

        $model->update($startDateChanged
            ? ['stage' => $nextStage, 'start_date' => $actualStartDate]
            : ['stage' => $nextStage]);

        AuditLogger::log(
            action: 'New Hire Stage Promoted',
            module: 'New Hire Onboarding',
            targetType: 'New Hire',
            targetId: (string) $model->getKey(),
            details: "Promoted new hire (code: {$model->new_hire_code}) to {$nextStage} stage."
                . ($completionAtPromotion !== null
                    ? " Checklist at promotion: {$completionAtPromotion}% complete — incomplete non-blocking items carry over to Probationary."
                    : '')
                . ($startDateChanged
                    ? " Actual start date confirmed: {$previousStartDate} -> {$actualStartDate} (agreed date on applicant record unchanged)."
                    : ''),
        );

        // Auto-apply matching Active checklist templates for the new stage
        OnboardingChecklistTemplate::applyAllFor($model);

        // Entering Probationary makes the hire a Core HCM employee — create
        // the `employees` row now (idempotent) instead of waiting for a portal
        // login or regularization.
        if ($nextStage === 'Probationary') {
            NewHireIntakeService::ensureEmployeeRecord($model);
        }

        // Regularization must reach the Core HCM employee record too — the
        // employee list / org chart reads employment_type from `employees`,
        // so without this a regularized hire would still show Probationary.
        if ($nextStage === 'Regular') {
            $this->regularizeEmployeeRecord($model);
        }

        // Portal account (re)creation — hires completing their record at
        // probation get their Employee portal login here.
        $account = NewHireIntakeService::ensurePortalAccount($model);

        // Email the employee their portal credentials (email + password)
        NewHireIntakeService::sendCredentialsEmail($model, $account);

        HcmCache::flush();

        return response()->json(
            new NewHireResource($model->load(['department', 'position', 'onboardingItems', 'applicant']))
        );
    }

    /**
     * Marks the hire's linked Core HCM employee record as Regular. When no
     * employee row exists yet (hire was never handed to Employee Records),
     * one is created from the hire's own details so the org chart / employee
     * list reflects the regularization. Also writes the position history
     * entry Core HCM's own regularization flow uses.
     */
    private function regularizeEmployeeRecord(NewHire $newHire): void
    {
        $employee = $newHire->employee_id
            ? \App\Models\Employee::find($newHire->employee_id)
            : \App\Models\Employee::where('email', $newHire->email)->first();

        if (!$employee) {
            // No employee record yet — create one from the hire's details.
            // A duplicate email (e.g. shared test account) must never block
            // the regularization itself, so failures fall back to updating
            // whatever exists by code alone.
            if (!$newHire->position_id || !$newHire->department_id) {
                return; // not enough data to file an employee record
            }

            try {
                $nameParts = preg_split('/\s+/', trim($newHire->name) ?: 'New Hire', 2);
                // Mint the code and insert inside one transaction so the locked
                // sequence (shared with Core HCM's own create) serialises hires.
                $employee = \Illuminate\Support\Facades\DB::transaction(function () use ($newHire, $nameParts) {
                    return \App\Models\Employee::create([
                        'employee_code' => app(EmployeeLifecycleService::class)->generateEmployeeCode(),
                        'first_name' => $nameParts[0] ?? 'New',
                        'last_name' => $nameParts[1] ?? ($nameParts[0] ?? 'Hire'),
                        'email' => $newHire->email ?: null,
                        'phone' => $newHire->phone,
                        'position_id' => $newHire->position_id,
                        'department_id' => $newHire->department_id,
                        'employment_type' => 'Regular',
                        'date_hired' => $newHire->start_date,
                        'status' => 'Active',
                        'onboarding_complete' => true,
                    ]);
                });

                \App\Models\Position::where('position_id', $newHire->position_id)->increment('filled_count');

                // Link the hire (and the portal account) to the new employee row.
                $newHire->update(['employee_id' => $employee->employee_id]);
                \Modules\Settings\Models\SystemUser::where('email', $newHire->email)
                    ->update(['employee_id' => $employee->employee_id]);

                AuditLogger::log(
                    action: 'Employee Record Created',
                    module: 'New Hire Onboarding',
                    targetType: 'Employee',
                    targetId: (string) $employee->employee_id,
                    details: "Employee record {$employee->employee_code} created for regularized hire {$newHire->new_hire_code}.",
                );
            } catch (\Throwable $e) {
                Log::warning('Could not create employee record during regularization', [
                    'new_hire_id' => $newHire->new_hire_id,
                    'error' => $e->getMessage(),
                ]);

                return; // hire is still Regular; employee sync can be retried
            }
        } elseif ($employee->employment_type !== 'Regular') {
            $employee->update(['employment_type' => 'Regular']);
        }

        // Employee Records: copy the originating applicant's resume + supporting
        // documents and the hire's onboarding uploads into the 201 file.
        // Best-effort — a copy failure must never block regularization.
        try {
            $copied = app(\Modules\EmployeeRecords\Services\EmployeeRecordProvisioner::class)
                ->fromNewHire($newHire, $employee);

            if ($copied > 0) {
                AuditLogger::log(
                    action: 'Applicant Documents Copied to Employee Record',
                    module: 'Employee Records',
                    targetType: 'Employee',
                    targetId: (string) $employee->employee_id,
                    details: "Copied {$copied} document(s) from new hire {$newHire->new_hire_code} into employee record {$employee->employee_code}.",
                );
            }
        } catch (\Throwable $e) {
            Log::warning('Could not copy documents into employee record', [
                'new_hire_id' => $newHire->new_hire_id,
                'applicant_id' => $newHire->applicant_id,
                'error' => $e->getMessage(),
            ]);
        }

        \App\Models\EmployeePositionHistory::create([
            'employee_id' => $employee->employee_id,
            'effective_date' => now()->toDateString(),
            'change_type' => 'Regularization',
            'old_position_id' => $employee->position_id,
            'new_position_id' => $employee->position_id,
            'notes' => 'Regularized upon completing the onboarding pipeline (new hire promoted to Regular).',
        ]);

        AuditLogger::log(
            action: 'Employee regularized',
            module: 'New Hire Onboarding',
            targetType: 'Employee',
            targetId: (string) $employee->employee_code,
            details: "Employment type of {$employee->full_name} set to Regular (hire {$newHire->new_hire_code} reached the Regular stage).",
        );
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/new-hires/{new_hire}/complete                          */
    /* ------------------------------------------------------------------ */

    public function complete(Request $request, int $new_hire): JsonResponse
    {
        $model = NewHire::with('onboardingItems')->findOrFail($new_hire);

        $force = $request->boolean('force');

        if (! $force && $model->visibleCompletionPercentage() < 100) {
            return response()->json([
                'message' => 'Complete every onboarding checklist item before sending this hire to Core HCM.',
            ], 422);
        }

        $model->update([
            'completed_at' => $model->completed_at ?? now(),
            'evaluation_requested_at' => $model->evaluation_requested_at ?? now(),
        ]);

        $employee = $model->employee_id
            ? Employee::find($model->employee_id)
            : NewHireIntakeService::ensureEmployeeRecord($model);

        if (! $employee && $model->email) {
            $employee = Employee::where('email', $model->email)->first();
        }

        if ($employee) {
            ActivityObserver::withoutLogging(fn () => $employee->forceFill([
                'onboarding_complete' => true,
                'employee_record_last_updated_at' => now()->toDateString(),
            ])->save());

            $model->update(['employee_id' => $employee->employee_id]);
        }

        $recommendation = app(Hr3MockService::class)->createForOnboarding($model->fresh(), $employee);

        HcmCache::flush();

        AuditLogger::log(
            action: 'Onboarding Completed',
            module: 'New Hire Onboarding',
            targetType: 'New Hire',
            targetId: (string) $model->new_hire_id,
            details: $recommendation
                ? "Onboarding completed for {$model->new_hire_code}; HR3 evaluation #{$recommendation->recommendation_id} auto-created."
                : "Onboarding completed for {$model->new_hire_code}; no linked employee record to update.",
        );

        return response()->json([
            'message' => 'Onboarding completion sent to Core HCM.',
            'data' => new NewHireResource($model->fresh()->load(['department', 'position', 'onboardingItems', 'applicant'])),
            'recommendation' => $recommendation,
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/new-hires/stats                                         */
    /* ------------------------------------------------------------------ */

    public function stats(): JsonResponse
    {
        return response()->json([
            'total' => NewHire::count(),
            'by_stage' => NewHire::selectRaw('stage, COUNT(*) as count')
                ->groupBy('stage')
                ->pluck('count', 'stage'),
            'starting_soon' => NewHire::where('start_date', '>=', now()->toDateString())
                ->where('start_date', '<=', now()->addDays(7)->toDateString())
                ->count(),
        ]);
    }
}

