<?php

namespace Tests\Feature;

use App\Models\Employee;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class HeicUploadAcceptanceTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function heicUpload(string $name): UploadedFile
    {
        $path = dirname(__DIR__, 3) . '/nlp-service/data/dataset_v2/variants/resume_png_joy_bernardo_frontdesk__heic.heic';
        $this->assertFileExists($path, 'Generate dataset_v2 first: python nlp-service/fixtures/generate_dataset_v2.py');

        return UploadedFile::fake()->createWithContent($name, file_get_contents($path));
    }

    public function test_heic_resume_accepted_by_screen_preview(): void
    {
        Http::fake(['*' => Http::response([
            'success' => true,
            'processing_status' => 'PROCESSED',
            'screening_status' => 'PERFECT_FOR_THE_JOB',
            'match_score' => 90,
            'profile' => ['personal_information' => ['name' => 'Joy Bernardo']],
            'entities' => [],
            'validation' => ['missing_information' => []],
            'stage_events' => [],
        ], 200)]);

        $token = $this->superAdminToken();
        $job = JobPost::where('active', 1)->firstOrFail();

        $this->post('/api/v1/applicants/screen-resume', [
            'resume' => $this->heicUpload('resume.heic'),
            'job_post_id' => $job->job_post_id,
        ], $this->authHeaders($token))->assertOk();
    }

    public function test_heic_document_accepted_by_employee_document_upload(): void
    {
        Storage::fake('public');
        $employee = Employee::firstOrFail();
        $token = $this->superAdminToken();

        $this->post("/api/v1/erm/employees/{$employee->employee_id}/documents", [
            'title' => 'Diploma (HEIC photo)',
            'category' => 'Education',
            'file' => $this->heicUpload('diploma.heic'),
        ], $this->authHeaders($token))->assertCreated();
    }
}
