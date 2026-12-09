<?php

namespace App\Services;

use App\Models\Position;
use Illuminate\Support\Str;
use Modules\RecruitmentManagement\Models\JobPost;

/**
 * Generates scenario-based assessment questions for a position, grounded in that
 * position's job post. Reuses the LmsQuizGenerator provider chain (Groq,
 * OpenRouter, Gemini) but produces the question bank shape instead of LMS quizzes.
 *
 * Unlike LMS quizzes, assessment questions have no deterministic cloze fallback:
 * when all providers fail, the endpoint returns a 422 so HR writes questions manually.
 */
class AssessmentQuestionGenerator extends LmsQuizGenerator
{
    /**
     * Generate assessment questions for a position, grounded in its job post.
     *
     * @return array{ok:bool,questions?:list<array{title:string,category:string,scenario:string|null,options:list<string>,correct_index:int,points:float}>,generated_by?:string,via?:array,error?:string,code?:string}
     */
    public function forPosition(Position $position, int $count = 10): array
    {
        $count = max(5, min($count, 20));

        // Find the latest job post for this position (soft-deleted excluded).
        $jobPost = JobPost::where('position_id', $position->position_id)
            ->orderBy('created_at', 'desc')
            ->first();

        if (! $jobPost) {
            return [
                'ok' => false,
                'error' => 'Publish a job post for this position first — the AI drafts questions from its responsibilities and skills.',
                'code' => 'no_job_post',
            ];
        }

        // Build grounding text from the job post fields.
        $grounding = $this->buildGroundingText($position, $jobPost);

        if (trim($grounding) === '') {
            return [
                'ok' => false,
                'error' => 'The job post has no usable content. Add responsibilities, qualifications, or skills first.',
                'code' => 'empty_job_post',
            ];
        }

        $this->deadline = microtime(true) + $this->budgetSeconds;
        $this->attemptTimeout = null;

        if (! $this->isConfigured()) {
            return [
                'ok' => false,
                'error' => 'No AI provider is configured. Check CHAT_GROQ_API_KEY, CHAT_OPENROUTER_API_KEY, or GEMINI_API_KEY.',
                'code' => 'no_provider',
            ];
        }

        $prompt = $this->buildAssessmentPrompt($position, $grounding, $count);
        $result = $this->providerChain($prompt, $count);

        if (! $result['ok']) {
            return $result;
        }

        // The assessment endpoint expects the full output, not partial sets.
        if (count($result['questions']) < 3) {
            return [
                'ok' => false,
                'error' => $result['error'] ?? 'The AI returned fewer than 3 valid questions.',
                'code' => $result['code'] ?? 'insufficient_questions',
            ];
        }

        return $result;
    }

    /**
     * Build grounding text from position and job post.
     */
    protected function buildGroundingText(Position $position, JobPost $jobPost): string
    {
        $parts = [];

        if ($jobPost->summary && trim($jobPost->summary) !== '') {
            $parts[] = 'Summary: ' . trim($jobPost->summary);
        }

        if ($jobPost->description && trim($jobPost->description) !== '') {
            $parts[] = 'Description: ' . trim($jobPost->description);
        }

        if (is_array($jobPost->responsibilities_json) && count($jobPost->responsibilities_json) > 0) {
            $responsibilities = array_map(fn($r) => '- ' . $r, $jobPost->responsibilities_json);
            $parts[] = 'Responsibilities:' . "\n" . implode("\n", $responsibilities);
        }

        if (is_array($jobPost->qualifications_json) && count($jobPost->qualifications_json) > 0) {
            $qualifications = array_map(fn($q) => '- ' . $q, $jobPost->qualifications_json);
            $parts[] = 'Qualifications:' . "\n" . implode("\n", $qualifications);
        }

        if (is_array($jobPost->skills_json) && count($jobPost->skills_json) > 0) {
            $skills = array_map(fn($s) => '- ' . $s, $jobPost->skills_json);
            $parts[] = 'Skills:' . "\n" . implode("\n", $skills);
        }

        return implode("\n\n", $parts);
    }

