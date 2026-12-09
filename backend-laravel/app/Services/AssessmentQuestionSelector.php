<?php

namespace App\Services;

use App\Models\Position;
use App\Models\PositionAssessmentQuestion;
use Illuminate\Support\Collection;

/**
 * Selects a random subset of assessment questions from a position's bank,
 * organized in consecutive sections by category.
 */
class AssessmentQuestionSelector
{
    /**
     * Select questions for an assessment test.
     *
     * Questions are drawn in consecutive sections of up to 5 from one category,
     * then up to 5 from the next. The starting category is random among active
     * categories. Each section draws randomly from that category without
     * repetition. When a category has fewer than 5 active questions, the section
     * is shorter and the next category follows immediately.
     *
     * @return array{questions: array, error?: string}
     */
    public function selectForTest(Position $position, int $count = 10): array
    {
        $count = max(1, min($count, 20));

        // Get all active questions, indexed by category.
        $allQuestions = PositionAssessmentQuestion::where('position_id', $position->position_id)
            ->where('is_active', true)
            ->get();

        if ($allQuestions->isEmpty()) {
            return [
                'questions' => [],
                'error' => 'This position has no assessment questions yet. Add or generate them in Core HCM → Edit Position → Assessment Questions.',
            ];
        }

        // Group by category.
        $byCategory = $allQuestions->groupBy('category')->sortKeys();

        if ($byCategory->isEmpty()) {
            return [
                'questions' => [],
                'error' => 'No active questions available.',
            ];
        }

        // Pick a random starting category.
        $categories = $byCategory->keys()->all();
        $startIndex = array_rand($categories);
        
        // Reorder categories to start from the random one and wrap around.
        $orderedCategories = [];
        for ($i = 0; $i < count($categories); $i++) {
            $orderedCategories[] = $categories[($startIndex + $i) % count($categories)];
        }

        // Draw questions in sections of up to 5 per category.
        $selected = [];
        $sectionSize = 5;

        foreach ($orderedCategories as $category) {
            if (count($selected) >= $count) {
                break;
            }

            $categoryQuestions = $byCategory->get($category);
            $needed = min($sectionSize, $count - count($selected), $categoryQuestions->count());

            // Random draw from this category.
            $drawn = $categoryQuestions->random(min($needed, $categoryQuestions->count()));
            
            foreach ($drawn as $question) {
                $selected[] = [
                    'title' => $question->title,
                    'category' => $question->category,
                    'scenario' => $question->scenario,
                    'options' => $question->options_json,
                    'correctIndex' => $question->correct_index,
                    'points' => (float) $question->points,
                ];

                if (count($selected) >= $count) {
                    break;
                }
            }
        }

        // If we still need more questions and haven't exhausted the bank, wrap again.
        while (count($selected) < $count && count($selected) < $allQuestions->count()) {
            foreach ($orderedCategories as $category) {
                if (count($selected) >= $count) {
                    break 2;
                }

                $categoryQuestions = $byCategory->get($category);
                
                // Find questions not yet selected.
                $alreadySelected = collect($selected)->pluck('title')->all();
                $available = $categoryQuestions->filter(function ($q) use ($alreadySelected) {
                    return !in_array($q->title, $alreadySelected, true);
                });

                if ($available->isEmpty()) {
                    continue;
                }

                $needed = min($sectionSize, $count - count($selected));
                $drawn = $available->random(min($needed, $available->count()));

                foreach ($drawn as $question) {
                    $selected[] = [
                        'title' => $question->title,
                        'category' => $question->category,
                        'scenario' => $question->scenario,
                        'options' => $question->options_json,
                        'correctIndex' => $question->correct_index,
                        'points' => (float) $question->points,
                    ];

                    if (count($selected) >= $count) {
                        break 2;
                    }
                }
            }
        }

        // Sort by category to keep sections together in the snapshot.
        $grouped = collect($selected)->groupBy('category');
        $final = [];
        
        foreach ($orderedCategories as $category) {
            if ($grouped->has($category)) {
                foreach ($grouped->get($category) as $question) {
                    $final[] = $question;
                }
            }
        }

        return ['questions' => $final];
    }
}
