<?php
namespace Tests\Unit\Services;
use App\Models\Department;
use App\Models\Position;
use App\Models\PositionAssessmentQuestion;
use App\Services\AssessmentQuestionSelector;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class AssessmentQuestionSelectorTest extends TestCase
{
    use RefreshesSeededDatabase;
    private function makePosition(): Position
    {
        $department = Department::first() ?? Department::create(['name' => 'Unit Test Department', 'description' => 'Test']);
        return Position::create([
            'position_code' => 'UT-SEL-001', 'title' => 'Unit Selector Position',
            'department_id' => $department->department_id,
            'level' => 'Entry', 'headcount' => 1, 'filled_count' => 0, 'requires_assessment' => true,
        ]);
    }
    private function addQuestion(Position $p, string $title, string $category): void
    {
        PositionAssessmentQuestion::create([
            'position_id' => $p->position_id, 'title' => $title, 'category' => $category,
            'scenario' => 'Scenario for ' . $title,
            'options_json' => ['A', 'B', 'C', 'D'], 'correct_index' => 1, 'points' => 20, 'is_active' => true,
        ]);
    }
    public function test_empty_bank_returns_typed_error(): void
    {
        $result = (new AssessmentQuestionSelector())->selectForTest($this->makePosition());
        $this->assertSame([], $result['questions']);
        $this->assertArrayHasKey('error', $result);
    }
    public function test_selects_requested_count_without_duplicates(): void
    {
        $p = $this->makePosition();
        foreach (range(1, 4) as $i) { $this->addQuestion($p, "Guest Service {$i}", 'Guest Service'); }
        foreach (range(1, 4) as $i) { $this->addQuestion($p, "Safety {$i}", 'Safety'); }
        $result = (new AssessmentQuestionSelector())->selectForTest($p, 5);
        $this->assertCount(5, $result['questions']);
        $titles = array_column($result['questions'], 'title');
        $this->assertCount(5, array_unique($titles));
        foreach ($result['questions'] as $q) {
            $this->assertArrayHasKey('options', $q);
            $this->assertArrayHasKey('correctIndex', $q);
            $this->assertSame(20.0, $q['points']);
        }
    }
}
