<?php

namespace Tests\Feature;

use App\Models\SystemUser;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\ApplicantManagement\Models\Interview;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewReturnTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_return_to_final_interview_clears_result_and_resets_booking(): void
    {
        $admin = SystemUser::whereHas('role', fn ($q) => $q->where('is_super_admin', true))->firstOrFail();
        $token = $admin->createToken('test')->plainTextToken;

        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => JobPost::query()->firstOrFail()->job_post_id,
            'name'           => 'Return Final',
            'email'          => 'return.final@example.com',
            'status'         => 'fit',
            'stage'          => 'Offer',
        ]);

        $booking = Interview::create([
            'interview_code'   => Interview::generateCode(),
            'applicant_id'     => $applicant->applicant_id,
            'scheduled_date'   => now()->toDateString(),
            'scheduled_time'   => '09:00',
            'mode'             => 'On-site',
            'interviewer_name' => 'Panel',
            'status'           => 'Completed',
            'round'            => 'Final',
        ]);

        ApplicantAssessment::create([
            'applicant_id'    => $applicant->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => 90,
            'result'          => 'Passed',
            'round'           => 'Final',
        ]);

        FinalEvaluation::create([
            'applicant_id'         => $applicant->applicant_id,
            'evaluation_date'      => now()->toDateString(),
            'recommendation'       => 'Recommended for Hire',
            'overall_score'        => 90,
            'score_breakdown_json' => ['weights' => ['screening' => 20, 'interview' => 30, 'assessment' => 25, 'practical' => 25], 'breakdown' => []],
        ]);

        $this->postJson("/api/v1/applicants/{$applicant->applicant_id}/return-to-pipeline", [
            'target_stage' => 'Final Interview',
            'reason'       => 'Redo the panel round.',
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('interviews', [
            'interview_id' => $booking->interview_id,
            'status'       => 'Scheduled',
        ]);
        $this->assertSame(0, ApplicantAssessment::where('applicant_id', $applicant->applicant_id)
            ->where('round', 'Final')->count());
        $this->assertSame(0, FinalEvaluation::where('applicant_id', $applicant->applicant_id)->count());
    }

    public function test_rejected_after_final_interview_infers_final_interview_stage(): void
    {
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => JobPost::query()->firstOrFail()->job_post_id,
            'name'           => 'Rejected Final',
            'email'          => 'rejected.final@example.com',
            'status'         => 'not-fit',
            'stage'          => 'Rejected',
        ]);

        ApplicantAssessment::create([
            'applicant_id'    => $applicant->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'outcome'         => 'Not Recommended',
            'total_score'     => 40,
            'result'          => 'Failed',
            'round'           => 'Final',
        ]);

        $this->assertSame('Final Interview', $applicant->rejectedAtStage());
    }
}
