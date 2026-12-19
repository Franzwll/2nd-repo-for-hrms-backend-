<?php
namespace Tests\Unit\Services;
use App\Services\SecurityPolicy;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class SecurityPolicyTest extends TestCase
{
    use RefreshesSeededDatabase;
    public function test_settings_shape_and_clamps(): void
    {
        $settings = SecurityPolicy::settings();
        foreach (['minLength', 'requireUppercase', 'requireLowercase', 'requireNumber', 'sessionTimeout', 'maxLoginAttempts'] as $key) {
            $this->assertArrayHasKey($key, $settings);
        }
        $this->assertGreaterThanOrEqual(6, SecurityPolicy::minLength());
        $this->assertLessThanOrEqual(32, SecurityPolicy::minLength());
        $this->assertGreaterThanOrEqual(1, SecurityPolicy::maxLoginAttempts());
        $this->assertGreaterThanOrEqual(1, SecurityPolicy::idleMinutes());
    }
    public function test_password_rules_and_public_policy(): void
    {
        $required = SecurityPolicy::passwordRules(true);
        $this->assertContains('required', $required);
        $this->assertContains('string', $required);
        $this->assertContains('min:' . SecurityPolicy::minLength(), $required);
        $this->assertContains('nullable', SecurityPolicy::passwordRules(false));
        $public = SecurityPolicy::publicPolicy();
        $this->assertSame(SecurityPolicy::minLength(), $public['min_length']);
        $this->assertSame(SecurityPolicy::maxLoginAttempts(), $public['max_login_attempts']);
        $this->assertSame(SecurityPolicy::idleMinutes(), $public['idle_timeout_minutes']);
    }
}
