<?php

namespace Modules\ApplicantManagement\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Mail\AssessmentTestInviteMail;
use App\Mail\AssessmentTestResultMail;
use App\Services\AssessmentQuestionSelector;
use App\Services\AuditLogger;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\AssessmentInvite;
use Modules\ApplicantManagement\Models\AssessmentTest;

class AssessmentInviteController extends Controller
{
    /** Default lifetime of a test link (days) when the caller does not set one. */
    private const DEFAULT_EXPIRY_DAYS = 7;

    public function __construct(
        protected AssessmentQuestionSelector $questionSelector
    ) {}

    /* GET /api/v1/assessment-invites?applicant_id= — staff view of links. */
    public function index(Request $request): JsonResponse
    {
        $query = AssessmentInvite::with('applicant.jobPost')->orderByDesc('evaluation_id');

        if ($applicantId = $request->query('applicant_id')) {
            $query->where('applicant_id', $applicantId);
        }

        return response()->json([
            'data' => $query->get()->map(fn (AssessmentInvite $i) => $this->summarize($i, true))->all(),
        ]);
    }

    /* GET /api/v1/applicants/{applicant}/assessment-questions — active bank
     * for the staff-run assessment. Applicant Management users can read the
     * bank without Core HCM access; the answer key is needed to auto-score. */
    public function bank(int $applicant): JsonResponse
    {
        $model = Applicant::with('jobPost.position')->findOrFail($applicant);
        $position = $model->jobPost?->position;

        if (! $position) {
            return response()->json([
                'message' => 'This applicant has no associated position.',
            ], 422);
        }

        $questions = $position->assessmentQuestions()
            ->where('is_active', true)
            ->orderBy('category')
            ->orderBy('created_at')
            ->get()
            ->map(fn ($q) => [
                'question_id' => $q->question_id,
                'title' => $q->title,
                'category' => $q->category,
                'scenario' => $q->scenario,
                'options' => $q->options_json,
                'correct_index' => $q->correct_index,
                'points' => $q->points,
                'is_active' => $q->is_active,
                'created_at' => $q->created_at?->toIso8601String(),
                'updated_at' => $q->updated_at?->toIso8601String(),
            ]);

        return response()->json([
            'position_id' => $position->position_id,
            'position_title' => $position->title,
            'questions' => $questions,
        ]);
    }

    /* POST /api/v1/applicants/{applicant}/assessment-invites
     * Generates a single-use link the APPLICANT opens (no login) to take the
     * assessment test and emails it to them. Questions are drawn from the
     * position's assessment bank. */
    public function store(Request $request, int $applicant): JsonResponse
    {
        if (! \Modules\ApplicantManagement\Services\AssessmentConfig::assessmentTestEnabled()) {
            return response()->json([
                'message' => 'Assessment tests are disabled in Core HCM settings. Enable them in Core HCM to generate test links.',
            ], 422);
        }

        $model = Applicant::with('jobPost.position')->findOrFail($applicant);

        // Position gate: only candidates for positions requiring assessment test
        // may take the assessment test.
        if (! \Modules\ApplicantManagement\Services\AssessmentRequirement::required($model->jobPost, null, $model->jobPost?->position)) {
            return response()->json([
                'message' => 'This position does not require an assessment test. Enable "Requires Assessment" on the position in Core HCM.',
            ], 422);
        }

        if ($model->stage !== 'Assessment Test') {
            $assessment = $model->assessment()->first();
            if (! $assessment || $assessment->result !== 'Passed') {
                return response()->json([
                    'message' => 'This candidate cannot take the assessment test until their interview assessment is recorded and marked Passed.',
                ], 422);
            }
        }

        // Resolve the position from the applicant's job post.
        $position = $model->jobPost?->position;
        if (! $position) {
            return response()->json([
                'message' => 'This applicant has no associated position.',
            ], 422);
        }

        $data = $request->validate([
            'count'            => ['nullable', 'integer', 'min:1', 'max:20'],
            'test_title'       => ['nullable', 'string', 'max:190'],
            'passing_score'    => ['nullable', 'numeric', 'min:0', 'max:100'],
            'expires_in_days'  => ['nullable', 'integer', 'min:1', 'max:90'],
        ]);

        $count = (int) ($data['count'] ?? 10);
        $testTitle = $data['test_title'] ?? ($position->title . ' — Job Knowledge Test');
        $passingScore = $data['passing_score'] ?? 75.00;

        // Draw questions from the position bank.
        $selection = $this->questionSelector->selectForTest($position, $count);

        if (isset($selection['error'])) {
            return response()->json([
                'message' => $selection['error'],
            ], 422);
        }

        $questions = $selection['questions'];

        if (empty($questions)) {
            return response()->json([
                'message' => 'This position has no assessment questions yet. Add or generate them in Core HCM → Edit Position → Assessment Questions.',
            ], 422);
        }

        $expiryDays = (int) ($data['expires_in_days'] ?? self::DEFAULT_EXPIRY_DAYS);

        $invite = AssessmentInvite::create([
            'token'              => Str::random(48),
            'applicant_id'       => $applicant,
            'created_by_user_id' => auth('sanctum')->user()?->system_user_id,
            'test_title'         => $testTitle,
            'questions_json'     => $questions,
            'passing_score'      => $passingScore,
            'status'             => 'Pending',
            'expires_at'         => now()->addDays($expiryDays),
        ]);

        AuditLogger::log(
            action: 'Assessment Test Link Generated',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Assessment Invite',
            targetId: (string) $invite->assessment_invite_id,
            details: "Generated a secure assessment test link for {$model->name} (\"{$invite->test_title}\"), valid for {$expiryDays} days."
        );

        // Email the single-use test link to the applicant automatically.
        $testUrl   = $this->testUrl($invite);
        $emailSent = false;

        if ($model->email) {
            try {
                Mail::to($model->email)->send(new AssessmentTestInviteMail(
                    recipientEmail: $model->email,
                    applicantName: $model->name,
                    position: $model->jobPost?->title ?? 'Position',
                    testTitle: $invite->test_title,
                    testUrl: $testUrl,
                    passingScore: (float) $invite->passing_score,
                    expiresAt: $invite->expires_at?->format('F j, Y g:i A'),
                ));
                $emailSent = true;
            } catch (\Throwable $e) {
                Log::warning("Failed to send assessment test link to {$model->email}: ".$e->getMessage());
            }
        }

        return response()->json(
            $this->summarize($invite->load('applicant.jobPost'), false) + [
                'test_url'   => $testUrl,
                'email_sent' => $emailSent,
            ],
            201
        );
    }

