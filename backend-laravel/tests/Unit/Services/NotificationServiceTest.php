<?php
namespace Tests\Unit\Services;
use App\Models\SystemUser;
use App\Services\NotificationService;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class NotificationServiceTest extends TestCase
{
    use RefreshesSeededDatabase;
    private function admin(): SystemUser
    {
        return SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
    }
    public function test_send_single_user(): void
    {
        $admin = $this->admin();
        NotificationService::send('Unit single', 'body', 'System', 'info', null, null, $admin->system_user_id);
        $this->assertTrue(DB::table('notifications')->where('system_user_id', $admin->system_user_id)->where('title', 'Unit single')->exists());
    }
    public function test_send_role_targeted(): void
    {
        $admin = $this->admin();
        $roleName = $admin->role->role_name;
        NotificationService::send('Unit role', 'body', 'System', 'info', null, null, null, [$roleName]);
        $this->assertTrue(DB::table('notifications')->where('system_user_id', $admin->system_user_id)->where('title', 'Unit role')->exists());
    }
    public function test_send_broadcast_reaches_active_users(): void
    {
        NotificationService::send('Unit broadcast');
        $this->assertTrue(DB::table('notifications')->where('title', 'Unit broadcast')->exists());
    }
}
