<?php
namespace Tests\Unit\Services;
use App\Models\AuditLog;
use App\Models\Employee;
use App\Services\NotificationRules;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class NotificationRulesTest extends TestCase
{
    use RefreshesSeededDatabase;
    public function test_unknown_model_is_silent_noop(): void
    {
        DB::table('notifications')->delete();
        NotificationRules::handle('created', new AuditLog());
        $this->assertSame(0, DB::table('notifications')->count());
    }
    public function test_routine_employee_update_is_audit_only(): void
    {
        DB::table('notifications')->delete();
        $employee = Employee::firstOrFail();
        NotificationRules::handle('updated', $employee);
        $this->assertSame(0, DB::table('notifications')->count());
    }
    public function test_employee_created_notifies_admins(): void
    {
        DB::table('notifications')->delete();
        $employee = (new Employee())->forceFill(['employee_id' => 999001, 'first_name' => 'Unit', 'last_name' => 'Tester']);
        NotificationRules::handle('created', $employee);
        $this->assertTrue(DB::table('notifications')->where('title', 'New employee added')->exists());
    }
}
