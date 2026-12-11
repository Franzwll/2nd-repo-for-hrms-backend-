<?php
namespace Tests\Unit\Services;
use Tests\TestCase;
/**
 * Every file under app/Services must have a tester. Add the new service here
 * (and its test) or this test fails — by design.
 */
class ServicesCoverageTest extends TestCase
{
    /** @var array<string,string> service file (relative to app/Services) => tester file */
    private const MANIFEST = [
        'AiUsageTracker.php' => 'tests/Unit/AiUsageTrackerTest.php',
        'ApplicantRecognitionService.php' => 'tests/Unit/ApplicantRecognitionServiceTest.php',
        'AssessmentQuestionGenerator.php' => 'tests/Unit/Services/AssessmentQuestionGeneratorTest.php',
        'AssessmentQuestionSelector.php' => 'tests/Unit/Services/AssessmentQuestionSelectorTest.php',
        'AuditLogger.php' => 'tests/Unit/Services/AuditLoggerTest.php',
        'ChatbotEngine.php' => 'tests/Unit/Services/ChatbotEngineTest.php',
        'DuplicateApplicationService.php' => 'tests/Unit/Services/DuplicateApplicationServiceTest.php',
        'GeminiChatService.php' => 'tests/Unit/GeminiChatServiceTest.php',
        'HandbookTextCleaner.php' => 'tests/Unit/Services/HandbookTextCleanerTest.php',
        'Hr3MockService.php' => 'tests/Unit/Services/Hr3MockServiceTest.php',
        'JobContentGenerator.php' => 'tests/Unit/JobContentGeneratorTest.php',
        'LearningAutoAssigner.php' => 'tests/Unit/Services/LearningAutoAssignerTest.php',
        'LmsQuizGenerator.php' => 'tests/Unit/Services/LmsQuizGeneratorTest.php',
        'LoginService.php' => 'tests/Unit/Services/LoginServiceTest.php',
        'NlpService.php' => 'tests/Unit/Services/NlpServiceTest.php',
        'NotificationRules.php' => 'tests/Unit/Services/NotificationRulesTest.php',
        'NotificationService.php' => 'tests/Unit/Services/NotificationServiceTest.php',
        'Notifier.php' => 'tests/Unit/Services/NotifierTest.php',
        'OtpService.php' => 'tests/Unit/Services/OtpServiceTest.php',
        'PosterTextMetrics.php' => 'tests/Unit/Services/PosterTextMetricsTest.php',
        'ResumeStorage.php' => 'tests/Unit/Services/ResumeStorageTest.php',
        'RoleSessionPolicy.php' => 'tests/Unit/Services/RoleSessionPolicyTest.php',
        'SecurityPolicy.php' => 'tests/Unit/Services/SecurityPolicyTest.php',
        'TotpService.php' => 'tests/Unit/Services/TotpServiceTest.php',
        'TurnstileService.php' => 'tests/Unit/Services/TurnstileServiceTest.php',
        'ZoomMeetingService.php' => 'tests/Unit/Services/ZoomMeetingServiceTest.php',
        'Integration/Contracts/AttendanceProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Contracts/DocumentArchiveProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Contracts/LearningProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Contracts/PayrollProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Mocks/MockAttendanceProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Mocks/MockDocumentArchiveProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Mocks/MockLearningProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
        'Integration/Mocks/MockPayrollProvider.php' => 'tests/Unit/Services/IntegrationProvidersTest.php',
    ];

    public function test_every_service_file_has_a_tester_and_loadable_class(): void
    {
        $servicesDir = dirname(__DIR__, 3) . '/app/Services';
        $onDisk = [];
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($servicesDir));
        foreach ($it as $file) {
            if ($file->isFile() && $file->getExtension() === 'php') {
                $onDisk[] = str_replace('\\', '/', substr($file->getPathname(), strlen($servicesDir) + 1));
            }
        }
        sort($onDisk);
        $manifestKeys = array_keys(self::MANIFEST);
        sort($manifestKeys);
        $this->assertSame($manifestKeys, $onDisk, 'Manifest out of sync with app/Services — add a tester for the new/removed service.');
        $laravelRoot = dirname(__DIR__, 3);
        foreach (self::MANIFEST as $serviceFile => $tester) {
            $this->assertFileExists($laravelRoot . '/' . $tester, "{$serviceFile} tester missing: {$tester}");
            $code = file_get_contents($servicesDir . '/' . $serviceFile);
            $this->assertMatchesRegularExpression('/namespace\s+([^;]+);/', $code);
            preg_match('/namespace\s+([^;]+);/', $code, $ns);
            $this->assertMatchesRegularExpression('/(?:class|interface|trait)\s+(\w+)/', $code);
            preg_match('/(?:class|interface|trait)\s+(\w+)/', $code, $name);
            $fqcn = trim($ns[1]) . '\\' . $name[1];
            $this->assertTrue(class_exists($fqcn) || interface_exists($fqcn), "{$fqcn} ({$serviceFile}) not loadable");
        }
    }
}
