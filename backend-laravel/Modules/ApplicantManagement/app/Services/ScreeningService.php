<?php

namespace Modules\ApplicantManagement\Services;

use App\Services\NlpService;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Modules\ApplicantManagement\Http\Controllers\ScreeningReferenceController;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantScreeningEntity;
use Modules\ApplicantManagement\Models\ApplicantScreeningScore;
use Modules\ApplicantManagement\Models\ApplicantScreening;
use Modules\RecruitmentManagement\Models\JobPost;

class ScreeningService
{
    /**
     * Official screening result -> applicants.status mapping.
     * The four official statuses are stored in the existing status CHECK domain.
     */
    public const STATUS_MAP = [
        'PERFECT_FOR_THE_JOB' => 'fit',
        'INVALID_CREDENTIAL' => 'credential',
        'FIT_FOR_OTHER_JOB' => 'other-role',
        'NOT_FITTED_TO_JOB' => 'not-fit',
    ];

    public const OFFICIAL_LABELS = [
        'fit' => 'Perfect for the Job',
        'credential' => 'Invalid Credential',
        'other-role' => 'Fit for Other Job',
        'not-fit' => 'Not Fitted to Job',
    ];

    /**
     * Wall-clock budget for one synchronous screening request.
     *
     * Screening fans out into several slow NLP calls (OCR + NER for the
     * resume, one comparison per supporting document, then a reclassify).
     * On Windows PHP counts time spent waiting on those outbound HTTP calls
     * toward max_execution_time, so the default 30-60s limit fatals inside
     * Guzzle's CurlHandler before the NLP service can answer. Raising the
     * limit here keeps every screening entry point (preview, save, update,
     * recompute, landing apply) on the same 300s budget.
     */
    public const REQUEST_TIME_LIMIT_SECONDS = 300;

    /** Kept back after the last NLP call for DB writes + the HTTP response. */
    private const REQUEST_RESPONSE_RESERVE_SECONDS = 15;

    /** Per-call ceilings so one slow step cannot consume the whole budget. */
    private const NLP_SCORE_TIMEOUT_SECONDS = 120;
    private const NLP_DOCUMENT_TIMEOUT_SECONDS = 60;
    private const NLP_RECLASSIFY_TIMEOUT_SECONDS = 30;

    /**
     * Raise PHP's execution limit for the current request. Safe to call
     * repeatedly; when a deadline is threaded through several service calls
     * only the outermost call should raise it.
     */
    public static function raiseTimeLimit(int $seconds = self::REQUEST_TIME_LIMIT_SECONDS): void
    {
        if (function_exists('set_time_limit')) {
            @set_time_limit($seconds);
        }
    }

    /**
     * Deadline for the NLP work of the current request, leaving room for
     * persistence and the response. Call right after raiseTimeLimit().
     */
    public static function requestDeadline(): float
    {
        return microtime(true)
            + self::REQUEST_TIME_LIMIT_SECONDS
            - self::REQUEST_RESPONSE_RESERVE_SECONDS;
    }

    /**
     * Seconds left in the current screening budget. Returns $min when the
     * budget is exhausted so callers can decide to skip the remaining work.
     */
    public static function remainingTime(float $deadline, int $min = 0): int
    {
        return max($min, (int) floor($deadline - microtime(true)));
    }

    /** Per-call timeout for the full resume scoring call. */
    public static function scoreTimeout(float $deadline): int
    {
        return min(self::NLP_SCORE_TIMEOUT_SECONDS, self::remainingTime($deadline, 10));
    }

    /** Per-call timeout for one supporting-document comparison. */
    public static function documentTimeout(float $deadline): int
    {
        return min(self::NLP_DOCUMENT_TIMEOUT_SECONDS, self::remainingTime($deadline, 10));
    }

    /** Per-call timeout for the stored-profile reclassification. */
    public static function reclassifyTimeout(float $deadline): int
    {
        return min(self::NLP_RECLASSIFY_TIMEOUT_SECONDS, self::remainingTime($deadline, 5));
    }

    public function __construct(protected NlpService $nlp)
    {
    }

    /* ------------------------------------------------------------------ */
    /* Requirements built from existing job_posts fields                   */
    /* ------------------------------------------------------------------ */

    public function buildRequirements(JobPost $jobPost): array
    {
        return [
            'job_post_id' => (int) $jobPost->job_post_id,
            'title' => $jobPost->title,
            'required_skills' => $this->normalizeStringList($jobPost->skills_json),
            'preferred_skills' => [],
            'education_level' => $jobPost->education_level,
            'experience_level' => $jobPost->experience_level,
            'required_certifications' => $this->extractRequiredCertifications($jobPost->qualifications_json),
            'required_information' => ['name', 'email', 'phone'],
        ];
    }

