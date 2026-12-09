<?php

namespace Tests\Feature;

use App\Models\Position;
use Modules\ApplicantManagement\Services\FinalInterviewRequirement;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewRequirementTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_position_flag_copies_down_to_job_posts(): void
    {
        $token = $this->loginViaOtp();
        $position = Position::query()->firstOrFail();

        $this->putJson("/api/v1/positions/{$position->position_id}", [
            'position_code'           => $position->position_code,
            'title'                   => $position->title,
            'department_id'           => $position->department_id,
            'salary_grade_id'         => $position->salary_grade_id,
            'level'                   => $position->level,
            'headcount'               => $position->headcount,
            'requires_final_interview' => true,
        ], $this->authHeaders($token))->assertOk();

        $this->assertDatabaseHas('positions', [
            'position_id' => $position->position_id,
            'requires_final_interview' => 1,
        ]);
        $this->assertSame(0, JobPost::where('position_id', $position->position_id)
            ->where('requires_final_interview', false)->count());
    }

    public function test_requirement_reads_position_flag(): void
    {
        $post = JobPost::query()->firstOrFail();
        $post->position->update(['requires_final_interview' => true]);

        $this->assertTrue(FinalInterviewRequirement::required(
            $post->fresh(), $post->title, $post->position
        ));
    }

    public function test_requirement_defaults_false(): void
    {
        $post = JobPost::query()->firstOrFail();
        $post->position->update(['requires_final_interview' => false]);

        $this->assertFalse(FinalInterviewRequirement::required(
            $post->fresh(), $post->title, $post->position
        ));
    }
}
