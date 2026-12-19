<?php
namespace Tests\Unit\Services;
use App\Models\SystemUser;
use App\Services\TotpService;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;
class TotpServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }
    private function fakeUser(): SystemUser
    {
        return (new SystemUser())->forceFill(['system_user_id' => 424242, 'email' => 'totp@test.ph', 'full_name' => 'TOTP Tester']);
    }
    public function test_format_key_groups_by_four(): void
    {
        $this->assertSame('ABCD EFGH IJ', TotpService::formatKey('abcdefghij'));
    }
    public function test_secret_generation_and_code_verification(): void
    {
        $svc = new TotpService();
        $secret = $svc->generateSecret();
        $this->assertNotSame('', $secret);
        $this->assertMatchesRegularExpression('/^[A-Z2-7]+$/i', $secret);
        $code = (new Google2FA())->getCurrentOtp($secret);
        $this->assertTrue($svc->verifyCode($secret, $code));
        $this->assertTrue($svc->verifyCode($secret, substr($code, 0, 3) . ' ' . substr($code, 3)));
        $wrong = (string) (((int) $code[0] + 1) % 10) . substr($code, 1);
        $this->assertFalse($svc->verifyCode($secret, $wrong));
    }
    public function test_otpauth_url_contains_secret_and_email(): void
    {
        $url = (new TotpService())->otpauthUrl($this->fakeUser(), 'JBSWY3DPEHPK3PXP');
        $this->assertStringContainsString('otpauth://totp/', $url);
        $this->assertStringContainsString('totp%40test.ph', $url);
        $this->assertStringContainsString('secret=JBSWY3DPEHPK3PXP', $url);
    }
    public function test_mark_code_used_rejects_replay(): void
    {
        $svc = new TotpService();
        $user = $this->fakeUser();
        $this->assertTrue($svc->markCodeUsed($user, '123456'));
        $this->assertFalse($svc->markCodeUsed($user, '123456'));
        $this->assertTrue($svc->markCodeUsed($user, '654321'));
    }
    public function test_challenge_lifecycle_in_cache(): void
    {
        $svc = new TotpService();
        $issued = $svc->issueChallenge($this->fakeUser());
        $this->assertSame(64, strlen($issued['login_token']));
        $this->assertSame(300, $issued['expires_in']);
        $this->assertSame(300, TotpService::ttlSeconds());
        $this->assertTrue(TotpService::challengePassedCaptcha($issued['login_token']));
        $this->assertSame(4, $svc->recordFailedAttempt($issued['login_token']));
        $svc->consumeChallenge($issued['login_token']);
        $this->assertFalse(TotpService::challengePassedCaptcha($issued['login_token']));
        $this->assertNull($svc->resolveChallenge($issued['login_token']));
    }
    public function test_recovery_codes_are_eight_and_hashed(): void
    {
        $codes = TotpService::generateRecoveryCodes();
        $this->assertCount(8, $codes['plain']);
        $this->assertCount(8, $codes['hashes']);
        $this->assertMatchesRegularExpression('/^[A-Z0-9]{4}-[A-Z0-9]{4}$/', $codes['plain'][0]);
        $normalized = strtolower(str_replace('-', '', $codes['plain'][0]));
        $this->assertTrue(Hash::check($normalized, $codes['hashes'][0]));
    }
}