    /** All other currently open job posts expressed in the same requirement shape.
     * Posts with no defined criteria at all are excluded: with nothing to match
     * against they would trivially score 100% and pollute recommendations. */
    public function buildOpenJobs(?JobPost $exclude = null): array
    {
        return JobPost::where('active', 1)
            ->where('status', 'Open')
            ->when($exclude, fn ($q) => $q->where('job_post_id', '!=', $exclude->job_post_id))
            ->get()
            ->map(fn (JobPost $post) => $this->buildRequirements($post))
            ->filter(function (array $requirements) {
                return ($requirements['required_skills'] ?? []) !== []
                    || ($requirements['required_certifications'] ?? []) !== []
                    || filled($requirements['education_level'] ?? null)
                    || filled($requirements['experience_level'] ?? null);
            })
            ->values()
            ->all();
    }

    /**
     * Pulls certification-like requirements out of free-text qualification strings,
     * e.g. "TESDA NC II in Cookery or equivalent culinary training." or
     * "Valid food handler's certificate." The NLP side canonicalizes them
     * against its reference data.
     */
    protected function extractRequiredCertifications($qualifications): array
    {
        $certs = [];
        foreach ($this->normalizeStringList($qualifications) as $line) {
            if (preg_match('/(nc\s?(?:i{1,3}|iv|1-4)|certificate|certification|license|licence)/i', $line)) {
                $trimmed = trim(preg_replace('/\s+/', ' ', $line), " .-");
                if ($trimmed !== '' && !in_array(strtolower($trimmed), array_map('strtolower', $certs))) {
                    $certs[] = $trimmed;
                }
                if (count($certs) >= 4) {
                    break;
                }
            }
        }

        return $certs;
    }

    protected function normalizeStringList($value): array
    {
        if (is_array($value)) {
            return array_values(array_filter(array_map(
                fn ($item) => is_string($item) ? trim($item) : '',
                $value
            )));
        }

        if (is_string($value)) {
            $decoded = json_decode($value, true);
            if (is_array($decoded)) {
                return $this->normalizeStringList($decoded);
            }

            return array_values(array_filter(array_map('trim', preg_split('/[\r\n]+/', $value))));
        }

        return [];
    }

    /* ------------------------------------------------------------------ */
    /* DB-managed reference data                                           */
    /* ------------------------------------------------------------------ */

    /**
     * Reference data (skills/job_roles/certifications/education/experience + aliases) sourced from
     * the screening_reference_data table (cached 5 min). Returns null when the
     * table has no rows yet, letting the NLP service fall back to its bundled
     * seed JSON - no silent behavior change before seeding.
     */
    protected function referenceData(): ?array
    {
        try {
            $mapping = ScreeningReferenceController::groupedMapping();

            return ($mapping['skills'] || $mapping['job_roles'] || $mapping['certifications'] || $mapping['education'] || $mapping['experience'])
                ? $mapping
                : null;
        } catch (\Throwable $e) {
            Log::warning('Screening reference data unavailable, NLP will use bundled seed data: ' . $e->getMessage());

            return null;
        }
    }

    /* ------------------------------------------------------------------ */
    /* HR-configurable scoring settings (Screening Setup dialog)            */
    /* ------------------------------------------------------------------ */

    /**
     * The screening scoring configuration persisted in system_settings under
     * `screening.configuration`:
     * {
     *   "criteria": {"Skills": {"weight": 40, "enabled": true}, ...},
     *   "passing_score": 75,
     *   "required_skills_coverage_min": 0.60
     * }
     *
     * Disabled criteria keep their row but contribute 0 weight, so HR can
     * switch a criterion off without losing its value.
     *
     * Precedence: complete per-position override > general row > Laravel
     * config defaults (`services.nlp.screening_defaults`, mirroring the NLP
     * service's documented 40/30/20/10, passing 75%, coverage 60%). The
     * config layer keeps a fresh install zero-config: screening works with
     * no stored configuration at all.
     */
    public static function screeningSettings(?int $positionId = null): ?array
    {
        try {
            $layers = [];

            // A complete per-position override wins; roles without one inherit
            // the general configuration so HR only configures what differs.
            // Incomplete layers fall through to the next one instead of
            // silently discarding every stored configuration.
            if ($positionId !== null) {
                $overrides = \Modules\Settings\Models\SystemSetting::where(
                    'setting_key',
                    'screening.position_configurations'
                )->value('setting_value');
                if (is_array($overrides) && isset($overrides[(string) $positionId])) {
                    $layers[] = $overrides[(string) $positionId];
                }
            }

            $layers[] = \Modules\Settings\Models\SystemSetting::where('setting_key', 'screening.configuration')->value('setting_value');

            foreach ($layers as $raw) {
                if (! is_array($raw) || empty($raw)) {
                    continue;
                }
                $parsed = self::settingsFromConfiguration($raw);
                if ($parsed !== null) {
                    return $parsed;
                }
            }
        } catch (\Throwable $e) {
            Log::warning('Screening configuration unavailable, defaults will be used: ' . $e->getMessage());
        }

        // Zero-config layer: Laravel config defaults (mirrors of the Python
        // documented defaults), so a fresh install screens correctly with
        // no stored configuration at all.
        return self::configDefaults();
    }

