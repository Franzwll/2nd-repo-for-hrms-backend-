<?php

namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalEvaluationRoundTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicant(bool $requiresFinal): Applicant
    {
        $post = JobPost::query()->firstOrFail();
        $post->position->update([
            'requires_final_interview' => $requiresFinal,
            'requires_assessment'      => false,
            'requires_practical'       => false,
        ]);

        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Final Eval Candidate',
            'email'          => 'final.eval@example.com',
            'status'         => 'fit',
            'stage'          => 'Final Interview',
            'fit_score'      => 80,
        ]);
    }

    private function assessment(Applicant $a, string $round, int $score): void
    {
        ApplicantAssessment::create([
            'applicant_id'    => $a->applicant_id,
            'assessment_date' => now()->toDateString(),
            'outcome'         => 'Recommended',
            'total_score'     => $score,
            'result'          => 'Passed',
            'round'           => $round,
        ]);
    }

    public function test_required_final_interview_blocks_evaluation_without_it(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant(true);
        $this->assessment($a, 'Initial', 80);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/final-evaluations", [
            'evaluation_date' => now()->toDateString(),
            'recommendation'  => 'Recommended for Hire',
        ], $this->authHeaders($token))->assertStatus(422);
    }

    public function test_final_round_scores_initial_and_final_separately_when_required(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant(true);
        $this->assessment($a, 'Initial', 70);
        $this->assessment($a, 'Final', 95);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/final-evaluations", [
            'evaluation_date' => now()->toDateString(),
            'recommendation'  => 'Recommended for Hire',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicant_evaluations', [
            'applicant_id'             => $a->applicant_id,
            'eval_type'                => 'final_evaluation',
            'interview_score'          => 70,
            'final_interview_score'    => 95,
            'final_interview_required' => true,
        ]);
        $row = \DB::table('applicant_evaluations')
            ->where('applicant_id', $a->applicant_id)
            ->where('eval_type', 'final_evaluation')
            ->first();
        $breakdown = json_decode($row->score_breakdown_json, true);
        $this->assertSame('Final', $breakdown['interview_round']);
        $this->assertSame(82.5, (float) $row->overall_score);
        $initialItem = collect($breakdown['breakdown'])->firstWhere('key', 'interview');
        $finalItem   = collect($breakdown['breakdown'])->firstWhere('key', 'final_interview');
        $this->assertSame(15.0, (float) $initialItem['weight']);
        $this->assertSame(15.0, (float) $finalItem['weight']);
    }

    public function test_toggle_off_uses_initial_score(): void
    {
        $token = $this->loginViaOtp();
        $a     = $this->applicant(false);
        $this->assessment($a, 'Initial', 70);
        $this->assessment($a, 'Final', 95);

        $this->postJson("/api/v1/applicants/{$a->applicant_id}/final-evaluations", [
            'evaluation_date' => now()->toDateString(),
            'recommendation'  => 'Recommended for Hire',
        ], $this->authHeaders($token))->assertCreated();

        $this->assertDatabaseHas('applicant_evaluations', [
            'applicant_id'             => $a->applicant_id,
            'eval_type'                => 'final_evaluation',
            'interview_score'          => 70,
            'final_interview_score'    => null,
            'final_interview_required' => false,
        ]);
    }
}
