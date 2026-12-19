<?php

namespace Modules\ApplicantManagement\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Modules\ApplicantManagement\Http\Requests\StoreAssessmentRequest;
use Modules\ApplicantManagement\Http\Resources\AssessmentResource;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\ApplicantAssessment;

class ApplicantAssessmentController extends Controller
{
    /* ------------------------------------------------------------------ */
    /* GET /api/v1/assessments                                             */
    /* List assessments with optional applicant filter                     */
    /* ------------------------------------------------------------------ */

    public function index(Request $request): JsonResponse
    {
        $query = ApplicantAssessment::with('applicant.jobPost.department')
            ->orderByDesc('evaluation_date')
            ->orderByDesc('evaluation_id');

        if ($applicantId = $request->query('applicant_id')) {
            $query->where('applicant_id', $applicantId);
        }
        if ($outcome = $request->query('outcome')) {
            $query->where('outcome', $outcome);
        }

        $perPage = (int) $request->query('per_page', 15);
        $paginated = $query->paginate($perPage);

        return response()->json([
            'data' => AssessmentResource::collection($paginated->items()),
            'meta' => [
                'current_page' => $paginated->currentPage(),
                'last_page'    => $paginated->lastPage(),
                'per_page'     => $paginated->perPage(),
                'total'        => $paginated->total(),
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/applicants/{applicant}/assessments                     */
    /* Records an assessment; advances applicant stage to "Assessed"       */
    /* ------------------------------------------------------------------ */

    public function store(StoreAssessmentRequest $request, int $applicant): JsonResponse
    {
        $model = Applicant::findOrFail($applicant);

        $data            = $request->validated();
        $data['applicant_id'] = $applicant;
        $round           = $data['round'] ?? 'Initial';

        // Final round requires a passed Initial assessment
        if ($round === 'Final') {
            $initialPassed = ApplicantAssessment::where('applicant_id', $applicant)
                ->where(function ($query) {
                    $query->where('round', 'Initial')->orWhereNull('round');
                })
                ->where('result', 'Passed')
                ->exists();
            if (! $initialPassed) {
                return response()->json(
                    ['message' => 'A passed Initial assessment is required before recording a Final assessment.'],
                    422
                );
            }
        }

        $assessment = ApplicantAssessment::create($data);

        // Advance applicant stage or reject on failure
        if (($data['result'] ?? null) === 'Failed') {
            $model->update([
                'stage'              => 'Rejected',
                'status'             => 'not-fit',
                'rejected_at'        => now(),
                'cooldown_lifted_at' => null,
            ]);
        } elseif ($round === 'Initial' && in_array($model->stage, ['Screened', 'Interview Scheduled'])) {
            // Only Initial round advances stage to Assessed; Final round keeps Final Interview
            $model->update(['stage' => 'Assessed']);
        }

        // Update fit_score from Initial round only
        if (isset($data['total_score']) && $round === 'Initial') {
            $model->update(['fit_score' => $data['total_score']]);
        }

        \App\Services\AuditLogger::log(
            action: 'Interview Assessment Completed',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Assessment',
            targetId: (string) $assessment->assessment_id,
            details: "Recorded interview assessment for {$model->name} with total score {$assessment->total_score}%" .
                ($assessment->result ? " and verdict {$assessment->result}" : "") .
                " — overall evaluation: {$assessment->outcome}."
        );

        // Helpful-only: intermediate interview assessment scores are audit-only
        // (audit log above) + email to applicant. No bell to avoid spam.

        return response()->json(new AssessmentResource($assessment), 201);
    }

    /* ------------------------------------------------------------------ */
    /* PUT /api/v1/assessments/{assessment}                                */
    /* ------------------------------------------------------------------ */

    public function update(Request $request, int $assessment): JsonResponse
    {
        $model = ApplicantAssessment::findOrFail($assessment);

        $data = $request->validate([
            'scores_json'  => ['nullable', 'array'],
            'comments_json'=> ['nullable', 'array'],
            'total_score'  => ['nullable', 'numeric', 'min:0', 'max:100'],
            'outcome'      => ['sometimes', 'string', 'in:Recommended,Hold,Not Recommended'],
            'result'       => ['nullable', 'string', 'in:Passed,Failed'],
            'remarks'      => ['nullable', 'string'],
        ]);

        $model->update($data);

        // Only the Initial round feeds the resume ranking score; a Final round
        // assessment must never overwrite it.
        $round = $model->round ?? 'Initial';
        if (isset($data['total_score']) && $round === 'Initial') {
            $model->applicant->update(['fit_score' => $data['total_score']]);
        }

        // Editing a recorded result to Failed rejects the applicant, matching store().
        if (($data['result'] ?? null) === 'Failed' && $model->applicant->stage !== 'Rejected') {
            $model->applicant->update([
                'stage'              => 'Rejected',
                'status'             => 'not-fit',
                'rejected_at'        => now(),
                'cooldown_lifted_at' => null,
            ]);
        }

        return response()->json(new AssessmentResource($model));
    }
}
