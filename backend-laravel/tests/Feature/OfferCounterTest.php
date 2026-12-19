<?php

namespace Tests\Feature;

use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferCounterTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicantWithOffer(): Applicant
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Counter Wage',
            'email'          => 'counter.wage@example.com',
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

        return $applicant->fresh(['jobPost.position.salaryGrade', 'negotiations']);
    }

    public function test_a_pending_offer_accepts_a_counter(): void
    {
        $applicant = $this->applicantWithOffer();
        $counter = 30000;
        $expires = $applicant->offer_expires_at;

        $response = $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => $counter, 'note' => 'This is my counter'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->assertEquals(1, $applicant->negotiations()->count());
        $round = $applicant->negotiations()->first();
        $this->assertEquals(1, $round->round);
        $this->assertEquals($counter, (float) $round->amount);
        $this->assertEquals('This is my counter', $round->note);
        $this->assertEquals('Pending', $round->status);

        $fresh = $applicant->fresh();
        $this->assertEquals('Offer', $fresh->stage);
        $this->assertEquals('Pending', $fresh->offer_status);
        $this->assertEquals($expires->toDateTimeString(), $fresh->offer_expires_at->toDateTimeString());

        $this->assertArrayHasKey('offer_negotiations', $response->json());
        $this->assertCount(1, $response->json('offer_negotiations'));
    }

    public function test_a_second_counter_while_one_is_pending_is_rejected(): void
    {
        $applicant = $this->applicantWithOffer();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => 30000],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => 31000],
            $this->authHeaders($this->superAdminToken())
        )->assertStatus(422);

        $this->assertEquals(1, $applicant->negotiations()->count());
    }

    public function test_cannot_counter_when_not_at_offer_stage(): void
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'No Offer',
            'email'          => 'no.offer@example.com',
            'status'         => 'fit',
            'stage'          => 'Final Evaluation',
        ]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => 30000],
            $this->authHeaders($this->superAdminToken())
        )->assertStatus(422);
    }

    public function test_expired_offer_cannot_receive_a_counter(): void
    {
        $applicant = $this->applicantWithOffer();

        $applicant->update(['offer_expires_at' => now()->subDay()]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => 30000],
            $this->authHeaders($this->superAdminToken())
        )->assertStatus(422);

        $fresh = $applicant->fresh();
        $this->assertEquals('Rejected', $fresh->stage);
        $this->assertEquals('Declined', $fresh->offer_status);
        $this->assertEquals(0, $applicant->negotiations()->count());
    }
}