    /** Layer-3 zero-config defaults from config/services.php (`nlp`). */
    public static function configDefaults(): array
    {
        $defaults = (array) config('services.nlp.screening_defaults', []);

        return [
            'weights' => [
                'skills' => (float) ($defaults['weights']['skills'] ?? 40),
                'experience' => (float) ($defaults['weights']['experience'] ?? 30),
                'education' => (float) ($defaults['weights']['education'] ?? 20),
                'certifications' => (float) ($defaults['weights']['certifications'] ?? 10),
            ],
            'passing_score' => (float) ($defaults['passing_score'] ?? 75),
            'required_skills_coverage_min' => (float) ($defaults['required_skills_coverage_min'] ?? 0.6),
        ];
    }

    /**
     * Core HR position behind a job post — the key for a per-position
     * screening override. Null when the post has no linked position.
     */
    private static function positionId(JobPost $jobPost): ?int
    {
        return $jobPost->position_id !== null ? (int) $jobPost->position_id : null;
    }

    /**
     * Maps the stored HR configuration (criteria labels + thresholds) onto the
     * NLP service payload. Returns null when the row set is incomplete
     * (missing criteria OR thresholds) so the caller falls through to the
     * next precedence layer instead of silently mixing layers.
     */
    private static function settingsFromConfiguration(array $raw): ?array
    {
        $criteria = $raw['criteria'] ?? [];
        $weights = [];
        $map = [
            'Skills' => 'skills',
            'Work Experience' => 'experience',
            'Educational Background' => 'education',
            'Certifications' => 'certifications',
        ];
        foreach ($map as $label => $key) {
            $entry = $criteria[$label] ?? null;
            if (! is_array($entry)) {
                continue; // incomplete config falls back to defaults
            }
            $weights[$key] = ($entry['enabled'] ?? true) ? (float) ($entry['weight'] ?? 0) : 0.0;
        }
        if (count($weights) !== 4) {
            return null;
        }
        if (! isset($raw['passing_score']) || ! isset($raw['required_skills_coverage_min'])) {
            return null;
        }

        return [
            'weights' => $weights,
            'passing_score' => (float) $raw['passing_score'],
            'required_skills_coverage_min' => (float) $raw['required_skills_coverage_min'],
        ];
    }

    /* ------------------------------------------------------------------ */
    /* Screening execution                                                 */
    /* ------------------------------------------------------------------ */

    /**
     * Screens an applicant's stored resume against their applied job post and
     * all other open posts. When $precomputed is supplied (from a preview run),
     * no second NLP call is made.
     *
     * Returns the ApplicantScreening model (or null when nothing could be run).
     */
    public function screenAndPersist(Applicant $applicant, ?array $precomputed = null): ?ApplicantScreening
    {
        self::raiseTimeLimit();
        $deadline = self::requestDeadline();

        $jobPost = JobPost::find($applicant->job_post_id);
        if (! $jobPost) {
            Log::warning("Screening skipped: job post {$applicant->job_post_id} missing for applicant {$applicant->applicant_id}");

            return null;
        }

        $requirements = $this->buildRequirements($jobPost);
        $openJobs = $this->buildOpenJobs($jobPost);

        $result = $precomputed;
        $error = null;

        if ($result && ($result['success'] ?? false)) {
            // Reuse preview result; nothing else to do.
        } else {
            if ($result && isset($result['error'])) {
                $error = (string) $result['error'];
            }

            $absolutePath = Storage::disk('public')->path($applicant->resume_file_path);
            $response = $this->nlp->screenResumeStructured(
                $absolutePath,
                basename($applicant->resume_file_path),
                $requirements,
                $openJobs,
                timeoutSeconds: self::scoreTimeout($deadline),
                referenceData: $this->referenceData(),
                screeningSettings: self::screeningSettings(self::positionId($jobPost)),
                documentVerifications: $this->documentVerifications($applicant)
            );

            if ($response['ok']) {
                $result = $response['data'];
            } else {
                $error = $response['error'];
                Log::warning("NLP screening failed for applicant {$applicant->applicant_id}: {$error}");
            }
        }

        $screening = $this->persistResult($applicant, $jobPost, $result, $error);

        /* Supporting documents uploaded BEFORE the resume was screened (public
           landing application: documents are stored first, screening runs
           second) have no resume profile to compare against yet, so they were
           parked at PENDING. Now that a profile exists, verify them and blend
           the evidence in — otherwise Resume vs Documents Match stays empty
           and the documents never move the ranking score. */
        if ($screening && $screening->processing_status !== 'FAILED') {
            $pending = app(DocumentVerificationService::class)->verifyPendingDocuments($applicant, $deadline);
            if ($pending > 0) {
                $screening = $this->recomputeWithDocuments($applicant, $deadline) ?? $screening;
            }
        }

        return $screening;
    }

