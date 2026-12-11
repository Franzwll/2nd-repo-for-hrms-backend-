<?php
namespace Tests\Unit\Services;
use App\Services\DuplicateApplicationService;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;
class DuplicateApplicationServiceTest extends TestCase
{
    public function test_hash_file_matches_sha256_of_contents(): void
    {
        $content = "resume-bytes-\x00\x01";
        $file = UploadedFile::fake()->createWithContent('resume.pdf', $content);
        $this->assertSame(hash('sha256', $content), DuplicateApplicationService::hashFile($file));
    }
    public function test_duplicate_response_shape(): void
    {
        $existing = (object) ['applicant_code' => 'APP-001', 'applied_at' => '2026-01-15 10:00:00'];
        $r = DuplicateApplicationService::duplicateResponse($existing, 'Front Desk Receptionist');
        $this->assertSame('DUPLICATE_APPLICATION', $r['code']);
        $this->assertSame('APP-001', $r['existing_applicant_code']);
        $this->assertSame('Front Desk Receptionist', $r['job_title']);
    }
    public function test_cooldown_response_uses_applicant_facing_wording(): void
    {
        $r = DuplicateApplicationService::cooldownResponse([
            'applicant_code' => 'APP-002', 'applied_at' => '2026-01-01', 'rejected_at' => '2026-01-10',
            'applied_label' => 'Jan 1, 2026', 'eligible_after_label' => 'Feb 9, 2026',
            'eligible_after' => '2026-02-09', 'days_left' => 12,
        ]);
        $this->assertSame('REAPPLY_COOLDOWN', $r['code']);
        $this->assertStringContainsString('Jan 1, 2026', $r['message']);
        $this->assertStringContainsString('Feb 9, 2026', $r['message']);
        $this->assertSame(12, $r['days_left']);
    }
    public function test_block_response_defaults_scope(): void
    {
        $r = DuplicateApplicationService::blockResponse(['reason' => 'Fraudulent documents', 'applicant_code' => 'APP-009']);
        $this->assertSame('APPLICANT_BLOCKED', $r['code']);
        $this->assertSame('all_jobs', $r['scope']);
        $this->assertStringContainsString('Fraudulent documents', $r['message']);
    }
    public function test_cooldown_days_falls_back_to_a_sane_default(): void
    {
        $days = DuplicateApplicationService::cooldownDays();
        $this->assertGreaterThanOrEqual(1, $days);
        $this->assertLessThanOrEqual(365, $days);
    }
}
