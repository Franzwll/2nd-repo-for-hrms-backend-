<?php

namespace Tests\Feature;

use App\Services\NlpService;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Modules\ApplicantManagement\Http\Resources\ApplicantResource;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantDocument;
use Modules\ApplicantManagement\Services\ScreeningService;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class NlpStageEventsTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function stage(string $name, int $ms, array $detail = []): array
    {
        return ['stage' => $name, 'status' => 'ok', 'duration_ms' => $ms, 'detail' => $detail];
    }

    private function scorePayload(): array
    {
        return [
            'success' => true,
            'processing_status' => 'PROCESSED',
            'screening_status' => 'PERFECT_FOR_THE_JOB',
            'match_score' => 80,
            'resume_match_score' => 80,
            'matched_summary' => 'Matches the role.',
            'score_breakdown' => ['skills' => ['earned' => 80]],
            'profile' => ['name' => 'Maria Santos', 'skills' => ['Guest Relations']],
            'entities' => [],
            'validation' => ['missing_information' => [], 'invalid_format' => []],
            'alternative_job' => null,
            'document_verification' => null,
            'screening_reasons' => [],
            'model_info' => null,
            'stage_events' => [
                $this->stage('extract', 120, ['method' => 'pdfplumber']),
                $this->stage('preprocess', 15),
                $this->stage('entities', 300),
                $this->stage('match', 40),
                $this->stage('score', 5, ['score' => 80, 'screening_status' => 'PERFECT_FOR_THE_JOB']),
            ],
        ];
    }

    private function makeApplicant(): Applicant
    {
        $job = JobPost::where('active', 1)->firstOrFail();
        Storage::fake('public');
        Storage::disk('public')->put('resumes/maria-santos.pdf', 'resume-bytes');

        return Applicant::create([
            'applicant_code' => 'APP-91001',
            'job_post_id' => $job->job_post_id,
            'name' => 'Maria Santos',
            'email' => 'maria.santos@example.com',
            'phone' => '0917-555-1234',
            'applied_at' => now(),
            'status' => 'fit',
            'stage' => 'Screened',
            'source' => 'Landing Page',
            'resume_file_path' => 'resumes/maria-santos.pdf',
            'resume_original_name' => 'maria-santos.pdf',
        ]);
    }

    public function test_initial_screening_stores_stage_events(): void
    {
        $applicant = $this->makeApplicant();
        $service = new ScreeningService(app(NlpService::class));

        $screening = $service->screenAndPersist($applicant, $this->scorePayload());

        $this->assertNotNull($screening);
        $validation = $screening->validation_json;
        $this->assertSame(['extract', 'preprocess', 'entities', 'match', 'score'], array_column($validation['stage_events'] ?? [], 'stage'));
        $this->assertSame(0, $validation['stage_recompute_count'] ?? null);
    }

    public function test_failed_preview_carries_stage_events_to_caller(): void
    {
        Storage::fake('local');
        Storage::disk('local')->put('resumes-tmp/bad.pdf', 'bytes');
        $job = JobPost::where('active', 1)->firstOrFail();

        Http::fake(['*' => Http::response([
            'detail' => [
                'success' => false,
                'stage_events' => [
                    ['stage' => 'extract', 'status' => 'failed', 'duration_ms' => 42, 'detail' => ['error' => 'corrupt file']],
                ],
            ],
        ], 422)]);

        $service = new ScreeningService(app(NlpService::class));
        $result = $service->screenPreviewFile('resumes-tmp/bad.pdf', 'bad.pdf', (int) $job->job_post_id);

        $this->assertFalse($result['success']);
        $this->assertSame('extract', $result['stage_events'][0]['stage'] ?? null);
        $this->assertSame('failed', $result['stage_events'][0]['status'] ?? null);
    }

    public function test_recompute_merges_verify_and_replaces_match_score_events(): void
    {
        $applicant = $this->makeApplicant();
        $service = new ScreeningService(app(NlpService::class));
        $service->screenAndPersist($applicant, $this->scorePayload());

        ApplicantDocument::create([
            'applicant_id' => $applicant->applicant_id,
            'doc_type' => 'COE',
            'title' => 'Certificate of Employment',
            'file_path' => 'applicant-documents/coe.pdf',
            'original_name' => 'coe.pdf',
            'verification_status' => 'VERIFIED',
            'verification_result_json' => [
                'verification_status' => 'VERIFIED',
                'stage_events' => [
                    $this->stage('extract', 90, ['method' => 'pdfplumber']),
                    $this->stage('verify', 210, ['verification_status' => 'VERIFIED']),
                ],
            ],
        ]);

        Http::fake(['*' => Http::response([
            'success' => true,
            'match_score' => 88,
            'resume_match_score' => 80,
            'document_verification' => null,
            'score_breakdown' => ['skills' => ['earned' => 88]],
            'screening_status' => 'PERFECT_FOR_THE_JOB',
            'screening_reasons' => [],
            'matched_summary' => 'Still matches.',
            'alternative_job' => null,
            'mandatory_requirements_met' => true,
            'stage_events' => [
                $this->stage('match', 33),
                $this->stage('score', 4, ['score' => 88, 'screening_status' => 'PERFECT_FOR_THE_JOB']),
            ],
        ], 200)]);

        $screening = $service->recomputeWithDocuments($applicant->fresh());
        $this->assertNotNull($screening);

        $validation = $screening->validation_json;
        $stages = array_column($validation['stage_events'] ?? [], 'stage');
        $this->assertSame(['extract', 'preprocess', 'entities', 'verify', 'match', 'score'], $stages);
        $this->assertSame(1, $validation['stage_recompute_count'] ?? null);

        $scoreEvent = end($validation['stage_events']);
        $this->assertSame(88.0, (float) $scoreEvent['detail']['score']);
        $this->assertSame((float) $screening->match_score, (float) $scoreEvent['detail']['score']);

        // Original extract event's real duration is kept, not replaced.
        $this->assertSame(120, $validation['stage_events'][0]['duration_ms']);

        $resource = (new ApplicantResource($applicant->fresh()->load('latestScreening')))->toArray(request());
        $this->assertSame($stages, array_column($resource['latest_screening']['stage_events'] ?? [], 'stage'));
    }
}
