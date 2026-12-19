<?php
namespace Tests\Unit\Services;
use App\Mail\SendOtpMail;
use App\Models\SystemUser;
use App\Services\OtpService;
use Illuminate\Support\Facades\Mail;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class OtpServiceTest extends TestCase
{
    use RefreshesSeededDatabase;
    private function admin(): SystemUser
    {
        return SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
    }
    public function test_required_for_defaults_enabled_and_respects_flag(): void
    {
        $this->assertTrue(OtpService::requiredFor((new SystemUser())->forceFill(['otp_enabled' => null])));
        $this->assertTrue(OtpService::requiredFor((new SystemUser())->forceFill(['otp_enabled' => true])));
        $this->assertFalse(OtpService::requiredFor((new SystemUser())->forceFill(['otp_enabled' => false])));
        $this->assertSame(120, OtpService::ttlSeconds());
    }
    public function test_issue_verify_and_attempt_exhaustion(): void
    {
        Mail::fake();
        $user = $this->admin();
        $svc = new OtpService();
        $issued = $svc->issue($user);
        $token = $issued['login_token'];
        $this->assertSame(120, $issued['expires_in']);
        $this->assertTrue(OtpService::challengePassedCaptcha($token));
        $code = null;
        Mail::assertSent(SendOtpMail::class, function (SendOtpMail $mail) use (&$code): bool {
            $code = $mail->code;
            return true;
        });
        $this->assertNotNull($code);
        $wrong = $code === '000000' ? '111111' : '000000';
        $this->assertNull($svc->verify($token, $wrong));
        $this->assertSame(2, $svc->remainingAttempts($token));
        $this->assertTrue($svc->verify($token, $code)?->is($user));
        $this->assertSame(0, $svc->remainingAttempts($token));
    }
    public function test_unknown_token_has_no_attempts(): void
    {
        $svc = new OtpService();
        $this->assertNull($svc->verify('nope', '123456'));
        $this->assertSame(0, $svc->remainingAttempts('nope'));
        $this->assertFalse(OtpService::challengePassedCaptcha('nope'));
    }
}
