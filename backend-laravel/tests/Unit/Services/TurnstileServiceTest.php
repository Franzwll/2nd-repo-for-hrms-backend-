<?php
namespace Tests\Unit\Services;
use App\Services\TurnstileService;
use Tests\TestCase;
class TurnstileServiceTest extends TestCase
{
    public function test_unconfigured_service_never_blocks(): void
    {
        config(['services.turnstile.secret' => '']);
        $svc = new TurnstileService();
        $this->assertFalse($svc->configured());
        $this->assertTrue($svc->verify(null));
        $this->assertTrue($svc->verify(''));
    }
    public function test_configured_secret_detected_and_testing_env_fails_open(): void
    {
        config(['services.turnstile.secret' => 'test-secret']);
        $svc = new TurnstileService();
        $this->assertTrue($svc->configured());
        // phpunit.xml sets APP_ENV=testing: fail-open by design.
        $this->assertTrue($svc->verify('any-token', '127.0.0.1'));
    }
}
