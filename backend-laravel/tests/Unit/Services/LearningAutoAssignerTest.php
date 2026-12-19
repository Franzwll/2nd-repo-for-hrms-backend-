<?php
namespace Tests\Unit\Services;
use App\Models\Employee;
use App\Services\LearningAutoAssigner;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class LearningAutoAssignerTest extends TestCase
{
    use RefreshesSeededDatabase;
    public function test_unknown_employee_assigns_nothing(): void
    {
        $svc = new LearningAutoAssigner();
        $this->assertSame(0, $svc->assignForEmployee(999999999));
        $this->assertSame(0, $svc->reassignOnTransfer(999999999));
    }
    public function test_assign_is_idempotent_for_seeded_employee(): void
    {
        $employee = Employee::whereNotNull('department_id')->firstOrFail();
        $svc = new LearningAutoAssigner();
        $first = $svc->assignForEmployee($employee->employee_id);
        $this->assertGreaterThanOrEqual(0, $first);
        $this->assertSame(0, $svc->assignForEmployee($employee->employee_id));
    }
}
