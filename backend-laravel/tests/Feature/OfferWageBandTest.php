<?php

namespace Tests\Feature;

use App\Models\SystemUser;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\ApplicantManagement\Services\OfferWageBand;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferWageBandTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicantFor(JobPost $post): Applicant
    {
        return Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => $post->job_post_id,
            'name' => 'Band Wage',
            'email' => 'band.wage.' . $post->job_post_id . '@example.com',
            'status' => 'fit',
            'stage' => 'Final Evaluation',
        ]);
    }

    public function test_band_comes_from_the_position_salary_grade(): void
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $grade = $post->position->salaryGrade;
        $applicant = $this->applicantFor($post);

        $band = OfferWageBand::forApplicant($applicant);

        $this->assertSame((float) $grade->min_salary, $band['min']);
        $this->assertSame((float) $grade->max_salary, $band['max']);
        $this->assertNull(OfferWageBand::violation($applicant, (float) $grade->min_salary, null));
        $this->assertNotNull(OfferWageBand::violation($applicant, (float) $grade->max_salary + 1, null));
    }

    public function test_band_falls_back_to_the_job_post_when_the_position_has_no_grade(): void
    {
        $post = JobPost::with('position')->whereNotNull('position_id')->firstOrFail();
        $post->position->update(['salary_grade_id' => null]);
        $post->update(['salary_min' => 18000, 'salary_max' => 22000]);
        $applicant = $this->applicantFor($post->fresh());

        $this->assertSame(['min' => 18000.0, 'max' => 22000.0], OfferWageBand::forApplicant($applicant));
    }

    public function test_missing_band_never_blocks(): void
    {
        $post = JobPost::with('position')->whereNotNull('position_id')->firstOrFail();
        $post->position->update(['salary_grade_id' => null]);
        $post->update(['salary_min' => null, 'salary_max' => null]);
        $applicant = $this->applicantFor($post->fresh());

        $this->assertNull(OfferWageBand::forApplicant($applicant));
        $this->assertNull(OfferWageBand::violation($applicant, 99999, null));
    }

    public function test_for_another_position_uses_the_recommended_post(): void
    {
        $posts = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->take(2)->get();
        $this->assertCount(2, $posts);
        $applied = $posts[0];
        $recommended = $posts[1];
        $recommended->position->update(['salary_grade_id' => null]);
        $recommended->update(['salary_min' => 41000, 'salary_max' => 46000]);
        $applicant = $this->applicantFor($applied);

        FinalEvaluation::create([
            'applicant_id' => $applicant->applicant_id,
            'evaluation_date' => now()->toDateString(),
            'recommendation' => 'For Another Position',
            'recommended_job_post_id' => $recommended->job_post_id,
            'overall_score' => 80,
            'score_breakdown_json' => [],
        ]);

        $band = OfferWageBand::forApplicant($applicant->fresh());

        $this->assertSame(['min' => 41000.0, 'max' => 46000.0], $band);
    }

    public function test_admin_may_go_outside_the_band(): void
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        $applicant = $this->applicantFor($post);
        $admin = SystemUser::whereHas('role', fn ($q) => $q->where('role_name', 'Admin'))->firstOrFail();

        $this->assertNull(OfferWageBand::violation(
            $applicant,
            (float) $post->position->salaryGrade->max_salary + 5000,
            $admin,
        ));
    }
}
