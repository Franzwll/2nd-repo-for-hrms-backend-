<?php

namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewAssessmentTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicant(string $stage = 'Final Interview'): Applicant
    {
        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => JobPost::query()->firstOrFail()->job_post_id,
            'name'           => 'Final Assessment Candidate',
            'email'          => 'final.assessment@example.com',
            'status'         => 'fit',
            'stage'          => $stage,
        ]);
    }

    public function test_final_assessment_requires_initial_assessment(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant();

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/assessments", [
            'assessment_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 90,
            'result'          => 'Passed',
            'round'           => 'Final',
        ], $this->authHeaders($token))->assertStatus(422);
    }

    public function test_passed_final_assessment_keeps_final_interview_stage(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant();
        ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'assessment_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 80,
            'result'          => 'Passed',
            'round'           => 'Initial',
        ]);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/assessments", [
            'assessment_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 90,
            'result'          => 'Passed',
            'round'           => 'Final',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage'        => 'Final Interview',
        ]);
    }

    public function test_failed_final_assessment_rejects_applicant(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant();
        ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'assessment_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 80,
            'result'          => 'Passed',
            'round'           => 'Initial',
        ]);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/assessments", [
            'assessment_date' => now()->toDateString(),
            'outcome'         => 'Not Recommended',
            'total_score'     => 40,
            'result'          => 'Failed',
            'round'           => 'Final',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage'        => 'Rejected',
        ]);
    }
}
