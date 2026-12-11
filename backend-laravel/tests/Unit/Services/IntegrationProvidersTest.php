<?php
namespace Tests\Unit\Services;
use App\Services\Integration\Contracts\AttendanceProvider;
use App\Services\Integration\Contracts\DocumentArchiveProvider;
use App\Services\Integration\Contracts\LearningProvider;
use App\Services\Integration\Contracts\PayrollProvider;
use App\Services\Integration\Mocks\MockAttendanceProvider;
use App\Services\Integration\Mocks\MockDocumentArchiveProvider;
use App\Services\Integration\Mocks\MockLearningProvider;
use App\Services\Integration\Mocks\MockPayrollProvider;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class IntegrationProvidersTest extends TestCase
{
    use RefreshesSeededDatabase;
    public function test_mocks_implement_their_contracts(): void
    {
        $this->assertInstanceOf(AttendanceProvider::class, new MockAttendanceProvider());
        $this->assertInstanceOf(DocumentArchiveProvider::class, new MockDocumentArchiveProvider());
        $this->assertInstanceOf(LearningProvider::class, new MockLearningProvider());
        $this->assertInstanceOf(PayrollProvider::class, new MockPayrollProvider());
    }
    public function test_unknown_employee_returns_empty_collections(): void
    {
        $attendance = new MockAttendanceProvider();
        $this->assertSame([], $attendance->attendanceFor(999999999));
        $this->assertSame([], $attendance->scheduleFor(999999999));
        $this->assertSame([], $attendance->leaveBalancesFor(999999999));
        $this->assertSame([], (new MockDocumentArchiveProvider())->archivedDocumentsFor(999999999));
        $this->assertSame([], (new MockLearningProvider())->learningFor(999999999));
        $payroll = new MockPayrollProvider();
        $this->assertSame([], $payroll->payslipsFor(999999999));
        $this->assertSame([], $payroll->benefitsFor(999999999));
    }
}
