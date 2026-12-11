<?php

namespace App\Services;

use App\Models\ChatbotMessage;
use Illuminate\Support\Facades\Cache;
use Modules\Settings\Models\SystemSetting;

/**
 * Unified on/off switch, daily cap and usage counter for every AI feature:
 *
 *   landing_chatbot        — public careers chatbot (guest/applicant role)
 *   ess_chatbot            — internal ESS/HR chatbot (employee/admin role)
 *   job_post               — "Generate with AI" job-post drafts
 *   assessment_questions   — AI question generator for assessments
 *
 * Config lives in system_settings under the `ai` key (same store as
 * security/backup), written from Settings via PUT /settings/ai:
 *   { landing_chatbot: {enabled: bool, daily_limit: int}, ... }
 * daily_limit 0 = unlimited. Missing/invalid rows fall back to enabled+unlimited
 * so a fresh install behaves exactly like before this tracker existed.
 *
 * Counters live in cache (same best-effort pattern as JobContentGenerator):
 * ai_usage_{feature}_{attempt|success|failure|tokens}_{Ymd}, kept 20 days so
 * the Settings sparkline can draw the last 14 days. Metrics never break a
 * feature: every cache/DB touch is wrapped.
 */
class AiUsageTracker
{
    public const FEATURES = [
        'landing_chatbot',
        'ess_chatbot',
        'job_post',
        'assessment_questions',
    ];

    private const DEFAULTS = [
        'landing_chatbot' => ['enabled' => true, 'daily_limit' => 0],
        'ess_chatbot' => ['enabled' => true, 'daily_limit' => 0],
        'job_post' => ['enabled' => true, 'daily_limit' => 0],
        'assessment_questions' => ['enabled' => true, 'daily_limit' => 0],
    ];

    /** @return array<string, array{enabled: bool, daily_limit: int}> */
    public function config(): array
    {
        $stored = [];
        try {
            $raw = SystemSetting::getValue('ai');
            if (is_string($raw)) {
                $raw = json_decode($raw, true);
            }
            if (is_array($raw)) {
                $stored = $raw;
            }
        } catch (\Throwable) {
            $stored = [];
        }

        $out = [];
        foreach (self::FEATURES as $feature) {
            $row = is_array($stored[$feature] ?? null) ? $stored[$feature] : [];
            $out[$feature] = [
                'enabled' => array_key_exists('enabled', $row) ? (bool) $row['enabled'] : self::DEFAULTS[$feature]['enabled'],
                'daily_limit' => isset($row['daily_limit']) ? max(0, (int) $row['daily_limit']) : self::DEFAULTS[$feature]['daily_limit'],
            ];
        }

        return $out;
    }

    public function featureConfig(string $feature): array
    {
        return $this->config()[$feature] ?? ['enabled' => true, 'daily_limit' => 0];
    }

    public function isEnabled(string $feature): bool
    {
        return $this->featureConfig($feature)['enabled'];
    }

    public function successToday(string $feature): int
    {
        // Chat features count from chatbot_messages (durable), so the daily
        // cap and Settings stay accurate even after a cache flush or when the
        // AI chain was skipped (unconfigured / breaker open / fallback).
        if (in_array($feature, ['landing_chatbot', 'ess_chatbot'], true)) {
            $counts = $this->chatCounts($feature, now());
            if ($counts !== null) {
                return $counts['success'];
            }
        }

        return $this->metric($feature, 'success', now());
    }

    /**
     * Chat counts for one day from the persisted exchanges.
     * attempts = every real exchange; success = answered by an AI provider;
     * failures = rule-engine fallback or guardrail refusal.
     *
     * @return array{attempts:int,success:int,failures:int,tokens:int}|null null when the table is unavailable
     */
    private function chatCounts(string $feature, $day): ?array
    {
        try {
            $roles = $feature === 'landing_chatbot'
                ? ['guest', 'applicant']
                : ['employee', 'admin', 'superadmin'];

            $base = fn () => ChatbotMessage::realConversations()
                ->whereIn('role', $roles)
                ->whereDate('created_at', $day->toDateString());

            $success = (clone $base())->whereIn('source', ['groq', 'openrouter', 'gemini'])->count();
            $failures = (clone $base())->whereIn('source', ['fallback', 'guardrail'])->count();
            $tokens = (int) (clone $base())->sum('prompt_tokens')
                + (int) (clone $base())->sum('completion_tokens');

            return [
                'attempts' => $success + $failures,
                'success' => $success,
                'failures' => $failures,
                'tokens' => $tokens,
            ];
        } catch (\Throwable) {
            return null;
        }
    }

    /** True when the feature must not call a provider right now (off or capped out). */
    public function blocked(string $feature): ?string
    {
        $config = $this->featureConfig($feature);
        if (! $config['enabled']) {
            return 'disabled';
        }
        if ($config['daily_limit'] > 0 && $this->successToday($feature) >= $config['daily_limit']) {
            return 'daily_limit';
        }

        return null;
    }

