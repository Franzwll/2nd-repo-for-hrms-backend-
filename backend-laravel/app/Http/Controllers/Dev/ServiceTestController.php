<?php

namespace App\Http\Controllers\Dev;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

/**
 * Dev-only service tester API behind the /test-services UI page.
 *
 * Every action 404s unless the app runs in local/testing — that env guard
 * is the security boundary (same exposure class as the unauthenticated
 * Python debug consoles). The service_key is resolved only against the
 * fixed catalog below (built from app/Services on disk) — request input
 * never becomes a path or a shell argument.
 */
class ServiceTestController extends Controller
{
    /** Tester files that do not follow the tests/Unit/Services/{Name}Test.php convention. */
    private const TESTER_EXCEPTIONS = [
        'AiUsageTracker' => ['tests/Unit/AiUsageTrackerTest.php'],
        'ApplicantRecognitionService' => ['tests/Unit/ApplicantRecognitionServiceTest.php'],
        'GeminiChatService' => ['tests/Unit/GeminiChatServiceTest.php'],
        'JobContentGenerator' => ['tests/Unit/JobContentGeneratorTest.php'],
    ];

    /** Integration contracts + mocks share one tester (mirrors ServicesCoverageTest). */
    private const INTEGRATION_TESTER = 'tests/Unit/Services/IntegrationProvidersTest.php';

    private function guardEnvironment(): void
    {
        abort_unless(app()->environment(['local', 'testing']), 404);
    }

    /** @return list<array{key:string,label:string,service_file:string,tester_files:list<string>}> */
    public function catalog(): array
    {
        $servicesDir = base_path('app/Services');
        $entries = [];

        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($servicesDir));
        foreach ($it as $file) {
            if (! $file->isFile() || $file->getExtension() !== 'php') {
                continue;
            }
            $relative = str_replace('\\', '/', substr($file->getPathname(), strlen($servicesDir) + 1));
            $base = pathinfo($file->getFilename(), PATHINFO_FILENAME);

            $entries[] = [
                'key' => Str::kebab($base),
                'label' => $base,
                'service_file' => 'app/Services/' . $relative,
                'tester_files' => $this->testerFilesFor($base, $relative),
            ];
        }

        usort($entries, fn ($a, $b) => strcmp($a['label'], $b['label']));

        return $entries;
    }

    private function testerFilesFor(string $base, string $relative): array
    {
        if (str_starts_with($relative, 'Integration/')) {
            return [self::INTEGRATION_TESTER];
        }
        if (isset(self::TESTER_EXCEPTIONS[$base])) {
            return self::TESTER_EXCEPTIONS[$base];
        }
        $convention = "tests/Unit/Services/{$base}Test.php";

        return file_exists(base_path($convention)) ? [$convention] : [];
    }

    public function index(): JsonResponse
    {
        $this->guardEnvironment();

        return response()->json([
            'success' => true,
            'data' => [
                'services' => $this->catalog(),
                'environment' => app()->environment(),
            ],
        ]);
    }

    public function run(string $key): JsonResponse
    {
        $this->guardEnvironment();

        $entry = collect($this->catalog())->firstWhere('key', $key);
        abort_if($entry === null || ($entry['tester_files'] ?? []) === [], 404);

        $junit = tempnam(sys_get_temp_dir(), 'svc-test-') . '.xml';
        $phpunit = base_path('vendor/bin/phpunit');

        $process = new Process(
            [PHP_BINARY ?: 'php', $phpunit, '--log-junit', $junit, ...$entry['tester_files']],
            base_path(),
            null,
            null,
            300,
        );
        $started = microtime(true);
        $process->run();
        $durationMs = (int) round((microtime(true) - $started) * 1000);

        try {
            $report = $this->parseJunit($junit, $entry, $durationMs);
        } finally {
            @unlink($junit);
        }

        if ($report === null) {
            return response()->json([
                'success' => false,
                'message' => 'Test runner produced no report.',
                'data' => [
                    'key' => $entry['key'],
                    'output_tail' => substr($process->getOutput() . $process->getErrorOutput(), -2000),
                ],
            ], 502);
        }

        return response()->json(['success' => true, 'data' => $report]);
    }

    private function parseJunit(string $junitPath, array $entry, int $durationMs): ?array
    {
        if (! is_file($junitPath)) {
            return null;
        }
        $xml = simplexml_load_file($junitPath);
        if ($xml === false) {
            return null;
        }

        $tests = [];
        $passed = $failed = $skipped = 0;
        foreach ($xml->xpath('//testcase') ?: [] as $case) {
            $name = (string) ($case['name'] ?? 'test');
            $class = (string) ($case['class'] ?? '');
            $status = 'passed';
            $message = null;
            if ($case->failure) {
                $status = 'failed';
                $message = trim((string) ($case->failure['message'] ?? '')) ?: trim((string) $case->failure);
                $failed++;
            } elseif ($case->error) {
                $status = 'error';
                $message = trim((string) ($case->error['message'] ?? '')) ?: trim((string) $case->error);
                $errorCount = true;
                $failed++;
            } elseif ($case->skipped) {
                $status = 'skipped';
                $skipped++;
            } else {
                $passed++;
            }
            $tests[] = [
                'name' => trim(($class !== '' ? preg_replace('/^Tests\\\\/', '', $class) . '::' : '') . $name),
                'status' => $status,
                'duration_ms' => (int) round(((float) ($case['time'] ?? 0)) * 1000),
                'message' => $message !== null && $message !== '' ? Str::limit($message, 500) : null,
            ];
        }

        $total = count($tests);
        $counted = $total - $skipped;

        return [
            'key' => $entry['key'],
            'label' => $entry['label'],
            'tester_files' => $entry['tester_files'],
            'accuracy' => $counted > 0 ? round($passed / $counted * 100, 1) : 0.0,
            'passed' => $passed,
            'failed' => $failed,
            'skipped' => $skipped,
            'total' => $total,
            'duration_ms' => $durationMs,
            'tests' => $tests,
        ];
    }
}
