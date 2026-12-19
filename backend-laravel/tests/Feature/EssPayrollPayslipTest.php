<?php

namespace Tests\Feature;

use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

/**
 * Guards GET /ess/my-payroll: the payslip block used to throw a 500 because the
 * Schema facade was referenced without an import, so the ESS portal silently
 * rendered zero amounts and no payslips.
 */
class EssPayrollPayslipTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_payroll_endpoint_returns_payslips_and_statutory_ids(): void
    {
        $response = $this->getJson('/api/v1/ess/my-payroll', $this->authHeaders($this->superAdminToken()));

        $response->assertOk()
            ->assertJsonPath('hero_source', 'released')
            ->assertJsonStructure([
                'employee_name',
                'statutory' => ['sss', 'philhealth', 'pagibig', 'tin'],
                'payslips' => [
                    '*' => ['id', 'period', 'gross', 'net', 'status', 'earnings', 'deductions_breakdown'],
                ],
            ]);

        $data = $response->json();

        $this->assertNotEmpty($data['employee_name']);
        $this->assertNotEmpty($data['statutory']['sss']);
        $this->assertNotEmpty($data['payslips']);
        $this->assertNotEmpty($data['payslips'][0]['earnings']);
        $this->assertNotEmpty($data['payslips'][0]['deductions_breakdown']);
        $this->assertGreaterThan(0, $data['payslips'][0]['gross']);
    }

    public function test_estimate_uses_monthly_rate_before_the_grade_minimum(): void
    {
        $user = \App\Models\SystemUser::where('email', 'bullseur@oxfordsuites.com.ph')->firstOrFail();
        $employee = \App\Models\Employee::findOrFail($user->employee_id);
        $employee->update(['monthly_rate' => 45000]);

        $headers = $this->authHeaders($this->superAdminToken());

        $response1 = $this->getJson('/api/v1/ess/my-payroll', $headers)
            ->assertOk();
        
        $this->assertEquals(45000, $response1->json('baseSalary'));

        $response2 = $this->getJson('/api/v1/ess/my-overview', $headers)
            ->assertOk();
        
        $this->assertEquals(45000, $response2->json('payroll_summary.base_salary'));
        $this->assertEquals(45000, $response2->json('employee.monthly_rate'));

        $employee->update(['monthly_rate' => null]);

        $response3 = $this->getJson('/api/v1/ess/my-payroll', $this->authHeaders($this->superAdminToken()))
            ->assertOk();
        
        $this->assertNotEquals(45000, $response3->json('baseSalary'));
    }
}
