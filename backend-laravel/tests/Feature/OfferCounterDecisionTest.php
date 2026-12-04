<?php

namespace Tests\Feature;

use App\Mail\OfferNewJobMail;
use Illuminate\Support\Facades\Mail;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferCounterDecisionTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicantWithCounter(float $counterAmount): array
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Counter Decision',
            'email'          => 'counter.decision@example.com',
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
            ['amount' => $counterAmount],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $applicant = $applicant->fresh(['jobPost.position.salaryGrade', 'negotiations']);
        $round = $applicant->negotiations()->where('status', 'Pending')->first();

        return [$applicant, $round];
    }

    public function test_accept_a_counter_inside_the_band(): void
    {
        Mail::fake();
        [$applicant, $round] = $this->applicantWithCounter(28000);
        $originalExpiry = $applicant->offer_expires_at;

        $response = $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'accepted', 'note' => 'Agreed'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round->refresh();
        $this->assertEquals('Accepted', $round->status);
        $this->assertEquals('Agreed', $round->decision_note);
        $this->assertNotNull($round->decided_at);

        $applicant->refresh();
        $this->assertEquals(28000, (float) $applicant->offer_salary);
        $this->assertNotEquals($originalExpiry->toDateTimeString(), $applicant->offer_expires_at->toDateTimeString());
        $this->assertTrue($applicant->offer_expires_at->isFuture());

        Mail::assertSent(OfferNewJobMail::class, function ($mail) {
            return str_contains($mail->monthlyWage, '28,000');
        });
    }

    public function test_reject_a_counter(): void
    {
        [$applicant, $round] = $this->applicantWithCounter(32000);
        $originalSalary = $applicant->offer_salary;
        $originalExpiry = $applicant->offer_expires_at;

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'rejected', 'note' => 'Too high'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round->refresh();
        $this->assertEquals('Rejected', $round->status);
        $this->assertEquals('Too high', $round->decision_note);

        $applicant->refresh();
        $this->assertEquals($originalSalary, $applicant->offer_salary);
        $this->assertEquals($originalExpiry->toDateTimeString(), $applicant->offer_expires_at->toDateTimeString());
    }

    public function test_after_reject_a_second_counter_can_be_recorded(): void
    {
        [$applicant, $round] = $this->applicantWithCounter(32000);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'rejected'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter",
            ['amount' => 29000],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->assertEquals(2, $applicant->negotiations()->count());
        $round2 = $applicant->negotiations()->where('round', 2)->first();
        $this->assertEquals('Pending', $round2->status);
        $this->assertEquals(29000, (float) $round2->amount);
    }

    public function test_cannot_decide_an_already_decided_round(): void
    {
        [$applicant, $round] = $this->applicantWithCounter(28000);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'rejected'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'accepted'],
            $this->authHeaders($this->superAdminToken())
        )->assertStatus(422);
    }

    public function test_non_admin_cannot_accept_above_band(): void
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $max = (float) $post->position->salaryGrade->max_salary;
        [$applicant, $round] = $this->applicantWithCounter($max + 5000);

        $role = \App\Models\SystemRole::create([
            'role_name' => 'Recruiter2',
            'description' => 'Cannot override salary band',
            'is_super_admin' => false,
            'is_protected' => false,
        ]);
        \App\Models\RolePermission::create([
            'role_id' => $role->role_id,
            'module_name' => 'Applicant Management',
            'permission_level' => 'View',
        ]);
        $recruiter = \App\Models\SystemUser::create([
            'username' => 'recruiter.counter',
            'email' => 'recruiter.counter@example.com',
            'password_hash' => bcrypt('secret'),
            'full_name' => 'Counter Recruiter',
            'role_id' => $role->role_id,
            'status' => 'Active',
        ]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'accepted'],
            $this->authHeaders($recruiter->createToken('test')->plainTextToken)
        )->assertStatus(422);

        $round->refresh();
        $this->assertEquals('Pending', $round->status);
    }

    public function test_super_admin_can_accept_above_band(): void
    {
        Mail::fake();
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $max = (float) $post->position->salaryGrade->max_salary;
        [$applicant, $round] = $this->applicantWithCounter($max + 5000);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'accepted'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $round->refresh();
        $this->assertEquals('Accepted', $round->status);
        $applicant->refresh();
        $this->assertEquals($max + 5000, (float) $applicant->offer_salary);
    }

    public function test_mail_failure_on_accept_returns_200_with_warning(): void
    {
        [$applicant, $round] = $this->applicantWithCounter(28000);

        Mail::shouldReceive('to')->once()->andThrow(new \RuntimeException('smtp down'));

        $response = $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/counter/{$round->offer_negotiation_id}/decision",
            ['decision' => 'accepted'],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->assertArrayHasKey('mail_warning', $response->json());

        $applicant->refresh();
        $this->assertEquals(28000, (float) $applicant->offer_salary);

        $round->refresh();
        $this->assertEquals('Accepted', $round->status);
    }
}