    /**
     * Runs screening on an uploaded file WITHOUT creating or attaching an
     * applicant (preview for the Add Applicant wizard).
     */
    public function screenPreviewFile(string $storedPath, string $originalName, int $jobPostId): array
    {
        self::raiseTimeLimit();
        $deadline = self::requestDeadline();

        $jobPost = JobPost::find($jobPostId);
        if (! $jobPost) {
            return ['success' => false, 'processing_status' => 'FAILED', 'error' => "Job post {$jobPostId} not found."];
        }

        $absolutePath = Storage::disk('local')->path($storedPath);
        $response = $this->nlp->screenResumeStructured(
            $absolutePath,
            $originalName,
            $this->buildRequirements($jobPost),
            $this->buildOpenJobs($jobPost),
            timeoutSeconds: self::scoreTimeout($deadline),
            referenceData: $this->referenceData(),
            screeningSettings: self::screeningSettings(self::positionId($jobPost))
        );

        if (! $response['ok']) {
            return [
                'success' => false,
                'processing_status' => 'FAILED',
                'error' => $response['error'],
                'stage_events' => self::failureStageEvents($response['data'] ?? null),
            ];
        }

        return $response['data'];
    }

    /** Stage events buried in an NLP failure payload (top-level or FastAPI `detail`). */
    protected static function failureStageEvents(?array $data): array
    {
        if (! is_array($data)) {
            return [];
        }
        $events = $data['stage_events'] ?? $data['detail']['stage_events'] ?? [];

        return is_array($events) ? $events : [];
    }

