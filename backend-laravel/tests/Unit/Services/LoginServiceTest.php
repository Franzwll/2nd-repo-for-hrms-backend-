<?php
namespace Tests\Unit\Services;
use App\Models\SystemUser;
use App\Models\UserLoginActivity;
use App\Services\LoginService;
use App\Services\RoleSessionPolicy;
use Illuminate\Http\Request;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class LoginServiceTest extends TestCase
{
    use RefreshesSeededDatabase;
    private function requestWithAgent(string $ua): Request
    {
        return Request::create('/', 'GET', [], [], [], ['HTTP_USER_AGENT' => $ua, 'REMOTE_ADDR' => '127.0.0.1']);
    }
    public function test_device_info_classifies_agents(): void
    {
        $this->assertSame('Chrome on Windows', LoginService::deviceInfo($this->requestWithAgent('Mozilla/5.0 Chrome/120.0 Safari/537.36 Windows NT 10.0')));
        $this->assertSame('Edge on Windows', LoginService::deviceInfo($this->requestWithAgent('Mozilla/5.0 Edg/120.0 Windows')));
        $this->assertSame('Firefox on Linux', LoginService::deviceInfo($this->requestWithAgent('Mozilla/5.0 Firefox/121.0 Linux')));
        $this->assertSame('Mobile App on Android', LoginService::deviceInfo($this->requestWithAgent('Dalvik Android 14')));
        $this->assertSame('Unknown device', LoginService::deviceInfo($this->requestWithAgent('curl/8.0')));
    }
    public function test_issue_token_and_complete_login(): void
    {
        $user = SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
        $issued = LoginService::issueToken($user);
        $this->assertNotSame('', $issued['token']);
        $policy = RoleSessionPolicy::forRole($user->loadMissing('role')->role?->role_name);
        $this->assertSame($policy['token_minutes'], $issued['expires_in_minutes']);
        $this->assertSame($policy['idle_minutes'], $issued['idle_timeout_minutes']);
        $result = LoginService::completeLogin($this->requestWithAgent('Mozilla Chrome/120 Windows'), $user);
        $this->assertSame('Bearer', $result['token_type']);
        $this->assertTrue(UserLoginActivity::where('system_user_id', $user->system_user_id)->where('status', 'success')->exists());
    }
}
