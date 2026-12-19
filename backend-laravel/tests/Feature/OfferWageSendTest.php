<?php

namespace Tests\Feature;

use App\Mail\OfferNewJobMail;
use App\Models\SystemUser;
use Illuminate\Support\Facades\Mail;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferWageSendTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function readyApplicant(): Applicant
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();

        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Wage Send',
            'email'          => 'wage.send@example.com',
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

        return $applicant->fresh(['jobPost.position.salaryGrade']);
    }

    public function test_offer_requires_a_wage_inside_the_band(): void
    {
        Mail::fake();
        $applicant = $this->readyApplicant();
        $min = (float) $applicant->jobPost->position->salaryGrade->min_salary;
        $headers = $this->authHeaders($this->superAdminToken());

        $this->postJson("/api/v1/applicants/{$applicant->applicant_id}/offer", [], $headers)
            ->assertStatus(422);

        $response = $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $min],
            $headers,
        )->assertOk();

        $this->assertEquals($min, (float) $response->json('offer_salary'));
        $this->assertDatabaseHas('applicants', [
            'applicant_id' => $applicant->applicant_id,
            'stage'        => 'Offer',
            'offer_status' => 'Pending',
        ]);
        $this->assertEquals($min, (float) $applicant->fresh()->offer_salary);

        Mail::assertSent(OfferNewJobMail::class, fn (OfferNewJobMail $mail) => $mail->monthlyWage !== null);
    }

    public function test_a_non_admin_cannot_send_a_wage_above_the_band(): void
    {
        Mail::fake();
        $applicant = $this->readyApplicant();
        $above = (float) $applicant->jobPost->position->salaryGrade->max_salary + 1000;

        $role = \App\Models\SystemRole::create([
            'role_name' => 'Recruiter',
            'description' => 'Can open applicant records but cannot override a salary band.',
            'is_super_admin' => false,
            'is_protected' => false,
        ]);
        \App\Models\RolePermission::create([
            'role_id' => $role->role_id,
            'module_name' => 'Applicant Management',
            'permission_level' => 'View',
        ]);
        $recruiter = SystemUser::create([
            'username' => 'recruiter.band',
            'email' => 'recruiter.band@example.com',
            'password_hash' => bcrypt('secret'),
            'full_name' => 'Band Recruiter',
            'role_id' => $role->role_id,
            'status' => 'Active',
        ]);

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $above],
            $this->authHeaders($recruiter->createToken('test')->plainTextToken),
        )->assertStatus(422);

        $fresh = $applicant->fresh();
        $this->assertSame('Final Evaluation', $fresh->stage);
        $this->assertNull($fresh->offer_salary);
    }

    public function test_super_admin_may_send_a_wage_above_the_band(): void
    {
        Mail::fake();
        $applicant = $this->readyApplicant();
        $above = (float) $applicant->jobPost->position->salaryGrade->max_salary + 1000;

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $above],
            $this->authHeaders($this->superAdminToken()),
        )->assertOk();

        $this->assertEquals($above, (float) $applicant->fresh()->offer_salary);
    }

    public function test_a_failed_offer_email_does_not_store_the_wage(): void
    {
        $applicant = $this->readyApplicant();
        $min = (float) $applicant->jobPost->position->salaryGrade->min_salary;

        Mail::shouldReceive('to')->once()->andThrow(new \RuntimeException('smtp down'));

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $min],
            $this->authHeaders($this->superAdminToken()),
        )->assertStatus(500);

        $fresh = $applicant->fresh();
        $this->assertNull($fresh->offer_salary);
        $this->assertSame('Final Evaluation', $fresh->stage);
    }

    public function test_legacy_send_email_does_not_require_a_wage(): void
    {
        Mail::fake();
        $applicant = $this->readyApplicant();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/send-email",
            ['type' => 'offer'],
            $this->authHeaders($this->superAdminToken()),
        )->assertOk();

        $this->assertNull($applicant->fresh()->offer_salary);
    }
}
