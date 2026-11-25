<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\Position;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\FinalEvaluation;
use Modules\NewHireOnboarding\Models\NewHire;
use Modules\NewHireOnboarding\Services\NewHireIntakeService;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class OfferWageHandoffTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function applicantWithAcceptedOffer(float $offeredWage): Applicant
    {
        $post = JobPost::with('position.salaryGrade')->whereHas('position.salaryGrade')->firstOrFail();
        
        $applicant = Applicant::create([
            'applicant_code' => Applicant::generateCode(),
            'job_post_id'    => $post->job_post_id,
            'name'           => 'Wage Handoff',
            'email'          => 'wage.handoff@example.com',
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

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer",
            ['salary' => $offeredWage],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        $this->postJson(
            "/api/v1/applicants/{$applicant->applicant_id}/offer/response",
            [
                'response' => 'accepted',
                'start_date' => now()->addWeek()->toDateString(),
                'channel' => 'Email',
            ],
            $this->authHeaders($this->superAdminToken())
        )->assertOk();

        return $applicant->fresh();
    }

    public function test_accepted_offer_creates_new_hire_with_wage(): void
    {
        $wage = 28000;
        $applicant = $this->applicantWithAcceptedOffer($wage);

        $newHire = NewHire::where('applicant_id', $applicant->applicant_id)->first();
        
        $this->assertNotNull($newHire);
        $this->assertEquals($wage, (float) $newHire->offer_salary);
    }

    public function test_filing_applicant_again_keeps_existing_wage(): void
    {
        $wage = 29000;
        $applicant = $this->applicantWithAcceptedOffer($wage);

        $newHire = NewHireIntakeService::fileApplicant($applicant->applicant_id);

        $this->assertEquals($wage, (float) $newHire->offer_salary);
    }

    public function test_null_new_hire_wage_is_filled_from_applicant(): void
    {
        $wage = 30000;
        $applicant = $this->applicantWithAcceptedOffer($wage);

        $newHire = NewHire::where('applicant_id', $applicant->applicant_id)->first();
        $newHire->update(['offer_salary' => null]);

        $updated = NewHireIntakeService::fileApplicant($applicant->applicant_id);

        $this->assertEquals($wage, (float) $updated->offer_salary);
    }

    public function test_promoting_to_probationary_sets_monthly_rate_and_grade(): void
    {
        $wage = 31000;
        $applicant = $this->applicantWithAcceptedOffer($wage);

        $newHire = NewHire::where('applicant_id', $applicant->applicant_id)->first();
        $position = Position::find($newHire->position_id);

        $employee = NewHireIntakeService::ensureEmployeeRecord($newHire);

        $this->assertEquals($wage, (float) $employee->monthly_rate);
        $this->assertEquals($position->salary_grade_id, $employee->salary_grade_id);
    }

    public function test_existing_employee_with_rate_keeps_it(): void
    {
        $wage = 32000;
        $applicant = $this->applicantWithAcceptedOffer($wage);

        $newHire = NewHire::where('applicant_id', $applicant->applicant_id)->first();
        
        $employee = Employee::create([
            'employee_code' => 'EMP-EXISTING-' . now()->timestamp,
            'email' => $applicant->email,
            'first_name' => $applicant->name,
            'last_name' => 'Test',
            'position_id' => $newHire->position_id,
            'department_id' => $newHire->department_id,
            'employment_type' => 'Probationary',
            'date_hired' => now(),
            'monthly_rate' => 35000,
            'salary_grade_id' => 1,
            'status' => 'Active',
        ]);

        $result = NewHireIntakeService::ensureEmployeeRecord($newHire);

        $this->assertEquals($employee->employee_id, $result->employee_id);
        $this->assertEquals(35000, (float) $result->fresh()->monthly_rate);
        $this->assertEquals(1, $result->fresh()->salary_grade_id);
    }

    public function test_existing_employee_with_null_rate_gets_filled(): void
    {
        $wage = 33000;
        $applicant = $this->applicantWithAcceptedOffer($wage);

        $newHire = NewHire::where('applicant_id', $applicant->applicant_id)->first();
        $position = Position::find($newHire->position_id);
        
        $employee = Employee::create([
            'employee_code' => 'EMP-NULL-' . now()->timestamp,
            'email' => $applicant->email,
            'first_name' => $applicant->name,
            'last_name' => 'Test',
            'position_id' => $newHire->position_id,
            'department_id' => $newHire->department_id,
            'employment_type' => 'Probationary',
            'date_hired' => now(),
            'monthly_rate' => null,
            'salary_grade_id' => null,
            'status' => 'Active',
        ]);

        $result = NewHireIntakeService::ensureEmployeeRecord($newHire);

        $this->assertEquals($employee->employee_id, $result->employee_id);
        $this->assertEquals($wage, (float) $result->fresh()->monthly_rate);
        $this->assertEquals($position->salary_grade_id, $result->fresh()->salary_grade_id);
    }
}
