<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\OfferNegotiation;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferWageSchemaTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_wage_columns_exist_and_are_nullable(): void
    {
        $this->assertTrue(Schema::hasColumn('applicants', 'offer_salary'));
        $this->assertTrue(Schema::hasColumn('new_hires', 'offer_salary'));
        $this->assertTrue(Schema::hasColumn('employees', 'monthly_rate'));
        $this->assertNull(DB::selectOne("SHOW COLUMNS FROM applicants LIKE 'offer_salary'")->Default);
    }

    public function test_negotiation_status_check_and_unique_round(): void
    {
        $create = DB::selectOne('SHOW CREATE TABLE offer_negotiations')->{'Create Table'};
        $this->assertStringContainsString("'Pending'", $create);
        $this->assertStringContainsString("'Withdrawn'", $create);

        $jobPost = JobPost::query()->firstOrFail();
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id' => $jobPost->job_post_id,
            'name' => 'Schema Wage',
            'email' => 'schema.wage@example.com',
            'status' => 'fit',
            'stage' => 'Offer',
        ]);

        OfferNegotiation::create([
            'applicant_id' => $applicant->applicant_id,
            'round' => 1,
            'amount' => 25000,
            'status' => 'Pending',
        ]);

        $this->expectException(\Illuminate\Database\QueryException::class);
        OfferNegotiation::create([
            'applicant_id' => $applicant->applicant_id,
            'round' => 1,
            'amount' => 26000,
            'status' => 'Pending',
        ]);
    }
}