    /**
     * Preview screening WITH staged supporting documents (Add Applicant wizard
     * Step 3). The applicant does not exist yet, so documents cannot be stored
     * or verified through DocumentVerificationService — instead each staged
     * file is verified in-memory against the freshly screened resume profile,
     * then the ranking is reclassified with that evidence so Step 3 shows the
     * same blended percentage + Resume vs Documents breakdown as the saved
     * applicant view.
     *
     * $documents: list of ['stored_path' => local-disk tmp path,
     *   'original_name' => string, 'doc_type' => string, 'title' => ?string]
     */
    public function screenPreviewWithDocuments(
        string $storedPath,
        string $originalName,
        int $jobPostId,
        array $documents = []
    ): array {
        self::raiseTimeLimit();
        $deadline = self::requestDeadline();

        $jobPost = JobPost::find($jobPostId);
        if (! $jobPost) {
            return ['success' => false, 'processing_status' => 'FAILED', 'error' => "Job post {$jobPostId} not found."];
        }

        $absolutePath = Storage::disk('local')->path($storedPath);
        $response = $this->nlp->screenResumeStructured(
            $absolutePath,
            $originalName,
            $this->buildRequirements($jobPost),
            $this->buildOpenJobs($jobPost),
            timeoutSeconds: self::scoreTimeout($deadline),
            referenceData: $this->referenceData(),
            screeningSettings: self::screeningSettings(self::positionId($jobPost))
        );

        if (! $response['ok']) {
            return [
                'success' => false,
                'processing_status' => 'FAILED',
                'error' => $response['error'],
                'stage_events' => self::failureStageEvents($response['data'] ?? null),
            ];
        }

        $result = $response['data'] ?? null;
        if (! is_array($result) || ! ($result['success'] ?? false)) {
            return is_array($result) ? $result : ['success' => false, 'processing_status' => 'FAILED', 'error' => 'Unexpected NLP response.'];
        }

        if ($documents === []) {
            return $result;
        }

        $profile = $result['profile'] ?? null;
        if (! is_array($profile) || $profile === []) {
            $result['preview_documents'] = [];

            return $result;
        }

        $referenceData = $this->referenceData();
        $previewDocs = [];
        $docVerifications = [];

        foreach (array_values($documents) as $i => $doc) {
            $docPath = (string) ($doc['stored_path'] ?? '');
            $docOriginal = (string) ($doc['original_name'] ?? 'document');
            $docType = (string) ($doc['doc_type'] ?? 'Others');
            $title = isset($doc['title']) && $doc['title'] !== '' ? (string) $doc['title'] : $docOriginal;
            $previewId = -($i + 1);

            $checks = [];
            $summary = null;
            $extracted = null;
            $data = null;
            $status = 'UNABLE_TO_VERIFY';

            try {
                $remaining = self::remainingTime($deadline, 0);
                if ($remaining < 10) {
                    $summary = 'Verification skipped: this screening request reached its time budget. Save the applicant and re-verify the document afterwards.';
                } else {
                    $absoluteDoc = $docPath !== '' ? Storage::disk('local')->path($docPath) : null;
                    if ($absoluteDoc && is_file($absoluteDoc)) {
                        $verify = $this->nlp->verifySupportingDocument(
                            $absoluteDoc,
                            $docOriginal,
                            $docType,
                            $profile,
                            $referenceData,
                            timeoutSeconds: self::documentTimeout($deadline)
                        );
                        $data = $verify['data'] ?? null;
                        if (is_array($data)) {
                            $status = (string) ($data['verification_status'] ?? 'UNABLE_TO_VERIFY');
                            $checks = is_array($data['checks'] ?? null) ? $data['checks'] : [];
                            $summary = $data['summary'] ?? ($verify['error'] ?? null);
                            $extracted = $data['extracted_document_profile'] ?? null;
                        } else {
                            $summary = $verify['error'] ?? 'Document verification failed.';
                        }
                    } else {
                        $summary = 'The staged document file could not be read, so no comparison was possible.';
                    }
                }
            } catch (\Throwable $e) {
                Log::warning('Preview document verification failed: ' . $e->getMessage());
                $summary = 'Automatic verification failed: ' . $e->getMessage();
            }

            $previewDocs[] = [
                'applicant_document_id' => $previewId,
                'applicant_id' => 0,
                'doc_type' => $docType,
                'title' => $title,
                'original_copy' => false,
                'file_path' => null,
                'original_name' => $docOriginal,
                'uploaded_at' => null,
                'verification_status' => $status,
                'verification_result' => [
                    'success' => $status === 'VERIFIED',
                    'document_type' => $docType,
                    'verification_status' => $status,
                    'checks' => $checks,
                    'summary' => $summary,
                    'stage_events' => $data['stage_events'] ?? [],
                ],
                'extracted_profile' => $extracted,
                'verified_at' => null,
            ];
            $docVerifications[] = [
                'applicant_document_id' => $previewId,
                'doc_type' => $docType,
                'verification_status' => $status,
                'verification_result' => [
                    'checks' => $checks,
                    'summary' => $summary,
                ],
            ];
        }

        // Blend the staged evidence into the ranking so the percentage shown
        // in Step 3 already reflects the supporting documents.
        try {
            $re = self::remainingTime($deadline, 0) < 5
                ? ['ok' => false, 'data' => null, 'error' => 'time budget exhausted']
                : $this->nlp->reclassifyScreening([
                    'profile' => $profile,
                    'validation' => is_array($result['validation'] ?? null) ? $result['validation'] : [],
                    'requirements' => $this->buildRequirements($jobPost),
                    'open_jobs' => $this->buildOpenJobs($jobPost),
                    'document_verifications' => $docVerifications,
                    'screening_settings' => self::screeningSettings(self::positionId($jobPost)),
                    'reference_data' => $referenceData,
                ], self::reclassifyTimeout($deadline));
            $blended = ($re['ok'] ?? false) ? ($re['data'] ?? null) : null;
            if (is_array($blended) && ($blended['success'] ?? false)) {
                $result['resume_match_score'] = $result['match_score'] ?? ($result['resume_match_score'] ?? null);
                $result['match_score'] = $blended['match_score'] ?? $result['match_score'];
                $result['screening_status'] = $blended['screening_status'] ?? ($result['screening_status'] ?? null);
                $result['document_verification'] = $blended['document_verification'] ?? ($result['document_verification'] ?? null);
                if (array_key_exists('alternative_job', $blended)) {
                    $result['alternative_job'] = $blended['alternative_job'];
                }
                if (array_key_exists('screening_reasons', $blended)) {
                    $result['screening_reasons'] = $blended['screening_reasons'];
                }
            }
        } catch (\Throwable $e) {
            Log::warning('Preview ranking reclassify failed: ' . $e->getMessage());
        }

        // Merge stage events with the same policy as the saved-screening
        // recompute: keep original extract/entities, splice in this run's
        // verify events, and use the blended match/score when reclassified.
        $keptEvents = array_values(array_filter(
            $result['stage_events'] ?? [],
            fn ($event) => in_array($event['stage'] ?? null, ['extract', 'preprocess', 'entities'], true)
        ));
        $verifyEvents = [];
        foreach ($previewDocs as $previewDoc) {
            foreach (($previewDoc['verification_result']['stage_events'] ?? []) as $event) {
                if (($event['stage'] ?? null) === 'verify') {
                    $verifyEvents[] = $event;
                }
            }
        }
        $matchScoreEvents = is_array($blended['stage_events'] ?? null)
            ? $blended['stage_events']
            : array_values(array_filter(
                $result['stage_events'] ?? [],
                fn ($event) => in_array($event['stage'] ?? null, ['match', 'score'], true)
            ));
        $result['stage_events'] = self::mergeStageEvents($keptEvents, $verifyEvents, $matchScoreEvents);

        $result['preview_documents'] = $previewDocs;

        return $result;
    }

