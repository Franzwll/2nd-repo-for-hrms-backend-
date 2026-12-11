<?php
namespace Tests\Unit\Services;
use App\Models\AuditLog;
use App\Models\SystemUser;
use App\Services\AuditLogger;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class AuditLoggerTest extends TestCase
{
    use RefreshesSeededDatabase;
    private function admin(): SystemUser
    {
        return SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
    }
    public function test_log_persists_row_with_actor(): void
    {
        $admin = $this->admin();
        $log = AuditLogger::log('Unit test action', 'UnitTest', 'Warning', 'employee', '42', 'details here', $admin);
        $this->assertInstanceOf(AuditLog::class, $log);
        $this->assertDatabaseHas('audit_logs', [
            'system_user_id' => $admin->system_user_id,
            'action' => 'Unit test action',
            'module_name' => 'UnitTest',
            'severity' => 'Warning',
            'target_type' => 'employee',
            'target_id' => '42',
        ]);
    }
    public function test_log_without_actor_is_system(): void
    {
        AuditLogger::log('System action', 'UnitTest');
        $this->assertDatabaseHas('audit_logs', ['action' => 'System action', 'actor_department' => 'System']);
    }
}