    /**
     * Build the AI prompt for assessment question generation.
     */
    protected function buildAssessmentPrompt(Position $position, string $grounding, int $count): string
    {
        $excerpt = mb_substr($grounding, 0, 10000);

        return implode("\n", [
            'You are an instructional designer for Oxford Suites Makati, a premier all-suite hotel in Makati.',
            'Create ' . $count . ' scenario-based assessment questions for the position: ' . $position->title . '.',
            ($position->department ? 'Department: ' . $position->department->name . '.' : ''),
            ($position->level ? 'Level: ' . $position->level . '.' : ''),
            '',
            'First, generate 3-5 short, role-appropriate category names (e.g., for a restaurant role: "Guest Service", "Food Safety & Sanitation", "Menu & Service Knowledge", "Teamwork", "Problem Solving"). Each question will be tagged with one of these categories.',
            '',
            'Then create ' . $count . ' workplace scenario questions, spreading them across your categories. Each category must have at least one question.',
            '',
            'Return ONLY a JSON object with this exact shape:',
            '{"categories":["Category 1","Category 2","Category 3"],"questions":[{"title":"...","category":"...","scenario":"...","options":["...","...","...","..."],"correct_index":0}]}',
            '',
            'Rules for each question:',
            '1. title: Short label (max 80 characters) describing what the question tests.',
            '2. category: One of the categories you generated. Spread questions across all categories.',
            '3. scenario: A realistic workplace situation (2-3 sentences) this role would face.',
            '4. options: Exactly 4 plausible response options. Test judgment, guest service, safety, teamwork, or role procedures.',
            '5. correct_index: 0-based index of the best answer (0-3).',
            '6. Ground EVERY question strictly in the job post below. No outside knowledge, no trivia.',
            '7. No "all of the above" or "none of the above".',
            '8. Professional Philippine English. No markdown, no extra keys.',
            '',
            'JOB POST:',
            '"""',
            $excerpt,
            '"""',
        ]);
    }

    /**
     * Override normalizeQuestions to produce assessment bank shape instead of LMS shape.
     *
     * @return list<array{title:string,category:string,scenario:string|null,options:list<string>,correct_index:int,points:float}>
     */
    protected function normalizeQuestions(array $raw, int $count): array
    {
        // Extract categories if provided by the model.
        $categories = [];
        if (isset($raw['categories']) && is_array($raw['categories'])) {
            $categories = array_values(array_filter(
                array_map(fn($c) => trim((string) $c), $raw['categories']),
                fn($c) => $c !== '' && mb_strlen($c) <= 80
            ));
        }

        $items = $raw['questions'] ?? $raw;
        if (! is_array($items)) {
            return [];
        }

        $out = [];
        $seen = [];

        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }

            $title = trim((string) ($item['title'] ?? $item['question'] ?? ''));
            $category = trim((string) ($item['category'] ?? 'Role Knowledge'));
            $scenario = isset($item['scenario']) ? trim((string) $item['scenario']) : null;

            $options = $item['options'] ?? [];
            if (is_string($options)) {
                $options = preg_split('/\r?\n/', $options) ?: [];
            }
            if (! is_array($options)) {
                continue;
            }

            $options = array_values(array_filter(
                array_map(fn($o) => trim((string) $o), $options),
                fn($o) => $o !== ''
            ));
            $options = array_slice($options, 0, 4);

            $correct = (int) ($item['correct_index'] ?? -1);

            // Validation: title required, exactly 4 distinct options, valid correct_index.
            if ($title === '' || count($options) !== 4 || count(array_unique($options)) !== 4 || $correct < 0 || $correct > 3) {
                continue;
            }

            // Reject duplicates by title.
            $key = Str::lower($title);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;

            $out[] = [
                'title' => mb_substr($title, 0, 190),
                'category' => mb_substr($category !== '' ? $category : 'Role Knowledge', 0, 80),
                'scenario' => $scenario !== null && $scenario !== '' ? mb_substr($scenario, 0, 1000) : null,
                'options' => array_map(fn($o) => mb_substr($o, 0, 300), $options),
                'correct_index' => $correct,
                'points' => 20.0,
            ];

            if (count($out) >= $count) {
                break;
            }
        }

        return $out;
    }

    /**
     * Override withIds to return assessment questions without IDs (the bank
     * assigns question_id on insert).
     */
    protected function withIds(array $questions): array
    {
        return $questions;
    }
}
