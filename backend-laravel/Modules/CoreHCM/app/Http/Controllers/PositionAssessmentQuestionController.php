<?php

namespace Modules\CoreHCM\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\Position;
use App\Models\PositionAssessmentQuestion;
use App\Services\AiUsageTracker;
use App\Services\AssessmentQuestionGenerator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class PositionAssessmentQuestionController extends Controller
{
    public function __construct(
        protected AssessmentQuestionGenerator $generator
    ) {}

    /**
     * List all assessment questions for a position.
     */
    public function index(Position $position): JsonResponse
    {
        Gate::authorize('viewAny', [PositionAssessmentQuestion::class, $position]);

        $questions = $position->assessmentQuestions()
            ->orderBy('category')
            ->orderBy('created_at')
            ->get()
            ->map(fn (PositionAssessmentQuestion $q) => [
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
            'active_count' => $questions->where('is_active', true)->count(),
            'total_count' => $questions->count(),
        ]);
    }

    /**
     * Create a new assessment question.
     */
    public function store(Request $request, Position $position): JsonResponse
    {
        Gate::authorize('create', [PositionAssessmentQuestion::class, $position]);

        $validated = $request->validate([
            'title' => 'required|string|max:190',
            'category' => 'nullable|string|max:80',
            'scenario' => 'nullable|string',
            'options' => 'required|array|size:4',
            'options.*' => 'required|string|distinct',
            'correct_index' => 'required|integer|min:0|max:3',
            'points' => 'nullable|numeric|min:0|max:100',
            'is_active' => 'nullable|boolean',
        ]);

        $question = new PositionAssessmentQuestion([
            'position_id' => $position->position_id,
            'title' => $validated['title'],
            'category' => $validated['category'] ?? 'Role Knowledge',
            'scenario' => $validated['scenario'] ?? null,
            'options_json' => $validated['options'],
            'correct_index' => $validated['correct_index'],
            'points' => $validated['points'] ?? 20.00,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        $question->save();

        return response()->json([
            'message' => 'Assessment question created.',
            'question' => [
                'question_id' => $question->question_id,
                'title' => $question->title,
                'category' => $question->category,
                'scenario' => $question->scenario,
                'options' => $question->options_json,
                'correct_index' => $question->correct_index,
                'points' => $question->points,
                'is_active' => $question->is_active,
                'created_at' => $question->created_at?->toIso8601String(),
            ],
        ], 201);
    }

    /**
     * Update an existing assessment question.
     */
    public function update(Request $request, PositionAssessmentQuestion $question): JsonResponse
    {
        Gate::authorize('update', $question);

        $validated = $request->validate([
            'title' => 'sometimes|required|string|max:190',
            'category' => 'nullable|string|max:80',
            'scenario' => 'nullable|string',
            'options' => 'sometimes|required|array|size:4',
            'options.*' => 'required|string|distinct',
            'correct_index' => 'sometimes|required|integer|min:0|max:3',
            'points' => 'nullable|numeric|min:0|max:100',
            'is_active' => 'nullable|boolean',
        ]);

        if (isset($validated['options_json'])) {
            $validated['options_json'] = $validated['options'];
            unset($validated['options']);
        }

        if (isset($validated['options'])) {
            $validated['options_json'] = $validated['options'];
            unset($validated['options']);
        }

        $question->fill($validated);
        $question->save();

        return response()->json([
            'message' => 'Assessment question updated.',
            'question' => [
                'question_id' => $question->question_id,
                'title' => $question->title,
                'category' => $question->category,
                'scenario' => $question->scenario,
                'options' => $question->options_json,
                'correct_index' => $question->correct_index,
                'points' => $question->points,
                'is_active' => $question->is_active,
                'updated_at' => $question->updated_at?->toIso8601String(),
            ],
        ]);
    }

    /**
     * Delete an assessment question.
     */
    public function destroy(PositionAssessmentQuestion $question): JsonResponse
    {
        Gate::authorize('delete', $question);

        $questionId = $question->question_id;
        $question->delete();

        return response()->json([
            'message' => 'Assessment question deleted.',
            'question_id' => $questionId,
        ]);
    }

    /**
     * Save multiple questions in a single request (for AI-generated drafts).
     */
    public function bulkStore(Request $request, Position $position): JsonResponse
    {
        Gate::authorize('create', [PositionAssessmentQuestion::class, $position]);

        $validated = $request->validate([
            'questions' => 'required|array|min:1',
            'questions.*.title' => 'required|string|max:190',
            'questions.*.category' => 'nullable|string|max:80',
            'questions.*.scenario' => 'nullable|string',
            'questions.*.options' => 'required|array|size:4',
            'questions.*.options.*' => 'required|string|distinct',
            'questions.*.correct_index' => 'required|integer|min:0|max:3',
            'questions.*.points' => 'nullable|numeric|min:0|max:100',
            'questions.*.is_active' => 'nullable|boolean',
        ]);

        $created = [];

        DB::transaction(function () use ($position, $validated, &$created) {
            foreach ($validated['questions'] as $data) {
                $question = new PositionAssessmentQuestion([
                    'position_id' => $position->position_id,
                    'title' => $data['title'],
                    'category' => $data['category'] ?? 'Role Knowledge',
                    'scenario' => $data['scenario'] ?? null,
                    'options_json' => $data['options'],
                    'correct_index' => $data['correct_index'],
                    'points' => $data['points'] ?? 20.00,
                    'is_active' => $data['is_active'] ?? true,
                ]);

                $question->save();
                $created[] = $question;
            }
        });

        return response()->json([
            'message' => count($created) . ' assessment questions created.',
            'questions' => collect($created)->map(fn (PositionAssessmentQuestion $q) => [
                'question_id' => $q->question_id,
                'title' => $q->title,
                'category' => $q->category,
                'scenario' => $q->scenario,
                'options' => $q->options_json,
                'correct_index' => $q->correct_index,
                'points' => $q->points,
                'is_active' => $q->is_active,
            ]),
        ], 201);
    }

    /**
     * Generate a draft of assessment questions using AI.
     */
    public function generate(Request $request, Position $position): JsonResponse
    {
        Gate::authorize('create', [PositionAssessmentQuestion::class, $position]);

        $validated = $request->validate([
            'count' => 'nullable|integer|min:5|max:20',
        ]);

        $count = $validated['count'] ?? 10;

        // Settings switch / daily cap for the AI question generator.
        $tracker = app(AiUsageTracker::class);
        if (($blocked = $tracker->blocked('assessment_questions')) !== null) {
            return response()->json([
                'message' => $blocked === 'disabled'
                    ? 'AI question generation is turned off in Settings. An admin can re-enable it under Settings > AI Features.'
                    : "Today's AI question limit has been reached. It resets after midnight — write questions manually meanwhile.",
                'code' => $blocked === 'disabled' ? 'ai_disabled' : 'daily_limit',
            ], 422);
        }

        try {
            $result = $this->generator->forPosition($position, $count);

            if (! $result['ok']) {
                $tracker->record('assessment_questions', 'failure');
                return response()->json([
                    'message' => $result['error'] ?? 'AI generation failed.',
                    'code' => $result['code'] ?? 'generation_failed',
                ], 422);
            }

            $tracker->record('assessment_questions', 'success', (int) ($result['tokens'] ?? 0), $result['via']['service'] ?? ($result['generated_by'] ?? null), $result['via']['model'] ?? null);

            return response()->json([
                'message' => 'Draft questions generated.',
                'questions' => $result['questions'],
                'generated_by' => $result['generated_by'] ?? null,
                'via' => $result['via'] ?? null,
            ]);
        } catch (\Throwable $e) {
            Log::error('Assessment question generation error', [
                'position_id' => $position->position_id,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'An error occurred during generation: ' . $e->getMessage(),
                'code' => 'server_error',
            ], 500);
        }
    }
}