    /**
     * Record one provider attempt outcome. $outcome is 'success' or 'failure'.
     * Never throws.
     */
    public function record(string $feature, string $outcome, int $tokens = 0, ?string $provider = null, ?string $model = null): void
    {
        if (! in_array($feature, self::FEATURES, true)) {
            return;
        }

        try {
            $this->bump($feature, 'attempt');
            $this->bump($feature, $outcome === 'success' ? 'success' : 'failure');
            if ($tokens > 0) {
                $this->bump($feature, 'tokens', $tokens);
            }
            if ($model !== null && $model !== '') {
                $this->bumpModel($provider, $model, $outcome === 'success' ? 'success' : 'failure', $tokens);
            }

            Cache::put('ai_last_' . $feature, [
                'outcome' => $outcome === 'success' ? 'success' : 'failure',
                'provider' => $provider,
                'model' => $model,
                'tokens' => $tokens,
                'at' => now()->toIso8601String(),
            ], now()->addDays(7));
        } catch (\Throwable) {
            // Metrics must never break the feature.
        }
    }

    /** Full snapshot for GET /settings/ai-usage and the Settings UI. */
    public function snapshot(): array
    {
        $config = $this->config();
        $features = [];

        // Every configured provider/model (primary + fallbacks), deduped in
        // modelSnapshot — not just each feature's first provider.
        $modelRows = $this->allConfiguredModels();

        foreach (self::FEATURES as $feature) {
            $success = $this->successToday($feature);
            $attempts = $this->metric($feature, 'attempt', now());
            $failures = $this->metric($feature, 'failure', now());
            $tokensToday = $this->metric($feature, 'tokens', now());
            $limit = $config[$feature]['daily_limit'];
            [$configured, $model, $provider] = $this->providerInfo($feature);

            $series = [];
            for ($i = 13; $i >= 0; $i--) {
                $day = now()->subDays($i);
                $series[] = [
                    'date' => $day->toDateString(),
                    'success' => $this->metric($feature, 'success', $day),
                    'tokens' => $this->metric($feature, 'tokens', $day),
                ];
            }

            // Chat counts come from the durable exchange log (see chatCounts).
            if (in_array($feature, ['landing_chatbot', 'ess_chatbot'], true)) {
                $db = $this->chatCounts($feature, now());
                if ($db !== null) {
                    $attempts = $db['attempts'];
                    $success = $db['success'];
                    $failures = $db['failures'];
                    if ($db['tokens'] > 0) {
                        $tokensToday = $db['tokens'];
                    }
                    foreach ($series as $idx => $row) {
                        $day = now()->subDays(13 - $idx);
                        $series[$idx]['success'] = $this->chatCounts($feature, $day)['success'] ?? $row['success'];
                    }
                }
            }

            $features[] = [
                'key' => $feature,
                'enabled' => $config[$feature]['enabled'],
                'daily_limit' => $limit,
                'used_today' => $success,
                'remaining_today' => $limit > 0 ? max(0, $limit - $success) : null,
                'attempts_today' => $attempts,
                'failures_today' => $failures,
                'tokens_today' => $tokensToday,
                'success_rate' => $attempts > 0 ? round($success / $attempts * 100, 1) : null,
                'configured' => $configured,
                'primary_model' => $model,
                'blocked' => $this->blocked($feature),
                'last' => $this->last($feature),
                'series_14d' => $series,
            ];
        }

        return [
            'features' => $features,
            'models' => $this->modelSnapshot($modelRows),
            'totals' => [
                'calls_today' => array_sum(array_column($features, 'attempts_today')),
                'success_today' => array_sum(array_column($features, 'used_today')),
                'tokens_today' => array_sum(array_column($features, 'tokens_today')),
                'active_features' => count(array_filter($features, fn ($f) => $f['enabled'])),
            ],
        ];
    }

    /** Per-model counters for the "model usage today" list at the top of Settings. */
    private function bumpModel(?string $provider, string $model, string $outcome, int $tokens): void
    {
        $hash = substr(md5(($provider ?? '') . '|' . $model), 0, 16);
        $day = now()->format('Ymd');

        foreach ([$outcome => 1, 'calls' => 1] + ($tokens > 0 ? ['tokens' => $tokens] : []) as $metric => $amount) {
            $key = "ai_model_{$hash}_{$metric}_{$day}";
            if (! Cache::has($key)) {
                Cache::put($key, 0, now()->addDays(20));
            }
            Cache::increment($key, $amount);
        }

        $registryKey = 'ai_models_' . $day;
        $registry = Cache::get($registryKey, []);
        if (! is_array($registry)) {
            $registry = [];
        }
        $exists = collect($registry)->contains(fn ($r) => ($r['provider'] ?? null) === $provider && ($r['model'] ?? null) === $model);
        if (! $exists) {
            $registry[] = ['provider' => $provider, 'model' => $model, 'hash' => $hash];
            Cache::put($registryKey, $registry, now()->addDays(20));
        }
    }