    /* ------------------------------------------------------------------ */
    /* Supporting-document evidence                                        */
    /* ------------------------------------------------------------------ */

    /**
     * The applicant's supporting documents expressed for the NLP classifier.
     * Every stored verification result is forwarded (PENDING/verifying rows
     * included — the NLP side ignores those), so the evidence block in the
     * screening result always mirrors the applicant's real document set.
     */
    public function documentVerifications(Applicant $applicant): array
    {
        return $applicant->documents()
            ->whereNotNull('verification_status')
            ->orderBy('applicant_document_id')
            ->get()
            ->map(function ($document) {
                $result = is_array($document->verification_result_json)
                    ? $document->verification_result_json
                    : [];

                return [
                    'applicant_document_id' => (int) $document->applicant_document_id,
                    'doc_type' => $document->doc_type,
                    'verification_status' => $document->verification_status,
                    'verification_result' => [
                        'checks' => $result['checks'] ?? [],
                        'summary' => $result['summary'] ?? null,
                    ],
                ];
            })
            ->all();
    }

    /**
     * Human-readable explanation of the document evidence for the applicant
     * summary line; null when no decisive document participated in the score
     * (no documents, still verifying, or nothing comparable).
     */
    protected function documentEvidenceSentence(array $result): ?string
    {
        $evidence = $result['document_verification'] ?? null;
        if (! is_array($evidence)
            || ! in_array($evidence['status'] ?? '', ['VERIFIED', 'PARTIAL', 'DISCREPANCY'], true)) {
            return null;
        }

        $score = function ($value): string {
            if (! is_numeric($value)) {
                return '—';
            }

            return rtrim(rtrim(number_format((float) $value, 2, '.', ''), '0'), '.');
        };

        return sprintf(
            'Supporting-document verification: %d verified, %d with discrepancies, %d unable to verify — ranking score %s%% (resume match %s%%).',
            (int) ($evidence['verified_count'] ?? 0),
            (int) ($evidence['discrepancy_count'] ?? 0),
            (int) ($evidence['unable_count'] ?? 0),
            $score($result['match_score'] ?? null),
            $score($result['resume_match_score'] ?? null)
        );
    }

    /**
     * Evidence flags for the applicant's flags_json, prefixed so they can be
     * refreshed on recompute without disturbing the resume-screening flags.
     */
    protected function documentEvidenceFlags(array $result): array
    {
        $flags = [];
        foreach (($result['document_verification']['flags'] ?? []) as $flag) {
            if (is_string($flag) && $flag !== '') {
                $flags[] = '[DOCUMENT] ' . $flag;
            }
        }

        return $flags;
    }

    /* ------------------------------------------------------------------ */
    /* Persistence                                                         */
    /* ------------------------------------------------------------------ */

