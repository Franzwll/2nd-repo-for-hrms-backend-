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

    public function test_editing_a_final_assessment_does_not_overwrite_fit_score(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant();
        $a->update(['fit_score' => 42]);

        $initial = ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 80,
            'result'          => 'Passed',
            'round'           => 'Initial',
        ]);
        $final = ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 90,
            'result'          => 'Passed',
            'round'           => 'Final',
        ]);

        $this->putJson("/api/v1/assessments/{$final->evaluation_id}", [
            'total_score' => 10,
        ], $this->authHeaders($token))->assertOk();
        $this->assertSame(42, (int) $a->fresh()->fit_score);

        $this->putJson("/api/v1/assessments/{$initial->evaluation_id}", [
            'total_score' => 70,
        ], $this->authHeaders($token))->assertOk();
        $this->assertSame(70, (int) $a->fresh()->fit_score);
    }

    public function test_editing_a_passed_assessment_to_failed_rejects_applicant(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant();

        $initial = ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 80,
            'result'          => 'Passed',
            'round'           => 'Initial',
        ]);

        $this->putJson("/api/v1/assessments/{$initial->evaluation_id}", [
            'result' => 'Failed',
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage'        => 'Rejected',
        ]);
    }

    public function test_cannot_move_to_final_evaluation_without_passed_final_interview(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant('Assessed');
        $a->jobPost->position->update(['requires_final_interview' => true]);

        ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 80,
            'result'          => 'Passed',
            'round'           => 'Initial',
        ]);

        $this->putJson("/api/v1/applicants/{$a->applicant_id}", [
            'stage' => 'Final Evaluation',
        ], $this->authHeaders($token))
            ->assertStatus(422)
            ->assertJsonFragment([
                'message' => 'Complete the final interview (Passed) before moving to the final evaluation.',
            ]);
    }
}
