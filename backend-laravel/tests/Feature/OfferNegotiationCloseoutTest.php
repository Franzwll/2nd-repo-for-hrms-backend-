<?php

namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\ApplicantManagement\Services\OfferService;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferNegotiationCloseoutTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicantWithCounterAndExpiredOffer(): Applicant
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Closeout Test',
            'email'          => 'closeout@example.com',
            'status'         => 'fit',
            'stage'          => 'Final Evaluation',
        ]);

        FinalEvaluation::create([
            'applicant_id'         => $applicant->applicant_id,
            'evaluation_date'      => now()->toDateString(),
            'recommendation'       => 'Recommended for Hire',
            'overall_score'        => 80,
            'score_breakdown_json' => [],
        ]);

        $min = (float) $post->position->salaryGrade->min_salary;

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $min],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => $min + 1000],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $applicant->update(['offer_expires_at' => now()->subDay()]);

        return $applicant->fresh(['negotiations']);
    }

    public function test_offer_does_not_expire_while_counter_is_pending(): void
    {
        $applicant = $this->applicantWithCounterAndExpiredOffer();

        $this->assertFalse($applicant->offerResponseExpired());

        OfferService::expireOverdue();

        $applicant->refresh();
        $this->assertEquals('Offer', $applicant->stage);
        $this->assertEquals('Pending', $applicant->offer_status);
        $round = $applicant->negotiations()->first();
        $this->assertEquals('Pending', $round->status);
    }

    public function test_offer_expires_when_no_pending_counter(): void
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Expire Test',
            'email'          => 'expire@example.com',
            'status'         => 'fit',
            'stage'          => 'Final Evaluation',
        ]);

        FinalEvaluation::create([
            'applicant_id'         => $applicant->applicant_id,
            'evaluation_date'      => now()->toDateString(),
            'recommendation'       => 'Recommended for Hire',
            'overall_score'        => 80,
            'score_breakdown_json' => [],
        ]);

        $min = (float) $post->position->salaryGrade->min_salary;

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $min],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $applicant->update(['offer_expires_at' => now()->subDay()]);

        $this->assertTrue($applicant->fresh()->offerResponseExpired());

        OfferService::expireOverdue();

        $applicant->refresh();
        $this->assertEquals('Rejected', $applicant->stage);
        $this->assertEquals('Declined', $applicant->offer_status);
    }

    public function test_accepting_offer_withdraws_pending_counter(): void
    {
        $applicant = $this->applicantWithCounterAndExpiredOffer();
        $applicant->update(['offer_expires_at' => now()->addDays(5)]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/response",
            [
                'response' => 'accepted',
                'start_date' => now()->addWeek()->toDateString(),
                'channel' => 'Email',
            ],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round = $applicant->negotiations()->first();
        $this->assertEquals('Withdrawn', $round->status);
        $this->assertNull($round->decided_by_user_id);
        $this->assertNotNull($round->decided_at);
    }

    public function test_declining_offer_withdraws_pending_counter(): void
    {
        $applicant = $this->applicantWithCounterAndExpiredOffer();
        $applicant->update(['offer_expires_at' => now()->addDays(5)]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/response",
            [
                'response' => 'declined',
                'channel' => 'Email',
            ],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round = $applicant->negotiations()->first();
        $this->assertEquals('Withdrawn', $round->status);
    }

    public function test_new_final_evaluation_not_recommended_withdraws_counter(): void
    {
        $applicant = $this->applicantWithCounterAndExpiredOffer();
        $applicant->update(['offer_expires_at' => now()->addDays(5)]);

        $this->putJson(
            "/api/v1/final-evaluations/{$applicant->finalEvaluation->final_evaluation_id}",
            [
                'recommendation' => 'Not Recommended',
                'overall_remarks' => 'Changed mind',
            ],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round = $applicant->negotiations()->first();
        $this->assertEquals('Withdrawn', $round->status);
    }

    public function test_return_to_pipeline_withdraws_counter(): void
    {
        $applicant = $this->applicantWithCounterAndExpiredOffer();
        $applicant->update(['offer_expires_at' => now()->addDays(5)]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/return-to-pipeline",
            [
                'target_stage' => 'Final Evaluation',
                'reason' => 'Restart process',
            ],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round = $applicant->negotiations()->first();
        $this->assertEquals('Withdrawn', $round->status);
    }
}