    public function persistResult(Applicant $applicant, JobPost $jobPost, ?array $result, ?string $error = null): ?ApplicantScreening
    {
        if (! $result || ! ($result['success'] ?? false)) {
            return ApplicantScreening::create([
                'applicant_id' => $applicant->applicant_id,
                'job_post_id' => $jobPost->job_post_id,
                'processing_status' => 'FAILED',
                'error_message' => mb_substr($error ?? 'Unknown screening failure', 0, 1000),
                'processed_at' => now(),
            ]);
        }

        $official = $result['screening_status'] ?? null;
        $statusValue = self::STATUS_MAP[$official] ?? null;

        $validation = is_array($result['validation'] ?? null) ? $result['validation'] : [];
        $validation['stage_events'] = is_array($result['stage_events'] ?? null) ? $result['stage_events'] : [];
        $validation['stage_recompute_count'] = 0;

        $screening = ApplicantScreening::create([
            'applicant_id' => $applicant->applicant_id,
            'job_post_id' => $jobPost->job_post_id,
            'processing_status' => $result['processing_status'] ?? 'PROCESSED',
            'screening_result' => $statusValue,
            'match_score' => $result['match_score'] ?? null,
            /* Resume-only score before the supporting-document evidence was
               blended in (Candidate Ranking shows the blended match_score). */
            'resume_match_score' => $result['resume_match_score'] ?? null,
            'score_breakdown_json' => $result['score_breakdown'] ?? null,
            'profile_json' => $result['profile'] ?? null,
            'entities_json' => $result['entities'] ?? null,
            'missing_information_json' => $result['validation']['missing_information'] ?? [],
            'validation_json' => $validation,
            'alternative_job_json' => $result['alternative_job'] ?? null,
            'document_verification_json' => $result['document_verification'] ?? null,
            'reasons_json' => $result['screening_reasons'] ?? [],
            'model_info_json' => $result['model_info'] ?? null,
            'error_message' => $error,
            'processed_at' => now(),
        ]);

        // Entities and score breakdown are stored directly in applicant_screenings
        // (entities_json and score_breakdown_json) eliminating normalized child tables.

        // Update the applicant row itself (fit_score, status, summary, flags).
        $flags = [];

        $validation = $result['validation'] ?? [];
        foreach (($validation['invalid_format'] ?? []) as $invalid) {
            $flags[] = $invalid;
        }
        foreach (($validation['skill_analysis']['unrecognized'] ?? []) as $skill) {
            $flags[] = "Unrecognized skill: {$skill}";
        }
        foreach (($validation['job_role_analysis']['unrecognized'] ?? []) as $role) {
            $flags[] = "Unrecognized job role: {$role}";
        }
        foreach (($validation['missing_information'] ?? []) as $missing) {
            $flags[] = "Missing: {$missing}";
        }
        foreach (($validation['credential_verification']['flags'] ?? []) as $vFlag) {
            $severity = $vFlag['severity'] ?? 'WARNING';
            $detail = $vFlag['detail'] ?? '';
            if ($detail !== '') {
                $flags[] = "[{$severity}] {$detail}";
            }
        }

        /* Supporting-document evidence (verified / discrepancy / unable) — the
           same sentences shown next to the ranking percentage in the UI. */
        foreach ($this->documentEvidenceFlags($result) as $documentFlag) {
            $flags[] = $documentFlag;
        }

        $alternative = $result['alternative_job'] ?? null;
        if ($alternative) {
            $flags[] = sprintf(
                'Stronger match: %s (%s%%)',
                $alternative['title'] ?? 'Other position',
                rtrim(rtrim((string) ($alternative['alternative_match_score'] ?? ''), '0'), '.')
            );
        }

        $summaryParts = [$result['matched_summary'] ?? null];

        /* Explain how the supporting documents moved the ranking score, so the
           single percentage shown in Candidate Ranking is self-explanatory. */
        $evidenceSentence = $this->documentEvidenceSentence($result);
        if ($evidenceSentence) {
            $summaryParts[] = $evidenceSentence;
        }

        if ($statusValue === 'credential') {
            $verificationSummary = $validation['credential_verification']['summary'] ?? null;
            if ($verificationSummary) {
                $summaryParts[] = $verificationSummary;
            } else {
                $summaryParts[] = 'Invalid credential or requires verification based on system validation rules.';
            }
        } elseif ($statusValue === 'not-fit') {
            $summaryParts[] = 'No available position achieved the required qualification level.';
        }

        $summary = trim(implode(' ', array_filter($summaryParts)));
        if ($summary === '') {
            $summary = "Automated spaCy screening completed for {$jobPost->title}.";
        }

        $applicant->update([
            'fit_score' => $result['match_score'] ?? $applicant->fit_score,
            'status' => $statusValue ?? $applicant->status,
            'summary' => $summary,
            'flags_json' => $flags,
        ]);

        return $screening;
    }

    /**
     * Stage-event merge policy for one saved screening run: the original
     * extract/preprocess/entities events are kept verbatim, supporting-
     * document verify events come from the documents' stored verification
     * results, and match/score events are replaced by the latest
     * reclassification — so the displayed stages always describe the
     * numbers currently stored.
     */
    public static function mergeStageEvents(array $kept, array $verifyEvents, array $matchScoreEvents): array
    {
        return [...$kept, ...$verifyEvents, ...$matchScoreEvents];
    }

    /** Verify-stage events from the applicant's stored document verifications. */
    protected function verifyStageEvents(Applicant $applicant): array
    {
        $events = [];
        foreach ($applicant->documents()->whereNotNull('verification_status')->orderBy('applicant_document_id')->get() as $document) {
            foreach (($document->verification_result_json['stage_events'] ?? []) as $event) {
                if (($event['stage'] ?? null) === 'verify') {
                    $events[] = $event;
                }
            }
        }

        return $events;
    }

