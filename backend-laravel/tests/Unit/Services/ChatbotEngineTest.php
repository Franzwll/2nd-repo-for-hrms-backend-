<?php
namespace Tests\Unit\Services;
use App\Services\ChatbotEngine;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;
class ChatbotEngineTest extends TestCase
{
    use RefreshesSeededDatabase;
    public function test_thanks_and_bye_intents(): void
    {
        $engine = new ChatbotEngine();
        $thanks = $engine->respond('Thank you so much!');
        $this->assertArrayHasKey('reply', $thanks);
        $this->assertStringContainsStringIgnoringCase('welcome', $thanks['reply']);
        $bye = $engine->respond('Goodbye!');
        $this->assertStringContainsStringIgnoringCase('goodbye', $bye['reply']);
    }
    public function test_greeting_and_open_jobs_replies_are_well_formed(): void
    {
        $engine = new ChatbotEngine();
        foreach (['Hello there', 'What jobs are open?'] as $msg) {
            $r = $engine->respond($msg);
            $this->assertNotSame('', trim($r['reply']), $msg);
            $this->assertIsArray($r['quick_replies']);
        }
    }
}
