<?php
namespace Tests\Unit\Services;
use App\Models\Employee;
use App\Models\SystemUser;
use App\Services\Hr3MockService;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class Hr3MockServiceTest extends TestCase
{
    use RefreshesSeededDatabase;
    public function test_enabled_follows_config(): void
    {
        config(['hr3.mock_enabled' => false]);
        $this->assertFalse((new Hr3MockService())->enabled());
        config(['hr3.mock_enabled' => true]);
        $this->assertTrue((new Hr3MockService())->enabled());
    }
    public function test_create_for_employee_is_deduped(): void
    {
        $employee = Employee::firstOrFail();
        $admin = SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
        $svc = new Hr3MockService();
        $rec = $svc->createForEmployee($employee, 'Promotion', ['evaluator_user_id' => $admin->system_user_id]);
        $this->assertSame('Pending HR Action', $rec->status);
        $this->assertSame($employee->employee_id, $rec->employee_id);
        $again = $svc->createForEmployee($employee, 'Promotion', ['evaluator_user_id' => $admin->system_user_id]);
        $this->assertSame($rec->recommendation_id, $again->recommendation_id);
    }
}
