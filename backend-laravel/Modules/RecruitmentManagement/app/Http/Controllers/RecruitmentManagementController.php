<?php

namespace Modules\RecruitmentManagement\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Services\AiUsageTracker;
use App\Services\AuditLogger;
use App\Services\JobContentGenerator;
use App\Services\PosterTextMetrics;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Modules\RecruitmentManagement\Http\Requests\StoreJobPostRequest;
use Modules\RecruitmentManagement\Http\Requests\UpdateJobPostRequest;
use Modules\RecruitmentManagement\Http\Resources\JobPostResource;
use Modules\RecruitmentManagement\Models\JobPost;
use Modules\RecruitmentManagement\Models\JobPostPlatform;
use Modules\RecruitmentManagement\Models\Requisition;

class RecruitmentManagementController extends Controller
{
    /**
     * GET /api/v1/job-posts/template-picture?title=...
     *
     * Hiring poster with the position name burned into it.
     *
     * storage/jobpost_picture/template.png is a design file: it still carries the
     * dashed 3-row guide box (verticals x 77 and 525, rules at y 535 / 588 / 642 /
     * 695) the designer drew to show where the position text belongs. That guide
     * must never reach the public page, so the poster is re-composed as SVG: a white
     * sheet covers the guide box and the title is drawn on the first row, auto-shrunk
     * so it always stops before the building photo (x ≈ 537) - exactly like
     * storage/jobpost_picture/sample.png.
     */
    public function templatePicture()
    {
        return $this->posterResponse((string) request()->query('title', 'Position'));
    }

