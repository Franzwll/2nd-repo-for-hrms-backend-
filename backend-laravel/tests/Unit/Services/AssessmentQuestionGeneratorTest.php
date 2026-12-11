<?php
namespace Tests\Unit\Services;
use App\Models\Department;
use App\Models\Position;
use App\Services\AssessmentQuestionGenerator;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class AssessmentQuestionGeneratorTest extends TestCase
{
    use RefreshesSeededDatabase;
    private const AI_ENV_KEYS = ['CHAT_GROQ_API_KEY', 'CHAT_OPENROUTER_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'GEMINI_FALLBACK_API_KEY'];
    private array $saved = [];
    protected function setUp(): void
    {
        parent::setUp();
        foreach (self::AI_ENV_KEYS as $k) {
            $this->saved[$k] = [$_ENV[$k] ?? null, $_SERVER[$k] ?? null];
            $_ENV[$k] = ''; $_SERVER[$k] = '';
        }
        config([
            'services.chat_groq.key' => null, 'services.chat_openrouter.key' => null,
            'services.openrouter.key' => null, 'services.gemini.key' => null, 'services.gemini.fallback_key' => null,
        ]);
    }
    protected function tearDown(): void
    {
        foreach ($this->saved as $k => [$e, $s]) {
            if ($e === null) { unset($_ENV[$k]); } else { $_ENV[$k] = $e; }
            if ($s === null) { unset($_SERVER[$k]); } else { $_SERVER[$k] = $s; }
        }
        parent::tearDown();
    }
    private function makePosition(string $code): Position
    {
        $department = Department::first() ?? Department::create(['name' => 'Unit Test Department', 'description' => 'Test']);
        return Position::create([
            'position_code' => $code, 'title' => 'Unit Test '. $code,
            'department_id' => $department->department_id,
            'level' => 'Entry', 'headcount' => 1, 'filled_count' => 0, 'requires_assessment' => true,
        ]);
    }
    public function test_no_job_post_returns_typed_error(): void
    {
        $position = $this->makePosition('UT-GEN-001');
        $result = (new AssessmentQuestionGenerator())->forPosition($position);
        $this->assertFalse($result['ok']);
        $this->assertSame('no_job_post', $result['code']);
    }
    public function test_job_post_without_provider_returns_no_provider(): void
    {
        $position = $this->makePosition('UT-GEN-002');
        JobPost::create([
            'position_id' => $position->position_id,
            'department_id' => $position->department_id,
            'title' => 'Unit Test Server',
            'summary' => 'Serve guests with care',
            'description' => 'Take orders and serve food and beverages safely.',
            'employment_type' => 'Full-time',
            'status' => 'Draft',
        ]);
        $result = (new AssessmentQuestionGenerator())->forPosition($position);
        $this->assertFalse($result['ok']);
        $this->assertSame('no_provider', $result['code']);
    }
}