    /**
     * Recomputes the applicant's latest screening result with the CURRENT
     * supporting-document evidence. Called after a document is uploaded,
     * re-verified or deleted, so the candidate's ranking percentage, rank
     * order and official status reflect the verification of the resume claims
     * without re-uploading or re-OCR-ing the resume: the stored profile +
     * validation are replayed through the NLP classification stage.
     *
     * Returns the updated ApplicantScreening, or null when there is nothing to
     * recompute (no screening yet, job post gone, or NLP unavailable).
     */
    public function recomputeWithDocuments(Applicant $applicant, ?float $deadline = null): ?ApplicantScreening
    {
        if ($deadline === null) {
            self::raiseTimeLimit();
            $deadline = self::requestDeadline();
        }

        $screening = $applicant->screenings()->latest('screening_id')->first();
        $profile = $screening?->profile_json;

        if (! $screening || ! is_array($profile) || $profile === []) {
            // Documents uploaded before the resume was ever screened stay
            // PENDING; the next screening run picks them up automatically.
            return null;
        }

        $jobPost = JobPost::find($screening->job_post_id ?? $applicant->job_post_id);
        if (! $jobPost) {
            return null;
        }

        $response = $this->nlp->reclassifyScreening([
            'profile' => $profile,
            'validation' => is_array($screening->validation_json) ? $screening->validation_json : [],
            'requirements' => $this->buildRequirements($jobPost),
            'open_jobs' => $this->buildOpenJobs($jobPost),
            'document_verifications' => $this->documentVerifications($applicant),
            'screening_settings' => self::screeningSettings(self::positionId($jobPost)),
            'reference_data' => $this->referenceData(),
        ], self::reclassifyTimeout($deadline));

        $data = $response['ok'] ? ($response['data'] ?? null) : null;

        if (! is_array($data) || ! ($data['success'] ?? false)) {
            Log::warning(sprintf(
                'Supporting-document recompute failed for applicant %d: %s',
                $applicant->applicant_id,
                $response['error'] ?? 'unexpected NLP response'
            ));

            return null;
        }

        $statusValue = self::STATUS_MAP[$data['screening_status'] ?? ''] ?? null;

        $oldValidation = is_array($screening->validation_json) ? $screening->validation_json : [];
        $keptEvents = array_values(array_filter(
            $oldValidation['stage_events'] ?? [],
            fn ($event) => in_array($event['stage'] ?? null, ['extract', 'preprocess', 'entities'], true)
        ));
        $newValidation = $oldValidation;
        $newValidation['stage_events'] = self::mergeStageEvents(
            $keptEvents,
            $this->verifyStageEvents($applicant),
            is_array($data['stage_events'] ?? null) ? $data['stage_events'] : []
        );
        $newValidation['stage_recompute_count'] = (int) ($oldValidation['stage_recompute_count'] ?? 0) + 1;

        $screening->update([
            'validation_json' => $newValidation,
            'screening_result' => $statusValue ?? $screening->screening_result,
            'match_score' => $data['match_score'] ?? $screening->match_score,
            'resume_match_score' => $data['resume_match_score'] ?? $screening->resume_match_score,
            'document_verification_json' => $data['document_verification'] ?? $screening->document_verification_json,
            'alternative_job_json' => $data['alternative_job'] ?? null,
            'reasons_json' => $data['screening_reasons'] ?? $screening->reasons_json,
            'processed_at' => now(),
        ]);

        /* Keep the applicant's ranking fields in sync: Candidate Ranking, the
           Top 5 list and the applicants table all read fit_score + status. */
        $flags = array_values(array_filter(
            $applicant->flags_json ?? [],
            fn ($flag) => ! is_string($flag) || ! str_starts_with($flag, '[DOCUMENT]')
        ));
        foreach ($this->documentEvidenceFlags($data) as $documentFlag) {
            $flags[] = $documentFlag;
        }

        $summaryParts = array_filter([$data['matched_summary'] ?? null]);
        $evidenceSentence = $this->documentEvidenceSentence($data);
        if ($evidenceSentence) {
            $summaryParts[] = $evidenceSentence;
        }
        $summary = trim(implode(' ', $summaryParts)) ?: $applicant->summary;

        $applicant->update([
            'fit_score' => $data['match_score'] ?? $applicant->fit_score,
            'status' => $statusValue ?? $applicant->status,
            'summary' => $summary,
            'flags_json' => $flags,
        ]);

        return $screening->refresh();
    }
}
