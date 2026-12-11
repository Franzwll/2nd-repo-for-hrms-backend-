<?php

namespace Tests\Feature;

use App\Models\Position;
use Modules\ApplicantManagement\Services\ScreeningService;
use Modules\Settings\Database\Seeders\SettingsDatabaseSeeder;
use Modules\Settings\Models\SystemSetting;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class ScreeningZeroConfigTest extends TestCase
{
    use RefreshesSeededDatabase;

    private function configuration(array $overrides = []): array
    {
        return array_merge([
            'criteria' => [
                'Skills' => ['weight' => 40, 'enabled' => true],
                'Work Experience' => ['weight' => 30, 'enabled' => true],
                'Educational Background' => ['weight' => 20, 'enabled' => true],
                'Certifications' => ['weight' => 10, 'enabled' => true],
            ],
            'passing_score' => 75,
            'required_skills_coverage_min' => 0.6,
        ], $overrides);
    }

    public function test_no_stored_settings_returns_config_defaults(): void
    {
        SystemSetting::whereIn('setting_key', ['screening.configuration', 'screening.position_configurations'])->delete();

        $settings = ScreeningService::screeningSettings();

        $this->assertNotNull($settings);
        $this->assertSame(
            ['skills' => 40.0, 'experience' => 30.0, 'education' => 20.0, 'certifications' => 10.0],
            $settings['weights']
        );
        $this->assertSame(75.0, (float) $settings['passing_score']);
        $this->assertEqualsWithDelta(0.6, (float) $settings['required_skills_coverage_min'], 0.0001);
    }

    public function test_incomplete_per_position_falls_through_to_general(): void
    {
        $position = Position::firstOrFail();
        SystemSetting::setValue('screening.configuration', $this->configuration(['passing_score' => 66]));

        $incomplete = $this->configuration(['passing_score' => 55]);
        unset($incomplete['criteria']['Certifications']);
        SystemSetting::setValue('screening.position_configurations', [(string) $position->position_id => $incomplete]);

        $settings = ScreeningService::screeningSettings((int) $position->position_id);

        $this->assertNotNull($settings);
        $this->assertSame(66.0, (float) $settings['passing_score']);
    }

    public function test_complete_per_position_wins_over_general(): void
    {
        $position = Position::firstOrFail();
        SystemSetting::setValue('screening.configuration', $this->configuration(['passing_score' => 66]));
        SystemSetting::setValue('screening.position_configurations', [
            (string) $position->position_id => $this->configuration(['passing_score' => 55]),
        ]);

        $this->assertSame(55.0, (float) ScreeningService::screeningSettings((int) $position->position_id)['passing_score']);
    }

    public function test_per_position_missing_thresholds_falls_through_to_general(): void
    {
        $position = Position::firstOrFail();
        SystemSetting::setValue('screening.configuration', $this->configuration(['passing_score' => 66]));

        $partial = $this->configuration(['passing_score' => 55]);
        unset($partial['required_skills_coverage_min']);
        SystemSetting::setValue('screening.position_configurations', [
            (string) $position->position_id => $partial,
        ]);

        $settings = ScreeningService::screeningSettings((int) $position->position_id);
        $this->assertSame(66.0, (float) $settings['passing_score']);
        $this->assertEqualsWithDelta(0.6, (float) $settings['required_skills_coverage_min'], 0.0001);
    }

    public function test_settings_seeder_writes_defaults_once_and_preserves_edits(): void
    {
        SystemSetting::where('setting_key', 'screening.configuration')->delete();

        (new SettingsDatabaseSeeder())->run();
        (new SettingsDatabaseSeeder())->run();

        $this->assertSame(1, SystemSetting::where('setting_key', 'screening.configuration')->count());
        $seeded = SystemSetting::getValue('screening.configuration');
        $this->assertSame(75, (int) ($seeded['passing_score'] ?? 0));

        SystemSetting::setValue('screening.configuration', $this->configuration(['passing_score' => 61]));
        (new SettingsDatabaseSeeder())->run();
        $this->assertSame(61, (int) SystemSetting::getValue('screening.configuration')['passing_score']);
    }
}
