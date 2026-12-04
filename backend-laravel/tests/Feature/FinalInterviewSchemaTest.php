<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class FinalInterviewSchemaTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_round_columns_default_to_initial(): void
    {
        $this->assertTrue(Schema::hasColumn('interviews', 'round'));
        $this->assertTrue(Schema::hasColumn('applicant_evaluations', 'round'));
        $this->assertSame('Initial', DB::selectOne("SHOW COLUMNS FROM interviews LIKE 'round'")->Default);
        $this->assertSame(0, DB::table('applicant_evaluations')
            ->where('eval_type', 'interview_assessment')->whereNull('round')->count());
    }

    public function test_position_and_job_post_flags_exist(): void
    {
        $this->assertTrue(Schema::hasColumn('positions', 'requires_final_interview'));
        $this->assertTrue(Schema::hasColumn('job_posts', 'requires_final_interview'));
    }

    public function test_stage_check_accepts_final_interview(): void
    {
        $create = DB::selectOne('SHOW CREATE TABLE applicants')->{'Create Table'};
        $this->assertStringContainsString("'Final Interview'", $create);
    }
}