    /**
     * Today's usage per model: every model actually called today (from the
     * registry) plus each feature's configured primary model at 0, deduped.
     * Free-tier providers expose no remaining quota, so "capacity" here is
     * calls + tokens used today per model.
     *
     * @param  array<int, array{provider:?string, model:string}>  $configured
     * @return array<int, array{provider:?string, model:string, calls_today:int, failures_today:int, tokens_today:int}>
     */
    private function modelSnapshot(array $configured): array
    {
        $rows = [];

        try {
            $registry = Cache::get('ai_models_' . now()->format('Ymd'), []);
            if (is_array($registry)) {
                foreach ($registry as $entry) {
                    if (! is_array($entry) || empty($entry['model'])) {
                        continue;
                    }
                    $hash = $entry['hash'] ?? substr(md5(($entry['provider'] ?? '') . '|' . $entry['model']), 0, 16);
                    $rows[] = [
                        'provider' => $entry['provider'] ?? null,
                        'model' => $entry['model'],
                        'calls_today' => $this->modelMetric($hash, 'calls'),
                        'failures_today' => $this->modelMetric($hash, 'failure'),
                        'tokens_today' => $this->modelMetric($hash, 'tokens'),
                    ];
                }
            }
        } catch (\Throwable) {
            // fall through to configured models only
        }

        foreach ($configured as $entry) {
            $known = collect($rows)->contains(fn ($r) => $r['model'] === $entry['model']);
            if (! $known) {
                $rows[] = [
                    'provider' => $entry['provider'],
                    'model' => $entry['model'],
                    'calls_today' => 0,
                    'failures_today' => 0,
                    'tokens_today' => 0,
                ];
            }
        }

        usort($rows, fn ($a, $b) => $b['calls_today'] <=> $a['calls_today']);

        return $rows;
    }

    /**
     * All configured provider/models across every chain (chat + job-post;
     * assessment reuses the chat keys). Providers without a key never appear
     * because the generators only list keyed providers.
     *
     * @return array<int, array{provider:?string, model:string}>
     */
    private function allConfiguredModels(): array
    {
        $rows = [];

        try {
            foreach ((new GeminiChatService())->providers() as $provider) {
                $rows[] = ['provider' => $provider['label'] ?? null, 'model' => $provider['model']];
            }
        } catch (\Throwable) {
            // ignore — snapshot still lists models actually called today
        }

        try {
            foreach ((new JobContentGenerator())->usageSnapshot()['providers'] ?? [] as $provider) {
                if (! empty($provider['model'])) {
                    $rows[] = ['provider' => $provider['service'] ?? null, 'model' => $provider['model']];
                }
            }
        } catch (\Throwable) {
            // ignore
        }

        return $rows;
    }

    private function modelMetric(string $hash, string $metric): int
    {
        try {
            return (int) Cache::get("ai_model_{$hash}_{$metric}_" . now()->format('Ymd'), 0);
        } catch (\Throwable) {
            return 0;
        }
    }

    private function bump(string $feature, string $metric, int $amount = 1): void
    {
        $key = "ai_usage_{$feature}_{$metric}_" . now()->format('Ymd');
        if (! Cache::has($key)) {
            Cache::put($key, 0, now()->addDays(20));
        }
        Cache::increment($key, $amount);
    }

    private function metric(string $feature, string $metric, $day): int
    {
        try {
            return (int) Cache::get("ai_usage_{$feature}_{$metric}_" . $day->format('Ymd'), 0);
        } catch (\Throwable) {
            return 0;
        }
    }

    private function last(string $feature): ?array
    {
        try {
            $value = Cache::get('ai_last_' . $feature);

            return is_array($value) ? $value : null;
        } catch (\Throwable) {
            return null;
        }
    }

    /** @return array{0: bool, 1: ?string, 2: ?string} configured? + primary model + provider label */
    private function providerInfo(string $feature): array
    {
        try {
            return match ($feature) {
                'landing_chatbot', 'ess_chatbot' => $this->chatInfo(),
                'job_post' => $this->jobInfo(),
                default => $this->assessmentInfo(),
            };
        } catch (\Throwable) {
            return [false, null, null];
        }
    }

    private function chatInfo(): array
    {
        $service = new GeminiChatService();
        $providers = $service->providers();

        return [$providers !== [], $providers[0]['model'] ?? null, $providers[0]['label'] ?? null];
    }

    private function jobInfo(): array
    {
        $snapshot = (new JobContentGenerator())->usageSnapshot();
        $open = collect($snapshot['providers'] ?? [])->firstWhere('blocked', false)
            ?? ($snapshot['providers'][0] ?? null);

        return [
            (bool) ($snapshot['configured'] ?? false),
            $open['model'] ?? null,
            $open['service'] ?? null,
        ];
    }

    private function assessmentInfo(): array
    {
        $generator = new AssessmentQuestionGenerator();

        return [$generator->isConfigured(), $generator->modelName(), null];
    }
}