    /** Compose the hiring poster for one position title. */
    private function posterResponse(string $title): Response
    {
        $path = storage_path('jobpost_picture/template.png');
        abort_unless(is_file($path), 404);

        $imageData = base64_encode((string) file_get_contents($path));

        $sheet = [70, 525, 460, 175];   // covers every guide line of the template
        $textX = 76;                    // sample.png headline starts at x 77, tick badge ends at 62
        $maxTextWidth = 455;            // the building photo starts around x = 537
        $baseline = 579;                // sample.png baseline of the 60px reference headline

        $lines = [$title = $this->posterTitle($title)];
        $fontSize = PosterTextMetrics::fitFontSize($title, $maxTextWidth, 60, 26);

        // Freakishly long titles: two balanced rows, both shrunk to the same size.
        if (PosterTextMetrics::width($title, 26) > $maxTextWidth) {
            $lines = PosterTextMetrics::splitBalanced($title);
            $fontSize = count($lines) > 1
                ? min(array_map(
                    fn (string $line) => PosterTextMetrics::fitFontSize($line, $maxTextWidth, 40, 18),
                    $lines,
                ))
                : 26;
            $lines = array_map(
                fn (string $line) => PosterTextMetrics::truncate($line, $maxTextWidth, $fontSize),
                $lines,
            );
        }

        $svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">'
            . '<image href="data:image/png;base64,' . $imageData . '" width="1080" height="1080"/>'
            . '<rect x="' . $sheet[0] . '" y="' . $sheet[1] . '" width="' . $sheet[2] . '" height="' . $sheet[3] . '" fill="white"/>'
            . $this->posterHeadline($lines, $fontSize, $textX, $baseline)
            . '</svg>';

        return response($svg, 200, ['Content-Type' => 'image/svg+xml; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    /**
     * Poster headline, kept in the casing the recruiter typed (sample.png does).
     * Returns plain text: measured first, xml-escaped only when it reaches the SVG.
     */
    private function posterTitle(string $title): string
    {
        $title = trim((string) preg_replace('/\s+/u', ' ', $title));

        // Only touch titles that carry no capital letter at all ("front desk").
        if ($title !== '' && ! preg_match('/[A-Z]/', $title)) {
            $title = ucwords($title);
        }

        return $title !== '' ? $title : 'Position';
    }

    /**
     * The <text> node: one row sitting on the reference baseline, or two rows centred
     * on the first two guide rows when the title had to be split.
     *
     * @param  array<int, string>  $lines
     * @param  int  $baseline  sample.png baseline, valid for the 60px reference headline
     */
    private function posterHeadline(array $lines, int $fontSize, int $textX, int $baseline): string
    {
        $halfCap = (int) round($fontSize * 0.358); // half of Arial's 0.716 em cap height

        $baselines = count($lines) > 1
            ? [562 + $halfCap, 615 + $halfCap]                        // centres of guide rows 1 and 2
            : [$baseline + (int) round(($fontSize - 60) * 0.358)];    // stays optically centred

        $spans = '';
        foreach (array_values($lines) as $index => $line) {
            $spans .= '<tspan x="' . $textX . '" dy="' . ($index === 0 ? 0 : $baselines[$index] - $baselines[0]) . '">'
                . htmlspecialchars($line, ENT_XML1, 'UTF-8') . '</tspan>';
        }

        return '<text x="' . $textX . '" y="' . $baselines[0] . '" font-family="Arial, Helvetica, sans-serif"'
            . ' font-size="' . $fontSize . '" font-weight="700" fill="#000000">' . $spans . '</text>';
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/job-posts */
    /* ------------------------------------------------------------------ */

    public function index(Request $request): JsonResponse
    {
        // `position` is eager-loaded so the resource can resolve the Core HCM
        // test-requirement flags (owner) without N+1 queries.
        $query = JobPost::with(['department', 'position', 'applicants'])
            ->orderByDesc('created_at');

        if ($search = $request->query('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('title', 'like', "%{$search}%")
                    ->orWhereHas('department', fn ($d) => $d->where('name', 'like', "%{$search}%"));
            });
        }
        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }
        if ($deptId = $request->query('department_id')) {
            $query->where('department_id', $deptId);
        }
        // date range: '7', '30', '90', 'year'
        if ($dateRange = $request->query('date_range')) {
            $cutoff = match ($dateRange) {
                '7' => now()->subDays(7),
                '30' => now()->subDays(30),
                '90' => now()->subDays(90),
                'year' => now()->startOfYear(),
                default => null,
            };
            if ($cutoff) {
                $query->where('posted_date', '>=', $cutoff->toDateString());
            }
        }

        $perPage = (int) $request->query('per_page', 15);
        $paginated = $query->paginate($perPage);

        return response()->json([
            'data' => JobPostResource::collection($paginated->items()),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page' => $paginated->lastPage(),
                'per_page' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/job-posts */
    /* ------------------------------------------------------------------ */

    /**
     * Keeps the accepted level lists and the legacy scalar levels in step.
     *
     * The Screening Requirements panel offers education / experience levels as
     * chips fed by Reference Data, so a post can accept several — "any of
     * these". The screening columns stay scalar and hold the WEAKEST accepted
     * level, which is precisely what the screener compares against
     * (`applicant_rank >= required_rank`, `years >= min_years`), so ScreeningService,
     * the chatbot and the careers page keep working untouched.
     *
     * Both shapes are accepted: a client may send only the list, only the
     * scalar (older clients), or neither (leave what is stored alone).
     */
    private function normalizeLevelLists(array $data): array
    {
        // Weakest first — the order the screener's own ranking uses.
        $orders = [
            'education' => ['High School Graduate', 'Vocational / TESDA', 'College Level', "Bachelor's Degree"],
            'experience' => ['No Experience', '1-2 Years', '3-5 Years', '5+ Years'],
        ];

        foreach ($orders as $group => $order) {
            $listKey = $group . '_levels';
            $scalarKey = $group . '_level';

            if (array_key_exists($listKey, $data)) {
                $levels = array_values(array_unique(array_filter(array_map(
                    static fn ($level) => trim((string) $level),
                    (array) $data[$listKey],
                ))));
                $data[$listKey] = $levels;
                // Weakest accepted level = the one an applicant actually needs.
                $weakest = null;
                $weakestRank = null;
                foreach ($levels as $level) {
                    $rank = array_search($level, $order, true);
                    if ($rank !== false && ($weakestRank === null || $rank < $weakestRank)) {
                        $weakest = $level;
                        $weakestRank = $rank;
                    }
                }
                /* Reference Data can offer levels outside the base ranking
                   (degree specialisations, Master's, Doctorate). None of those
                   match the order, so fall back to the first accepted level —
                   the same choice the builder makes, keeping a non-null scalar
                   for the parking and NLP education/experience scoring. */
                $data[$scalarKey] = $weakest ?? ($levels[0] ?? null);
            } elseif (array_key_exists($scalarKey, $data)) {
                // Older client that only knows the scalar: the list is just it.
                $data[$listKey] = $data[$scalarKey] ? [$data[$scalarKey]] : [];
            }
        }

        return $data;
    }

    public function store(StoreJobPostRequest $request): JsonResponse
    {
        $data = $request->validated();

        // One posting per position + department: a pair that already has a
        // job post (any status) cannot get another. Reopen or edit the
        // existing post instead — duplicates are not allowed.
        if (! empty($data['position_id']) && ! empty($data['department_id'])) {
            $dup = JobPost::where('position_id', $data['position_id'])
                ->where('department_id', $data['department_id'])
                ->first(['job_post_id', 'title', 'status']);
            if ($dup) {
                return response()->json([
                    'code' => 'DUPLICATE_JOB_POST',
                    'message' => "A job post already exists for this position and department ({$dup->title}, {$dup->status}). Edit the existing post instead of creating a duplicate.",
                    'existing_job_post_id' => $dup->job_post_id,
                ], 409);
            }
        }

        // Core HCM integration: default a blank salary range from the
        // position's assigned grade band. Explicit builder values always
        // win — this only fills gaps using the existing salary_min/max
        // columns (no extra column on job_posts).
        $data = $this->applyPositionSalaryDefaults($data);

        // Accepted level chips ("any of these") — keeps education_level /
        // experience_level pointing at the weakest accepted level.
        $data = $this->normalizeLevelLists($data);

        // title and slug are derived from the linked position by the JobPost model
        $data['responsibilities_json'] = $data['responsibilities'] ?? [];
        $data['qualifications_json'] = $data['qualifications'] ?? [];
        $data['skills_json'] = $data['skills'] ?? [];
        $data['additional_json'] = $data['additional'] ?? [];
        // Builder canvas arrangement — the drag-and-drop order the recruiter set.
        $data['blocks_json'] = $data['blocks'] ?? null;
        $data['posted_date'] = $data['posted_date'] ?? now()->toDateString();

        $platforms = $data['platforms'] ?? [];
        unset($data['responsibilities'], $data['qualifications'], $data['skills'], $data['additional'], $data['blocks'], $data['platforms']);

        // Handle poster picture upload
        if ($request->hasFile('picture')) {
            $data['picture'] = $request->file('picture')->store('job-post-pictures', 'public');
        }
        unset($data['picture_file']);

        $jobPost = JobPost::create($data);

        AuditLogger::log(
            action: 'Job Post Created',
            module: 'Recruitment Management',
            targetType: 'Job Post',
            targetId: (string) $jobPost->job_post_id,
            details: "Created job post '{$jobPost->title}'.",
        );

        // Write platform rows
        $this->syncPlatforms($jobPost, $platforms);

        return response()->json(
            new JobPostResource($jobPost->load(['department', 'position'])),
            201
        );
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/job-posts/{job_post} */
    /* ------------------------------------------------------------------ */

    public function show(int $job_post): JsonResponse
    {
        $model = JobPost::with(['department', 'position', 'applicants'])->findOrFail($job_post);

        return response()->json(new JobPostResource($model));
    }

    /** Serve legacy and current poster locations through one stable URL. */
    public function picture(int $job_post)
    {
        $model = JobPost::findOrFail($job_post);
        $storedPath = trim((string) $model->picture, '/');
        abort_if($storedPath === '', 404);

        $relativePath = preg_replace('#^(storage/|public/)#', '', $storedPath);
        $fileName = basename($relativePath ?: $storedPath);
        $candidates = [
            $storedPath,
            storage_path('app/public/' . $relativePath),
            storage_path('app/' . $relativePath),
            storage_path('jobpost_picture/' . $fileName),
            public_path('storage/' . $relativePath),
            public_path($relativePath),
            base_path('../' . $relativePath),
        ];

        $designTemplate = realpath(storage_path('jobpost_picture/template.png'));

        foreach ($candidates as $candidate) {
            $realCandidate = realpath($candidate);
            if ($realCandidate && is_file($realCandidate)) {
                // A post pointed at the bundled design file would serve the dashed
                // guide box to the career page - hand back the composed poster instead.
                if ($designTemplate && $realCandidate === $designTemplate) {
                    return $this->posterResponse($model->title);
                }

                return response()->file($realCandidate);
            }
        }

        // The picture column points at a file that no longer exists on disk
        // (stale path after a storage wipe / import). Degrade to the composed
        // template poster instead of a 404 so cards never render broken.
        return $this->posterResponse($model->title);
    }

    /* ------------------------------------------------------------------ */
    /* PUT /api/v1/job-posts/{job_post} */
    /* ------------------------------------------------------------------ */

    public function update(UpdateJobPostRequest $request, int $job_post): JsonResponse
    {
        $model = JobPost::findOrFail($job_post);
        $data = $request->validated();

        // Moving a post onto a position + department pair owned by another
        // post is blocked — same duplicate rule as creation.
        $targetPositionId = $data['position_id'] ?? $model->position_id;
        $targetDepartmentId = $data['department_id'] ?? $model->department_id;
        if ($targetPositionId != $model->position_id || $targetDepartmentId != $model->department_id) {
            $dup = JobPost::where('position_id', $targetPositionId)
                ->where('department_id', $targetDepartmentId)
                ->where('job_post_id', '!=', $model->job_post_id)
                ->first(['job_post_id', 'title', 'status']);
            if ($dup) {
                return response()->json([
                    'code' => 'DUPLICATE_JOB_POST',
                    'message' => "A job post already exists for this position and department ({$dup->title}, {$dup->status}). Edit the existing post instead of creating a duplicate.",
                    'existing_job_post_id' => $dup->job_post_id,
                ], 409);
            }
        }

        if (isset($data['responsibilities'])) {
            $data['responsibilities_json'] = $data['responsibilities'];
            unset($data['responsibilities']);
        }
        if (isset($data['qualifications'])) {
            $data['qualifications_json'] = $data['qualifications'];
            unset($data['qualifications']);
        }
        if (isset($data['skills'])) {
            $data['skills_json'] = $data['skills'];
            unset($data['skills']);
        }
        if (isset($data['additional'])) {
            $data['additional_json'] = $data['additional'];
            unset($data['additional']);
        }
        // Only overwrite a stored arrangement when the builder sends one, so a
        // client that doesn't know about ordering never resets a saved one.
        if (isset($data['blocks'])) {
            $data['blocks_json'] = $data['blocks'];
            unset($data['blocks']);
        }
        $platforms = $data['platforms'] ?? null;
        unset($data['platforms']);

        // Same Core HCM band defaulting as create(): an edit that clears the
        // salary (or omits it) still inherits the position's grade band rather
        // than persisting an empty range on the post.
        $data = $this->applyPositionSalaryDefaults($data);

        // Same level normalization as create(), so an edit can never leave the
        // chips and the screening columns disagreeing.
        $data = $this->normalizeLevelLists($data);

        // Handle poster picture replacement
        if ($request->hasFile('picture')) {
            if ($model->picture && Storage::disk('public')->exists($model->picture)) {
                Storage::disk('public')->delete($model->picture);
            }
            $data['picture'] = $request->file('picture')->store('job-post-pictures', 'public');
        }
        unset($data['picture_file']);

        $model->update($data);

        if ($platforms !== null) {
            $this->syncPlatforms($model, $platforms);
        }

        AuditLogger::log(
            action: 'Job Post Updated',
            module: 'Recruitment Management',
            targetType: 'Job Post',
            targetId: (string) $model->job_post_id,
            details: "Updated job post '{$model->title}' (status: {$model->status}).",
        );

        return response()->json(new JobPostResource($model->load(['department', 'position'])));
    }

    /* ------------------------------------------------------------------ */
    /* DELETE /api/v1/job-posts/{job_post} */
    /* ------------------------------------------------------------------ */

    public function destroy(int $job_post): JsonResponse
    {
        $model = JobPost::withCount('applicants')->findOrFail($job_post);

        $applicantCount = (int) $model->applicants_count;
        $requisitionCount = Requisition::where('converted_job_post_id', $job_post)->count();

        /* Job posts with hiring history cannot be hard-deleted: applicants
           reference the post with a RESTRICT foreign key, and their
           interviews, screenings and offers must be preserved. Archive those
           posts instead — every Eloquent query hides them, while the linked
           candidate records keep showing the position title. */
        if ($applicantCount > 0 || $requisitionCount > 0) {
            $model->delete();

            AuditLogger::log(
                action: 'Job Post Archived',
                module: 'Recruitment Management',
                severity: 'Warning',
                targetType: 'Job Post',
                targetId: (string) $job_post,
                details: "Archived job post '{$model->title}' ({$applicantCount} applicant(s), {$requisitionCount} linked requisition(s)).",
            );

            return response()->json([
                'message' => $applicantCount > 0
                    ? "Job post archived. {$applicantCount} applicant(s) and their pipeline records were kept."
                    : "Job post archived. {$requisitionCount} linked requisition(s) were kept.",
                'archived' => true,
                'applicants' => $applicantCount,
                'requisitions' => $requisitionCount,
            ]);
        }

        $picture = $model->picture;
        $model->forceDelete();

        // Only remove the poster once the row is really gone.
        if ($picture && Storage::disk('public')->exists($picture)) {
            Storage::disk('public')->delete($picture);
        }

        AuditLogger::log(
            action: 'Job Post Deleted',
            module: 'Recruitment Management',
            severity: 'Warning',
            targetType: 'Job Post',
            targetId: (string) $job_post,
            details: "Deleted job post '{$model->title}'.",
        );

        return response()->json([
            'message' => 'Job post deleted.',
            'archived' => false,
            'applicants' => 0,
            'requisitions' => 0,
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* PATCH /api/v1/job-posts/{job_post}/toggle */
    /* Flip active flag; also updates status (Open <-> Closed) */
    /* ------------------------------------------------------------------ */

    public function toggleActive(int $job_post): JsonResponse
    {
        $model = JobPost::findOrFail($job_post);
        $newActive = ! $model->active;
        $model->update([
            'active' => $newActive,
            'status' => $newActive ? 'Open' : 'Closed',
        ]);

        return response()->json(new JobPostResource($model->load(['department', 'position'])));
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/job-posts/{job_post}/publish */
    /* Set status=Open and persist platform choices */
    /* ------------------------------------------------------------------ */

    public function publish(Request $request, int $job_post): JsonResponse
    {
        $model = JobPost::findOrFail($job_post);

        $data = $request->validate([
            'platforms' => ['required', 'array', 'min:1'],
            // Social media (Facebook / Instagram) and job-board (Indeed)
            // targets were removed — the careers website is the only channel.
            'platforms.*' => ['string', 'in:Website'],
        ]);

        $model->update([
            'status' => 'Open',
            'active' => true,
            'posted_date' => $model->posted_date ?? now()->toDateString(),
        ]);

        $this->syncPlatforms($model, $data['platforms']);

        return response()->json(new JobPostResource($model->load(['department', 'position'])));
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/job-posts/generate-draft                               */
    /* One-click AI draft for the Job Post Builder (vocab-grounded).       */
    /* Nothing is saved — the frontend fills the 6 builder blocks and HR   */
    /* reviews before Save draft / Publish.                                */
    /* ------------------------------------------------------------------ */

    public function generateDraft(Request $request, JobContentGenerator $generator): JsonResponse
    {
        $validated = $request->validate([
            'position_title' => ['required', 'string', 'max:150'],
            'department' => ['nullable', 'string', 'max:150'],
            'employment_type' => ['nullable', 'string', 'in:Full-time,Part-time,Contract,Seasonal'],
            'schedule' => ['nullable', 'string', 'max:120'],
            'vacancies' => ['nullable', 'integer', 'min:1', 'max:500'],
            'experience_level' => ['nullable', 'string', 'max:60'],
            'education_level' => ['nullable', 'string', 'max:60'],
            /* Level chips ("any of these") — the copy should mention the
               accepted levels the recruiter picked, not only the weakest. */
            'experience_levels' => ['nullable', 'array', 'max:12'],
            'experience_levels.*' => ['string', 'max:60'],
            'education_levels' => ['nullable', 'array', 'max:12'],
            'education_levels.*' => ['string', 'max:60'],
            'blocks' => ['nullable', 'array'],
            'blocks.*' => ['string', 'in:description,responsibilities,qualifications,additional,instructions,about'],
            'notes' => ['nullable', 'array'],
            /* The post's own screening requirements — the AI reuses these
               verbatim instead of picking freely from the whole vocabulary. */
            'skills' => ['nullable', 'array', 'max:60'],
            'skills.*' => ['string', 'max:150'],
            /* Reference Data fallback (canonical skill terms) sent when the post
               has no screening requirements yet, so the prose is still grounded. */
            'screening_terms' => ['nullable', 'array', 'max:120'],
            'screening_terms.*' => ['string', 'max:150'],
            /* The sourcing requisition's justification ("requested note"). */
            'requested_note' => ['nullable', 'string', 'max:1500'],
        ]);

        if (! $generator->isConfigured()) {
            return response()->json([
                'message' => 'The AI generator is not configured. Set GEMINI_API_KEY (or JOB_GROQ_API_KEY / JOB_OPENROUTER_API_KEY) on the API server.',
            ], 422);
        }

        // Settings switch / daily cap for AI job-post drafts (unified tracker).
        $tracker = app(AiUsageTracker::class);
        if (($blocked = $tracker->blocked('job_post')) !== null) {
            return response()->json([
                'message' => $blocked === 'disabled'
                    ? 'AI job-post generation is turned off in Settings. An admin can re-enable it under Settings > AI Features.'
                    : "Today's AI draft limit has been reached. It resets after midnight — apply a Content Template meanwhile.",
                'code' => $blocked === 'disabled' ? 'ai_disabled' : 'daily_limit',
                'usage' => $generator->usageSnapshot(),
            ], $blocked === 'disabled' ? 422 : 429);
        }

        // Screening vocabulary — the same terms applicant screening scores
        // against. Falls back to empty lists when the table is unavailable.
        $skillsMap = [];
        $certsMap = [];
        try {
            if (class_exists(\Modules\ApplicantManagement\Models\ScreeningReferenceData::class)) {
                $skillsMap = \Modules\ApplicantManagement\Models\ScreeningReferenceData::mappingFor('skill');
                $certsMap = \Modules\ApplicantManagement\Models\ScreeningReferenceData::mappingFor('certification');
            }
        } catch (\Throwable) {
            $skillsMap = [];
            $certsMap = [];
        }

        // Reference Data fallback terms go first so the prompt's 150-skill cap
        // can never trim the very terms this draft was grounded on.
        $screeningTerms = array_values(array_unique(array_filter(array_map(
            fn ($t) => trim((string) $t),
            (array) ($validated['screening_terms'] ?? []),
        ))));

        $vocabulary = [
            'skills' => array_values(array_unique(array_merge($screeningTerms, array_keys($skillsMap)))),
            'certifications' => array_keys($certsMap),
        ];

        $result = $generator->generate([
            'position_title' => $validated['position_title'],
            'department' => $validated['department'] ?? null,
            'employment_type' => $validated['employment_type'] ?? 'Full-time',
            'schedule' => $validated['schedule'] ?? 'Shifting Schedule',
            'vacancies' => $validated['vacancies'] ?? 1,
            'experience_level' => $validated['experience_level'] ?? null,
            'education_level' => $validated['education_level'] ?? null,
            /* Every accepted level ("any of these") — the prompt writes them as
               alternatives so the copy matches the chips the recruiter picked. */
            'experience_levels' => $validated['experience_levels'] ?? [],
            'education_levels' => $validated['education_levels'] ?? [],
            'blocks' => $validated['blocks'] ?? ['description', 'responsibilities', 'qualifications', 'additional', 'instructions', 'about'],
            'notes' => $validated['notes'] ?? [],
            'skills' => $validated['skills'] ?? [],
            'requested_note' => $validated['requested_note'] ?? null,
        ], $vocabulary);

        if (! $result['ok']) {
            $tracker->record('job_post', 'failure');
            $code = (string) ($result['code'] ?? 'provider');
            $retryAfter = $result['retry_after_seconds'] ?? null;

            // Usage/limit failures answer 429 so the frontend can show the
            // indicator countdown; everything else stays a provider error.
            $status = in_array($code, JobContentGenerator::LIMIT_CODES, true) ? 429 : 502;

            AuditLogger::log(
                action: 'AI Draft Failed',
                module: 'Recruitment Management',
                severity: 'Warning',
                targetType: 'Job Post Draft',
                targetId: $validated['position_title'],
                details: "AI draft for '{$validated['position_title']}' failed ({$code}): "
                    . Str::limit((string) ($result['error'] ?? 'Generation failed.'), 300),
            );

            return response()->json([
                'message' => $result['error'] ?? 'Generation failed.',
                'code' => $code,
                'retry_after_seconds' => $retryAfter,
                'resets_at' => $result['resets_at'] ?? null,
                'usage' => $result['usage'] ?? $generator->usageSnapshot(),
            ], $status);
        }

        $tracker->record('job_post', 'success', (int) ($result['tokens'] ?? 0), $result['via']['service'] ?? null, $result['via']['model'] ?? null);

        $data = $result['data'];

        // House fallbacks so instructions/about are never blank.
        if (trim((string) ($data['instructions'] ?? '')) === '') {
            $data['instructions'] = 'Interested applicants may send their updated resume through this posting or walk-in for an interview at the HR Office, Oxford Suites Makati.';
        }
        if (trim((string) ($data['about'] ?? '')) === '') {
            $data['about'] = 'Oxford Suites Makati is a premier all-suite hotel in the heart of Makati\'s business district, known for warm Filipino hospitality and dependable service.';
        }

        // Vocab grounding report: which vocabulary terms the generated prose
        // reuses (so HR sees what will actually match resumes). Skills are no
        // longer generated — they come from the requirement template — so the
        // report scans the generated responsibility / qualification /
        // additional lines for known terms. Shape kept for compatibility.
        $known = [];
        foreach ($skillsMap as $canonical => $aliases) {
            $known[mb_strtolower(trim((string) $canonical))] = $canonical;
            foreach ((array) $aliases as $alias) {
                $k = mb_strtolower(trim((string) $alias));
                if ($k !== '' && ! isset($known[$k])) {
                    $known[$k] = $canonical;
                }
            }
        }
        $matched = [];
        $seenMatched = [];
        foreach (['responsibilities', 'qualifications', 'additional'] as $field) {
            $lines = $data[$field] ?? [];
            if (is_string($lines)) {
                $lines = preg_split('/\r?\n/', $lines) ?: [];
            }
            foreach ((array) $lines as $line) {
                $norm = mb_strtolower(trim((string) $line));
                if ($norm === '') {
                    continue;
                }
                if (isset($known[$norm]) && ! isset($seenMatched[$known[$norm]])) {
                    $matched[] = $known[$norm];
                    $seenMatched[$known[$norm]] = true;
                    continue;
                }
                $padded = ' ' . preg_replace('/\s+/', ' ', $norm) . ' ';
                foreach ($known as $key => $canonical) {
                    if (strlen($key) >= 4 && str_contains($padded, ' ' . $key . ' ')) {
                        if (! isset($seenMatched[$canonical])) {
                            $matched[] = $canonical;
                            $seenMatched[$canonical] = true;
                        }
                        break;
                    }
                }
            }
        }
        $fresh = [];
        foreach ((array) ($data['skills'] ?? []) as $skill) {
            $key = mb_strtolower(trim((string) $skill));
            if ($key !== '' && ! isset($known[$key])) {
                $fresh[] = $skill;
            }
        }

        AuditLogger::log(
            action: 'Job Draft Generated',
            module: 'Recruitment Management',
            targetType: 'Job Post Draft',
            targetId: $validated['position_title'],
            details: "AI draft generated for '{$validated['position_title']}' (" . count($matched) . ' vocab skills matched, ' . count($fresh) . ' new) via ' . ($result['via']['service'] ?? 'AI service') . '.',
        );

        return response()->json([
            'success' => true,
            'data' => $data,
            'meta' => [
                'model' => $generator->modelName(),
                'generated_via' => $result['via'] ?? null,
                'vocabulary' => [
                    'skills_count' => count($vocabulary['skills']),
                    'certifications_count' => count($vocabulary['certifications']),
                ],
                'skills_matched' => array_values($matched),
                'skills_new' => array_values($fresh),
                // Usage/limit state after this generation — drives the builder's
                // AI usage indicator without a second request.
                'usage' => $result['usage'] ?? $generator->usageSnapshot(),
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/job-posts/ai-usage                                      */
    /* AI usage/limit snapshot for the builder's "Generate with AI"        */
    /* indicator: config state, providers, drafts used today, cool-downs.  */
    /* ------------------------------------------------------------------ */

    public function aiUsage(Request $request, JobContentGenerator $generator): JsonResponse
    {
        if ($request->boolean('clear') || $request->has('refresh')) {
            $generator->clearCooldowns();
        }

        return response()->json([
            'success' => true,
            'data' => $generator->usageSnapshot(),
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/job-posts/stats */
    /* ------------------------------------------------------------------ */

    public function stats(): JsonResponse
    {
        return response()->json([
            'total' => JobPost::count(),
            'open' => JobPost::where('status', 'Open')->count(),
            'draft' => JobPost::where('status', 'Draft')->count(),
            'closed' => JobPost::where('status', 'Closed')->count(),
            'total_vacancies' => (int) JobPost::sum('vacancies'),
            'total_filled' => (int) JobPost::sum('filled_count'),
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* Private helpers */
    /* ------------------------------------------------------------------ */

    /**
     * Fill blank salary_min/max from the position's Core HCM grade band.
     * Explicit builder values always win; blanks inherit the band's min/max
     * so Job Info salary min/max never starts empty when a position with an
     * assigned band is picked. Uses only the existing salary_min/max
     * columns — no extra column on job_posts.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function applyPositionSalaryDefaults(array $data): array
    {
        if (empty($data['position_id'])) {
            return $data;
        }

        $position = \App\Models\Position::with('salaryGrade')
            ->find($data['position_id']);

        $grade = $position?->salaryGrade;
        if (! $grade) {
            return $data;
        }

        if (! array_key_exists('salary_min', $data) || $data['salary_min'] === null || $data['salary_min'] === '') {
            $data['salary_min'] = $grade->min_salary;
        }
        if (! array_key_exists('salary_max', $data) || $data['salary_max'] === null || $data['salary_max'] === '') {
            $data['salary_max'] = $grade->max_salary;
        }

        return $data;
    }

    private function syncPlatforms(JobPost $jobPost, array $platforms): void
    {
        if (\Illuminate\Support\Facades\Schema::hasTable('job_post_platforms')) {
            // Unpublish removed platforms
            JobPostPlatform::where('job_post_id', $jobPost->job_post_id)
                ->whereNotIn('platform', $platforms)
                ->update(['status' => 'unpublished']);

            // Upsert active platforms
            foreach ($platforms as $platform) {
                JobPostPlatform::updateOrCreate(
                    ['job_post_id' => $jobPost->job_post_id, 'platform' => $platform],
                    ['status' => 'published', 'published_at' => now()]
                );
            }
        }

        // Also sync inlined platforms_json on job_posts
        $raw = is_string($jobPost->platforms_json ?? null)
            ? json_decode($jobPost->platforms_json, true)
            : ($jobPost->platforms_json ?? []);

        $current = [];
        foreach (($raw ?? []) as $p) {
            if (isset($p['platform'])) {
                $current[$p['platform']] = $p;
            }
        }

        foreach ($current as $name => &$item) {
            if (!in_array($name, $platforms, true)) {
                $item['status'] = 'unpublished';
            }
        }
        unset($item);

        foreach ($platforms as $platform) {
            if (isset($current[$platform])) {
                $current[$platform]['status'] = 'published';
                $current[$platform]['published_at'] = now()->toISOString();
            } else {
                $current[$platform] = [
                    'job_post_id'  => $jobPost->job_post_id,
                    'platform'     => $platform,
                    'status'       => 'published',
                    'published_at' => now()->toISOString(),
                    'created_at'   => now()->toISOString(),
                ];
            }
        }

        $jobPost->platforms_json = array_values($current);
        $jobPost->save();
    }
}
