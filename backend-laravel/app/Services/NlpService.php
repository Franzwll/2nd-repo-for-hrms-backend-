<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class NlpService
{
    protected string $baseUrl;

    public function __construct()
    {
        $this->baseUrl = config('services.nlp.url', env('NLP_SERVICE_URL', 'http://127.0.0.1:8001'));
    }

    /**
     * Send resume file / text to the Python NLP service for OCR, NER extraction, and scoring.
     */
    public function screenResume(string $filePath, ?string $jobRequirements = null): ?array
    {
        try {
            $response = Http::timeout(30)
                ->attach('file', file_get_contents($filePath), basename($filePath))
                ->post("{$this->baseUrl}/screening/score", [
                    'requirements' => $jobRequirements,
                ]);

            if ($response->successful()) {
                return $response->json();
            }

            Log::warning("NLP screening service returned status {$response->status()}", [
                'response' => $response->body(),
            ]);
        } catch (\Throwable $e) {
            Log::error("Failed to connect to NLP screening service: " . $e->getMessage());
        }

        return null;
    }

    /**
     * Lightweight extraction pass (text extraction + NER profile only - no
     * matching/classification). Powers the Add Applicant wizard's
     * "auto-fill contact fields from resume" behavior.
     * Returns ['ok' => bool, 'data' => ?array, 'error' => ?string].
     */
    public function extractResume(string $filePath, string $originalName): array
    {
        if (!is_file($filePath)) {
            return ['ok' => false, 'data' => null, 'error' => "Resume file not found at {$filePath}"];
        }

        try {
            $response = Http::timeout(30)
                ->attach('file', file_get_contents($filePath), $originalName)
                ->post("{$this->baseUrl}/extract-resume");

            if ($response->successful()) {
                return ['ok' => true, 'data' => $response->json(), 'error' => null];
            }

            Log::warning("NLP extract service returned status {$response->status()}", [
                'response' => Str::limit($response->body(), 500),
            ]);
            return ['ok' => false, 'data' => $response->json(), 'error' => "NLP service returned status {$response->status()}"];
        } catch (\Throwable $e) {
            Log::error("Failed to connect to NLP extract service: " . $e->getMessage());
            return ['ok' => false, 'data' => null, 'error' => $e->getMessage()];
        }
    }

    /**
     * Generic handbook / learning-material extraction (PDF / DOCX / TXT /
     * image OCR). Unlike extractResume() this returns the raw text plus page
     * count so the LMS quiz generator can ground its questions in the source
     * handbook. Mirrors extractResume().
     * Returns ['ok' => bool, 'data' => ?array, 'error' => ?string].
     */
    public function extractDocumentText(string $filePath, string $originalName, int $timeoutSeconds = 120): array
    {
        if (!is_file($filePath)) {
            return ['ok' => false, 'data' => null, 'error' => "Document file not found at {$filePath}"];
        }

        try {
            $response = Http::timeout($timeoutSeconds)
                ->attach('file', file_get_contents($filePath), $originalName)
                ->post("{$this->baseUrl}/extract-document");

            if ($response->successful()) {
                return ['ok' => true, 'data' => $response->json(), 'error' => null];
            }

            $body = $response->json();
            $detail = is_array($body) ? ($body['detail'] ?? $response->body()) : $response->body();

            return [
                'ok' => false,
                'data' => $body,
                'error' => "NLP service returned HTTP {$response->status()}: "
                    . (is_string($detail) ? mb_substr($detail, 0, 500) : json_encode($detail)),
            ];
        } catch (\Throwable $e) {
            Log::error("Failed to connect to NLP document extraction service: " . $e->getMessage());

            return [
                'ok' => false,
                'data' => null,
                'error' => 'Could not reach the NLP document service: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Full screening call with structured role requirements and alternative open jobs.
     * Returns ['ok' => bool, 'data' => ?array, 'error' => ?string] so callers never fail silently.
     *
     * $screeningSettings optionally carries the HR-configurable scoring
     * configuration persisted from the Screening Setup dialog:
     * {weights: {skills, experience, education, certifications},
     *  passing_score: 0-100, required_skills_coverage_min: 0-1}.
     */
    public function screenResumeStructured(
        string $filePath,
        string $originalName,
        array $requirements,
        array $openJobs = [],
        int $timeoutSeconds = 120,
        ?array $referenceData = null,
        ?array $screeningSettings = null,
        ?array $documentVerifications = null
    ): array {
        if (!is_file($filePath)) {
            return ['ok' => false, 'data' => null, 'error' => "Resume file not found at {$filePath}"];
        }

        try {
            $payload = [
                'requirements' => json_encode($requirements),
                'open_jobs' => json_encode(array_values($openJobs)),
            ];
            // DB-managed reference data (skills/roles/certifications + aliases);
            // the NLP service falls back to its bundled seed JSON when absent.
            if ($referenceData) {
                $payload['reference_data'] = json_encode($referenceData);
            }
            // HR-configurable weights / thresholds from the Screening Setup.
            if ($screeningSettings) {
                $payload['screening_settings'] = json_encode($screeningSettings);
            }
            // Already-verified supporting documents (COE / Certificate /
            // Credential). The NLP service blends their evidence into the
            // ranking score so the percentage and status reflect both the
            // resume screening and the verification of its claims.
            if ($documentVerifications) {
                $payload['document_verifications'] = json_encode(array_values($documentVerifications));
            }

            $response = Http::timeout($timeoutSeconds)
                ->attach('file', file_get_contents($filePath), $originalName)
                ->post("{$this->baseUrl}/screening/score", $payload);

            if ($response->successful()) {
                return ['ok' => true, 'data' => $response->json(), 'error' => null];
            }

            $body = $response->json();
            $detail = is_array($body) ? ($body['detail'] ?? $response->body()) : $response->body();

            return [
                'ok' => false,
                'data' => $body,
                'error' => "NLP service returned HTTP {$response->status()}: "
                    . (is_string($detail) ? mb_substr($detail, 0, 500) : json_encode($detail)),
            ];
        } catch (\Throwable $e) {
            Log::error("Failed to connect to NLP screening service: " . $e->getMessage());

            return [
                'ok' => false,
                'data' => null,
                'error' => 'Could not reach the NLP screening service: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Re-runs ONLY the classification stage on the applicant's STORED screening
     * data (profile_json + validation_json) together with the current
     * supporting-document evidence. Called after a document is uploaded,
     * re-verified or deleted so the ranking percentage, rank order and official
     * status stay in sync WITHOUT re-uploading or re-OCR-ing the resume.
     * Returns ['ok' => bool, 'data' => ?array, 'error' => ?string].
     */
    public function reclassifyScreening(array $payload, int $timeoutSeconds = 30): array
    {
        try {
            $response = Http::timeout($timeoutSeconds)
                ->post("{$this->baseUrl}/screening/reclassify", $payload);

            if ($response->successful()) {
                return ['ok' => true, 'data' => $response->json(), 'error' => null];
            }

            $body = $response->json();
            $detail = is_array($body) ? ($body['detail'] ?? $response->body()) : $response->body();

            return [
                'ok' => false,
                'data' => $body,
                'error' => "NLP service returned HTTP {$response->status()}: "
                    . (is_string($detail) ? mb_substr($detail, 0, 500) : json_encode($detail)),
            ];
        } catch (\Throwable $e) {
            Log::error("Failed to reach the NLP reclassification service: " . $e->getMessage());

            return [
                'ok' => false,
                'data' => null,
                'error' => 'Could not reach the NLP screening service: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Supporting-document verification: sends the uploaded document (COE /
     * Certificate / Credential) plus the applicant's resume profile to the
     * NLP service, which extracts the document's claims and compares them
     * field-by-field against the resume.
     * Returns ['ok' => bool, 'data' => ?array, 'error' => ?string] so callers never fail silently.
     */
    public function verifySupportingDocument(
        string $filePath,
        string $originalName,
        string $docType,
        array $resumeProfile,
        ?array $referenceData = null,
        int $timeoutSeconds = 60
    ): array {
        if (!is_file($filePath)) {
            return ['ok' => false, 'data' => null, 'error' => "Document file not found at {$filePath}"];
        }

        try {
            $payload = [
                'doc_type'       => $docType,
                'resume_profile' => json_encode($resumeProfile),
            ];
            // DB-managed reference data (skills/roles/certifications + aliases);
            // the NLP service falls back to its bundled seed JSON when absent.
            if ($referenceData) {
                $payload['reference_data'] = json_encode($referenceData);
            }

            $response = Http::timeout($timeoutSeconds)
                ->attach('file', file_get_contents($filePath), $originalName)
                ->post("{$this->baseUrl}/verification/supporting-document", $payload);

            if ($response->successful()) {
                return ['ok' => true, 'data' => $response->json(), 'error' => null];
            }

            $body = $response->json();
            $detail = is_array($body) ? ($body['detail'] ?? $response->body()) : $response->body();

            return [
                'ok' => false,
                'data' => $body,
                'error' => "NLP service returned HTTP {$response->status()}: "
                    . (is_string($detail) ? mb_substr($detail, 0, 500) : json_encode($detail)),
            ];
        } catch (\Throwable $e) {
            Log::error("Failed to connect to NLP document verification service: " . $e->getMessage());

            return [
                'ok' => false,
                'data' => null,
                'error' => 'Could not reach the NLP document verification service: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Content-based single-dropzone classifier: predicts
     * Resume | COE | Certificate | Credential | Others from CONTENT.
     * $isFirst marks the first upload (expected resume slot): a small +2
     * resume prior that never overrules strong document phrasing.
     * Returns ['ok' => bool, 'data' => ?array, 'error' => ?string].
     */
    public function classifyDocument(string $filePath, string $originalName, bool $isFirst = false, int $timeoutSeconds = 60): array
    {
        if (!is_file($filePath)) {
            return ['ok' => false, 'data' => null, 'error' => "Document file not found at {$filePath}"];
        }

        try {
            $response = Http::timeout($timeoutSeconds)
                ->attach('file', file_get_contents($filePath), $originalName)
                ->post("{$this->baseUrl}/classify-document", [
                    'is_first' => $isFirst ? 'true' : 'false',
                ]);

            if ($response->successful()) {
                return ['ok' => true, 'data' => $response->json(), 'error' => null];
            }

            return ['ok' => false, 'data' => $response->json(), 'error' => "NLP service returned status {$response->status()}"];
        } catch (\Throwable $e) {
            Log::error("Failed to connect to NLP classify service: " . $e->getMessage());

            return ['ok' => false, 'data' => null, 'error' => 'Could not reach the NLP document classifier: ' . $e->getMessage()];
        }
    }

    /**
     * Liveness probe used by the frontend to warn before running screening offline.
     */
    public function healthy(): bool
    {
        try {
            return (bool) Http::timeout(5)->get("{$this->baseUrl}/health")->successful();
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Full service status — weights, thresholds and loaded model info from
     * the NLP /health endpoint. Returns null when the service is unreachable.
     */
    public function healthDetails(): ?array
    {
        try {
            $response = Http::timeout(5)->get("{$this->baseUrl}/health");
            if (! $response->successful()) {
                return null;
            }

            return $response->json();
        } catch (\Throwable) {
            return null;
        }
    }
}
