<?php

namespace Tests\Unit;

use App\Services\AiUsageTracker;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class AiUsageTrackerTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_it_records_and_snapshots_usage_per_feature(): void
    {
        $tracker = new AiUsageTracker();
        // Chat features count from chatbot_messages in the snapshot, so use a
        // cache-counted feature here; landing still exercises per-model counts.
        $tracker->record('landing_chatbot', 'success', 150, 'groq', 'openai/gpt-oss-20b');
        $tracker->record('job_post', 'success', 900, 'Google Gemini', 'gemini-3.5-flash-lite');
        $tracker->record('job_post', 'failure');

        $snapshot = $tracker->snapshot();
        $byKey = collect($snapshot['features'])->keyBy('key');

        $this->assertSame(1, $byKey['job_post']['used_today']);
        $this->assertSame(2, $byKey['job_post']['attempts_today']);
        $this->assertSame(1, $byKey['job_post']['failures_today']);
        $this->assertSame(900, $byKey['job_post']['tokens_today']);
        $this->assertSame(50.0, $byKey['job_post']['success_rate']);
        $this->assertCount(14, $byKey['job_post']['series_14d']);
        $this->assertSame(1, $byKey['job_post']['series_14d'][13]['success']);

        $model = collect($snapshot['models'])->firstWhere('model', 'openai/gpt-oss-20b');
        $this->assertNotNull($model);
        $this->assertSame(1, $model['calls_today']);
        $this->assertSame(150, $model['tokens_today']);
    }

    public function test_unknown_feature_is_ignored_and_defaults_are_enabled(): void
    {
        $tracker = new AiUsageTracker();
        $tracker->record('not_a_feature', 'success');

        $this->assertNull($tracker->blocked('not_a_feature'));
        $this->assertTrue($tracker->isEnabled('ess_chatbot'));
        $this->assertSame(0, $tracker->successToday('job_post'));
    }
}
