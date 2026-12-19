<?php
namespace Tests\Unit\Services;
use App\Services\LmsQuizGenerator;
use Tests\TestCase;
class LmsQuizGeneratorTest extends TestCase
{
    private const AI_ENV_KEYS = ['CHAT_GROQ_API_KEY', 'CHAT_GROQ_MODEL', 'CHAT_OPENROUTER_API_KEY', 'CHAT_OPENROUTER_MODEL', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_FALLBACK_API_KEY', 'GEMINI_FALLBACK_MODEL'];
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
            'services.openrouter.key' => null, 'services.gemini.key' => null,
            'services.gemini.fallback_key' => null,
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
    private function richText(): string
    {
        return implode(' ', [
            'Every housekeeper must follow sanitation inspection routines before a guestroom is released for arrival.',
            'The sanitation inspection checklist requires detergent dilution and disinfectant contact time to be verified.',
            'Housekeeping sanitation supervision means a supervisor rechecks the guestroom inspection result independently.',
            'Disinfectant and detergent storage must stay separated so sanitation chemicals never contaminate guestroom supplies.',
            'An inspection of sanitation work protects the guest from infection and keeps housekeeping standards consistent.',
            'Guestroom inspection records document detergent use, disinfectant condition, and sanitation corrections by housekeeping.',
        ]);
    }
    public function test_unconfigured_when_no_provider_keys(): void
    {
        $gen = new LmsQuizGenerator();
        $this->assertFalse($gen->isConfigured());
        $this->assertNotSame('', $gen->modelName());
    }
    public function test_generate_falls_back_to_deterministic_cloze_bank(): void
    {
        $gen = new LmsQuizGenerator();
        $result = $gen->generate('Housekeeping Safety', 'Safety', $this->richText(), 5);
        $this->assertTrue($result['ok']);
        $this->assertSame('fallback', $result['generated_by']);
        $this->assertGreaterThanOrEqual(3, count($result['questions']));
        foreach ($result['questions'] as $q) {
            $this->assertArrayHasKey('id', $q);
            $this->assertStringContainsString('________', $q['question']);
            $this->assertCount(4, $q['options']);
            $this->assertContains($q['correct_index'], [0, 1, 2, 3]);
        }
        // Deterministic: same input yields same bank.
        $again = $gen->generate('Housekeeping Safety', 'Safety', $this->richText(), 5);
        $this->assertSame($result['questions'], $again['questions']);
    }
    public function test_generate_without_usable_text_fails_closed(): void
    {
        $result = (new LmsQuizGenerator())->generate('Empty', null, '');
        $this->assertFalse($result['ok']);
        $this->assertSame('ai_unavailable', $result['code']);
    }
    public function test_permutation_is_deterministic_permutation(): void
    {
        $p = LmsQuizGenerator::permutation(8, 42);
        $this->assertSame($p, LmsQuizGenerator::permutation(8, 42));
        $sorted = $p; sort($sorted);
        $this->assertSame(range(0, 7), $sorted);
        $this->assertSame([], LmsQuizGenerator::permutation(0, 7));
        $this->assertSame([0], LmsQuizGenerator::permutation(1, 7));
    }
}
