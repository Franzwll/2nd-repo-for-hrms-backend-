<?php
namespace Tests\Unit\Services;
use App\Services\NlpService;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;
/**
 * Contract tests for the Laravel -> Python NLP boundary (Http::fake, no live service).
 * Live accuracy checks run against nlp-service/data/dataset_v2 via evaluate_new_resumes.py.
 */
class NlpServiceTest extends TestCase
{
    private function tempResume(): string
    {
        $path = tempnam(sys_get_temp_dir(), 'nlp-test-') . '.pdf';
        file_put_contents($path, '%PDF-fake-resume-bytes');
        return $path;
    }
    public function test_health_probe(): void
    {
        Http::fake(['*' => Http::response(['status' => 'ok', 'model' => 'en_core_web_sm'], 200)]);
        $svc = new NlpService();
        $this->assertTrue($svc->healthy());
        $this->assertSame('en_core_web_sm', $svc->healthDetails()['model']);
    }
    public function test_health_probe_false_when_service_down(): void
    {
        Http::fake(['*' => Http::response('down', 500)]);
        $svc = new NlpService();
        $this->assertFalse($svc->healthy());
        $this->assertNull($svc->healthDetails());
    }
    public function test_missing_files_fail_cleanly_without_http(): void
    {
        Http::fake(['*' => Http::response([], 200)]);
        $svc = new NlpService();
        $missing = __DIR__ . '/no-such-file.pdf';
        $this->assertFalse($svc->extractResume($missing, 'no-such-file.pdf')['ok']);
        $this->assertFalse($svc->extractDocumentText($missing, 'no-such-file.pdf')['ok']);
        $this->assertFalse($svc->screenResumeStructured($missing, 'no-such-file.pdf', [])['ok']);
        $this->assertFalse($svc->verifySupportingDocument($missing, 'no-such-file.pdf', 'COE', [])['ok']);
        $this->assertFalse($svc->classifyDocument($missing, 'no-such-file.pdf')['ok']);
        Http::assertNothingSent();
    }
    public function test_extract_resume_success_and_http_error(): void
    {
        $file = $this->tempResume();
        Http::fake(['*' => Http::sequence()
            ->push(['profile' => ['name' => 'Ana Reyes', 'email' => 'ana@test.ph']], 200)
            ->push('boom', 500)]);
        $r = (new NlpService())->extractResume($file, 'ana.pdf');
        $this->assertTrue($r['ok']);
        $this->assertSame('ana@test.ph', $r['data']['profile']['email']);
        $r2 = (new NlpService())->extractResume($file, 'ana.pdf');
        $this->assertFalse($r2['ok']);
        $this->assertStringContainsString('500', $r2['error']);
        @unlink($file);
    }
    public function test_screen_resume_legacy_and_structured(): void
    {
        $file = $this->tempResume();
        Http::fake(['*' => Http::sequence()
            ->push(['score' => 88, 'status' => 'fit'], 200)
            ->push(['score' => 88, 'status' => 'fit'], 200)
            ->push('err', 502)]);
        $svc = new NlpService();
        $this->assertSame(88, $svc->screenResume($file)['score']);
        $r = $svc->screenResumeStructured($file, 'ana.pdf', ['skills' => ['POS']], [], 120, ['skills' => []], ['passing_score' => 70]);
        $this->assertTrue($r['ok']);
        Http::assertSent(fn ($req) => str_contains($req->url(), '/screening/score'));
        $this->assertNull($svc->screenResume($file));
        @unlink($file);
    }
    public function test_reclassify_verify_and_classify_endpoints(): void
    {
        $file = $this->tempResume();
        Http::fake(['*' => Http::response(['ok' => true, 'score' => 91], 200)]);
        $svc = new NlpService();
        $this->assertTrue($svc->reclassifyScreening(['profile_json' => []])['ok']);
        $this->assertTrue($svc->verifySupportingDocument($file, 'coe.pdf', 'COE', ['name' => 'Ana Reyes'])['ok']);
        $this->assertTrue($svc->classifyDocument($file, 'ana.pdf', true)['ok']);
        Http::assertSent(fn ($req) => str_contains($req->url(), '/verification/supporting-document'));
        Http::assertSent(fn ($req) => str_contains($req->url(), '/classify-document'));
        @unlink($file);
    }
    public function test_dataset_v2_files_exist_and_have_supported_extensions(): void
    {
        $dir = dirname(__DIR__, 4) . '/nlp-service/data/dataset_v2';
        $manifest = $dir . '/manifest.jsonl';
        $this->assertFileExists($manifest, 'Generate dataset: python nlp-service/fixtures/generate_dataset_v2.py');
        $supported = ['pdf', 'docx', 'png', 'jpg', 'jpeg', 'txt', 'heic', 'heif'];
        $seen = [];
        foreach (file($manifest, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
            $row = json_decode($line, true);
            $this->assertIsArray($row, $line);
            $this->assertArrayHasKey('file', $row);
            $this->assertFileExists($dir . '/' . $row['file'], $row['file']);
            $ext = strtolower(pathinfo($row['file'], PATHINFO_EXTENSION));
            $this->assertContains($ext, $supported, $row['file']);
            $seen[$ext] = true;
        }
        foreach (['pdf', 'docx', 'png', 'jpg', 'heic'] as $ext) {
            $this->assertArrayHasKey($ext, $seen, "dataset must include .{$ext} samples");
        }
    }
}
