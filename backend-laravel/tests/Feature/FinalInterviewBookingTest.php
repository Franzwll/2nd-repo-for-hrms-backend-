<?php

namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewBookingTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicant(string $stage = 'Assessed'): Applicant
    {
        static $i = 0;
        $i++;
        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => JobPost::query()->firstOrFail()->job_post_id,
            'name'           => "Final Round Candidate {$i}",
            'email'          => "final.round{$i}@example.com",
            'status'         => 'fit',
            'stage'          => $stage,
        ]);
    }

    private function initialPassed(Applicant $a): void
    {
        ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'total_score'     => 80,
            'result'          => 'Passed',
            'round'           => 'Initial',
        ]);
    }

    public function test_final_booking_requires_passed_initial_interview(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();

        $this->postJson('/api/v1/interviews', [
            'applicant_id'    => $a->applicant_id,
            'scheduled_date'  => now()->addDay()->toDateString(),
            'scheduled_time'  => '09:00',
            'mode'            => 'On-site',
            'interviewer_name' => 'Panel',
            'round'           => 'Final',
        ], $this->authHeaders($token))->assertStatus(422);
    }

    public function test_final_booking_moves_stage_and_blocks_duplicate_round(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();
        $this->initialPassed($a);

        $payload = [
            'applicant_id'    => $a->applicant_id,
            'scheduled_date'  => now()->addDay()->toDateString(),
            'scheduled_time'  => '09:00',
            'mode'            => 'On-site',
            'interviewer_name' => 'Panel',
            'round'           => 'Final',
        ];

        $this->postJson('/api/v1/interviews', $payload, $this->authHeaders($token))->assertCreated();
        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage'        => 'Final Interview',
        ]);

        // duplicate round blocked
        $this->postJson('/api/v1/interviews', $payload, $this->authHeaders($token))->assertStatus(422);
    }

    public function test_cancel_keeps_final_interview_stage(): void
    {
        $token = $this->loginViaOtp();
        $a = $this->applicant();
        $this->initialPassed($a);

        $createdId = $this->postJson('/api/v1/interviews', [
            'applicant_id'    => $a->applicant_id,
            'scheduled_date'  => now()->addDay()->toDateString(),
            'scheduled_time'  => '09:00',
            'mode'            => 'On-site',
            'interviewer_name' => 'Panel',
            'round'           => 'Final',
        ], $this->authHeaders($token))->assertCreated()->json('interview_id');

        $this->putJson("/api/v1/interviews/{$createdId}", [
            'status' => 'Cancelled',
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $a->applicant_id,
            'stage'        => 'Final Interview',
        ]);
    }
}
