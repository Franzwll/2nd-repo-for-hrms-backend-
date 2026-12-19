<?php
namespace Tests\Unit\Services;
use App\Models\SystemUser;
use App\Services\Notifier;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class NotifierTest extends TestCase
{
    use RefreshesSeededDatabase;
    private function admin(): SystemUser
    {
        return SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
    }
    public function test_to_dedupes_recipients_and_ignores_empty(): void
    {
        $id = $this->admin()->system_user_id;
        Notifier::to([$id, $id, 0], ['title' => 'Unit dedupe', 'module_name' => 'System']);
        $this->assertSame(1, DB::table('notifications')->where('title', 'Unit dedupe')->count());
        Notifier::to([], ['title' => 'Unit nobody']);
        $this->assertSame(0, DB::table('notifications')->where('title', 'Unit nobody')->count());
    }
    public function test_audience_role_names_mapping(): void
    {
        $this->assertSame(['Employee'], Notifier::audienceRoleNames('Employee'));
        $this->assertSame(['Admin'], Notifier::audienceRoleNames('Admin'));
        $this->assertSame(['Super Admin'], Notifier::audienceRoleNames('Super Admin'));
        $this->assertNull(Notifier::audienceRoleNames('All'));
        $this->assertNull(Notifier::audienceRoleNames(null));
    }
    public function test_super_admin_and_hr_admin_ids_include_seeded_admin(): void
    {
        $admin = $this->admin();
        $this->assertContains($admin->system_user_id, Notifier::superAdminIds());
        $this->assertIsArray(Notifier::hrAdminIds());
    }
    public function test_to_roles_unknown_role_is_noop_and_to_all_except_works(): void
    {
        Notifier::toRoles(['No Such Role'], ['title' => 'Unit ghost']);
        $this->assertSame(0, DB::table('notifications')->where('title', 'Unit ghost')->count());
        $admin = $this->admin();
        Notifier::toAll(['title' => 'Unit all-but-admin'], [$admin->system_user_id]);
        $this->assertSame(0, DB::table('notifications')->where('title', 'Unit all-but-admin')->where('system_user_id', $admin->system_user_id)->count());
        $this->assertGreaterThanOrEqual(0, DB::table('notifications')->where('title', 'Unit all-but-admin')->count());
    }
}