    /* GET /api/v1/assessment-invites/{token} — PUBLIC (no auth).
     * Returns the applicant-facing test (correct answers stripped). */
    public function show(string $token): JsonResponse
    {
        $invite = AssessmentInvite::with('applicant.jobPost')->where('token', $token)->first();

        if (! $invite) {
            return response()->json(['message' => 'This assessment test link is invalid.'], 404);
        }

        $this->expireIfStale($invite);

        return response()->json([
            'data' => [
                'status'          => $invite->status,
                'test_title'      => $invite->test_title,
                'passing_score'   => (float) $invite->passing_score,
                'expires_at'      => $invite->expires_at?->toIso8601String(),
                'submitted_at'    => $invite->submitted_at?->toIso8601String(),
                'total_score'     => $invite->total_score !== null ? (float) $invite->total_score : null,
                'result'          => $invite->result,
                'applicant_name'  => $invite->applicant?->name,
                'position'        => $invite->applicant?->jobPost?->title,
                // Never leak the answer key to the browser.
                'questions'       => collect($invite->questions_json ?? [])->map(fn ($q) => [
                    'title'    => $q['title'] ?? '',
                    'category' => $q['category'] ?? 'Role Knowledge',
                    'scenario' => $q['scenario'] ?? '',
                    'options'  => array_values($q['options'] ?? []),
                    'points'   => (float) ($q['points'] ?? 0),
                ])->all(),
            ],
        ]);
    }

