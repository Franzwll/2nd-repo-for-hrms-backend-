<?php
namespace Tests\Unit\Services;
use App\Services\PosterTextMetrics;
use Tests\TestCase;
class PosterTextMetricsTest extends TestCase
{
    public function test_width_is_zero_for_empty_and_scales_with_text(): void
    {
        $this->assertSame(0.0, PosterTextMetrics::width('', 40));
        $this->assertGreaterThan(PosterTextMetrics::width('iii', 20), PosterTextMetrics::width('WWW', 20));
        $this->assertEqualsWithDelta(PosterTextMetrics::width('Front Desk', 20) * 2, PosterTextMetrics::width('Front Desk', 40), 0.001);
    }
    public function test_fit_font_size_respects_preferred_and_floor(): void
    {
        $this->assertSame(48, PosterTextMetrics::fitFontSize('Server', 100000, 48));
        $this->assertSame(20, PosterTextMetrics::fitFontSize(str_repeat('Very Long Position Title ', 10), 50, 48, 20));
        $fit = PosterTextMetrics::fitFontSize('Front Desk Receptionist', 300, 60, 20);
        $this->assertLessThanOrEqual(60, $fit);
        $this->assertGreaterThanOrEqual(20, $fit);
    }
    public function test_split_balanced(): void
    {
        $this->assertSame(['Single'], PosterTextMetrics::splitBalanced('Single'));
        $parts = PosterTextMetrics::splitBalanced('Front Desk Receptionist');
        $this->assertCount(2, $parts);
        $this->assertSame('Front Desk Receptionist', implode(' ', $parts));
    }
    public function test_truncate_only_when_too_wide(): void
    {
        $this->assertSame('Server', PosterTextMetrics::truncate('Server', 100000, 40));
        $long = str_repeat('Executive Housekeeper ', 20);
        $out = PosterTextMetrics::truncate($long, 200, 40);
        $this->assertStringEndsWith('…', $out);
        $this->assertLessThanOrEqual(200.0, PosterTextMetrics::width($out, 40));
    }
}
