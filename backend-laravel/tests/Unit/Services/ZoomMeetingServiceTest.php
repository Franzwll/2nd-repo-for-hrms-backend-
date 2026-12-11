<?php
namespace Tests\Unit\Services;
use App\Services\ZoomMeetingService;
use Tests\TestCase;
class ZoomMeetingServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config([
            'services.zoom.provider' => 'mock',
            'services.zoom.sdk_key' => '',
            'services.zoom.sdk_secret' => '',
        ]);
    }
    public function test_mock_meeting_shape(): void
    {
        $m = ZoomMeetingService::createForInterview('INT-001', 'Juan Dela Cruz');
        $this->assertMatchesRegularExpression('/^\d{11}$/', $m['meeting_id']);
        $this->assertStringStartsWith('https://zoom.us/j/' . $m['meeting_id'] . '?pwd=', $m['join_url']);
        $this->assertStringContainsString('&continue=1#rejoin', $m['continue_url']);
        $this->assertSame(6, strlen($m['password']));
    }
    public function test_sdk_signature_requires_keys(): void
    {
        $this->assertFalse(ZoomMeetingService::sdkConfigured());
        $this->assertNull(ZoomMeetingService::sdkSignature('123 4567 8901'));
        config(['services.zoom.sdk_key' => 'sdk-key', 'services.zoom.sdk_secret' => 'sdk-secret']);
        $this->assertTrue(ZoomMeetingService::sdkConfigured());
        $sig = ZoomMeetingService::sdkSignature('123 4567 8901', 1);
        $this->assertNotNull($sig);
        $this->assertCount(3, explode('.', $sig));
    }
    public function test_ensure_for_model_skips_non_virtual_and_existing_links(): void
    {
        $inPerson = (object) ['mode' => 'In-Person'];
        $this->assertFalse(ZoomMeetingService::ensureForModel($inPerson));
        $existing = (object) ['mode' => 'Virtual', 'zoom_join_url' => 'https://zoom.us/j/123'];
        $this->assertFalse(ZoomMeetingService::ensureForModel($existing));
    }
}
