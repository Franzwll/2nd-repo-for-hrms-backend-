<?php

namespace App\Http\Controllers\Dev;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\Process\Process;

/**
 * Dev-only REAL-NLP accuracy runner behind the /test-services UI.
 *
 * Executes the dataset evaluators in nlp-service/fixtures as subprocesses —
 * the same pipeline code the live Python service runs (spaCy NER, Tesseract
 * OCR, real scoring/verification), against the server-side dataset_v2 files.
 * No mocks, no canned responses: if the NLP service code regresses, the
 * numbers here move.
 *
 * Guarded like ServiceTestController: local/testing environments only.
 */
class NlpAccuracyController extends Controller
{
    private function guardEnvironment(): void
    {
        abort_unless(app()->environment(['local', 'testing']), 404);
    }

    private function nlpRoot(): string
    {
        return base_path('../nlp-service');
    }

    private function pythonBinary(): string
    {
        return (string) (config('services.dev.python') ?: env('DEV_PYTHON_BIN', 'python'));
    }

    public function run(Request $request): JsonResponse
    {
        $this->guardEnvironment();

        $validated = $request->validate([
            'checker' => ['required', 'in:extraction,screening'],
            'scope' => ['nullable', 'in:primary,variants,all'],
            'mode' => ['nullable', 'in:bundled,db,both'],
        ]);

        $checker = $validated['checker'];
        $script = $checker === 'extraction' ? 'fixtures/evaluate_dataset_v2.py' : 'fixtures/evaluate_screening_v2.py';
        $args = [$this->pythonBinary(), $script, '--json'];

        if ($checker === 'extraction') {
            $args[] = '--scope';
            $args[] = $validated['scope'] ?? 'primary';
            $timeout = ($validated['scope'] ?? 'primary') === 'primary' ? 600 : 1500;
        } else {
            $args[] = '--mode';
            $args[] = $validated['mode'] ?? 'both';
            $timeout = 900;
        }

        $process = new Process($args, $this->nlpRoot(), null, null, $timeout);
        $started = microtime(true);
        $process->run();
        $durationMs = (int) round((microtime(true) - $started) * 1000);

        $report = $this->extractJson($process->getOutput());
        if ($report === null) {
            return response()->json([
                'success' => false,
                'message' => 'NLP accuracy evaluator produced no JSON report.',
                'data' => [
                    'checker' => $checker,
                    'output_tail' => substr($process->getOutput() . "\n" . $process->getErrorOutput(), -3000),
                ],
            ], 502);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'checker' => $checker,
                'scope' => $validated['scope'] ?? null,
                'mode' => $validated['mode'] ?? null,
                'duration_ms' => $durationMs,
                'exit_code' => $process->getExitCode(),
                'report' => $report,
            ],
        ]);
    }

    private function extractJson(string $output): ?array
    {
        $decoded = json_decode(trim($output), true);
        if (is_array($decoded)) {
            return $decoded;
        }
        $start = strpos($output, '{');
        $end = strrpos($output, '}');
        if ($start === false || $end === false || $end <= $start) {
            return null;
        }
        $decoded = json_decode(substr($output, $start, $end - $start + 1), true);

        return is_array($decoded) ? $decoded : null;
    }
}