    /* POST /api/v1/assessment-invites/{token}/submit — PUBLIC (no auth).
     * Scores the applicant's answers server-side, records the assessment test
     * and advances the applicant stage. */
    public function submit(Request $request, string $token): JsonResponse
    {
        $invite = AssessmentInvite::with('applicant.jobPost')->where('token', $token)->first();

        if (! $invite) {
            return response()->json(['message' => 'This assessment test link is invalid.'], 404);
        }

        $this->expireIfStale($invite);

        if ($invite->status === 'Expired') {
            return response()->json(['message' => 'This assessment test link has expired. Ask the recruiter for a new link.'], 422);
        }

        // Idempotent: a resubmit / refresh returns the already-recorded result.
        if ($invite->status === 'Completed') {
            return response()->json([
                'message'     => 'This assessment test was already submitted.',
                'total_score' => $invite->total_score !== null ? (float) $invite->total_score : null,
                'result'      => $invite->result,
            ]);
        }

        $data = $request->validate([
            'answers'   => ['required', 'array'],
            'answers.*' => ['nullable', 'integer', 'min:0'],
        ]);

        $questions = $invite->questions_json ?? [];
        $answers   = $data['answers'];

        $earnedTotal = 0.0;
        $maxTotal    = 0.0;
        $scores      = [];
        foreach ($questions as $idx => $q) {
            $points = (float) ($q['points'] ?? 0);
            $maxTotal += $points;
            $correct = isset($answers[$idx]) && (int) $answers[$idx] === (int) ($q['correctIndex'] ?? -1);
            $scores[$idx] = $correct ? $points : 0;
            if ($correct) {
                $earnedTotal += $points;
            }
        }

        $total  = $maxTotal > 0 ? round(($earnedTotal / $maxTotal) * 100, 2) : 0.0;
        $result = $total >= (float) $invite->passing_score ? 'Passed' : 'Failed';

        $applicant = $invite->applicant;
        $questionRows = collect($questions)->map(fn ($q) => [
            'question' => trim(($q['title'] ?? '').' — '.($q['scenario'] ?? ''), " —"),
            'points'   => (float) ($q['points'] ?? 0),
        ])->all();

        AssessmentTest::create([
            'applicant_id'     => $invite->applicant_id,
            'assessor_user_id' => $invite->created_by_user_id,
            'test_title'       => $invite->test_title,
            'questions_json'   => $questionRows,
            'scores_json'      => $scores,
            'total_score'      => $total,
            'passing_score'    => $invite->passing_score,
            'result'           => $result,
            'test_date'        => now()->toDateString(),
            'remarks'          => 'Answered by the applicant through the secure test link.',
        ]);

        $invite->update([
            'answers_json' => $answers,
            'total_score'  => $total,
            'result'       => $result,
            'status'       => 'Completed',
            'submitted_at' => now(),
        ]);

        // Advance applicant stage or reject on failure — matching AssessmentTestController.
        if ($applicant) {
            if ($result === 'Failed') {
                $applicant->update([
                    'stage'              => 'Rejected',
                    'status'             => 'not-fit',
                    'rejected_at'        => now(),
                    'cooldown_lifted_at' => null,
                ]);
            } elseif (in_array($applicant->stage, ['Screened', 'Interview Scheduled', 'Assessed', 'Accepted', 'Practical Test'], true)) {
                $applicant->update(['stage' => 'Assessment Test']);
            }
        }

        $name = $applicant?->name ?? 'Applicant';
        AuditLogger::log(
            action: 'Assessment Test Recorded',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Assessment Test',
            targetId: (string) $invite->assessment_invite_id,
            details: "Applicant {$name} submitted assessment test \"{$invite->test_title}\" via a secure link with score {$total}% and result {$result}."
        );

        // Helpful-only: applicant link submissions stay in audit log + email.
        // No bell for intermediate steps.

        // Email the applicant their score right after they submit the test.
        if ($applicant?->email) {
            try {
                Mail::to($applicant->email)->send(new AssessmentTestResultMail(
                    recipientEmail: $applicant->email,
                    applicantName: $applicant->name,
                    position: $applicant->jobPost?->title ?? 'Position',
                    testTitle: $invite->test_title,
                    totalScore: (float) $total,
                    result: $result,
                    passingScore: (float) $invite->passing_score,
                ));
            } catch (\Throwable $e) {
                Log::warning("Failed to send assessment test score to {$applicant->email}: ".$e->getMessage());
            }
        }

        return response()->json([
            'message'     => 'Your assessment test was submitted successfully.',
            'total_score' => $total,
            'result'      => $result,
        ]);
    }

    /* ------------------------------------------------------------------ */

    /** Public applicant-facing URL for an invite (no login required). */
    private function testUrl(AssessmentInvite $invite): string
    {
        $base = rtrim((string) config('app.frontend_url'), '/');
        if ($base === '') {
            $base = rtrim((string) config('app.url'), '/');
        }

        return $base.'/assessment-test/'.$invite->token;
    }

    /** Marks a pending invite as Expired once its expiry time has passed. */
    private function expireIfStale(AssessmentInvite $invite): void
    {
        if (
            $invite->status === 'Pending'
            && $invite->expires_at !== null
            && $invite->expires_at->isPast()
        ) {
            $invite->update(['status' => 'Expired']);
        }
    }

    /** Staff-facing summary of an invite (includes the token to build the URL). */
    private function summarize(AssessmentInvite $invite, bool $includeDetails = false): array
    {
        $summary = [
            'assessment_invite_id' => $invite->assessment_invite_id,
            'token'                => $invite->token,
            'test_url'             => $this->testUrl($invite),
            'applicant_id'         => $invite->applicant_id,
            'applicant_name'       => $invite->applicant?->name,
            'position'             => $invite->applicant?->jobPost?->title,
            'test_title'           => $invite->test_title,
            'passing_score'        => (float) $invite->passing_score,
            'total_score'          => $invite->total_score !== null ? (float) $invite->total_score : null,
            'result'               => $invite->result,
            'status'               => $invite->status,
            'expires_at'           => $invite->expires_at?->toIso8601String(),
            'submitted_at'         => $invite->submitted_at?->toIso8601String(),
            'created_at'           => $invite->created_at?->toIso8601String(),
        ];

        // Include questions and answers for completed tests when viewing from staff list.
        if ($includeDetails && $invite->status === 'Completed') {
            $summary['questions'] = $invite->questions_json;
            $summary['answers'] = $invite->answers_json;
        }

        return $summary;
    }
}
