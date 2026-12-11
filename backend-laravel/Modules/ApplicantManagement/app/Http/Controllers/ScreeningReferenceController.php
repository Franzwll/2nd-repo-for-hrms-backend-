<?php

namespace Modules\ApplicantManagement\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\Rule;
use Modules\ApplicantManagement\Models\ScreeningReferenceData;

/**
 * DB-managed screening reference data (skills, job roles, certifications and
 * aliases). The grouped mapping is fed by ScreeningService to the NLP service
 * per request; the bundled seed JSON remains a fallback only.
 *
 * The CRUD endpoints let HR admins manage the reference vocabulary from the
 * Applicant Management UI without touching code or reseeding.
 */
class ScreeningReferenceController extends Controller
{
    public function index(): JsonResponse
    {
        $data = $this->groupedMapping();

        return response()->json([
            'success' => true,
            'data' => $data,
            'meta' => [
                'source' => 'database',
                'fallback' => 'nlp-service/app/data/*.json (used when the table is empty or the API is unreachable)',
                'types' => ['skill', 'job_role', 'certification', 'education', 'experience'],
                'counts' => array_map('count', $data),
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/screening/status                                        */
    /* NLP service health + the effective scoring configuration.           */
    /* ------------------------------------------------------------------ */

    public function status(): JsonResponse
    {
        $nlp = app(\App\Services\NlpService::class);
        $health = $nlp->healthDetails();

        // Effective configuration = persisted HR settings when present,
        // otherwise the NLP service's built-in defaults from /health.
        $configured = \Modules\Settings\Models\SystemSetting::where('setting_key', 'screening.configuration')
            ->value('setting_value');

        $defaults = [
            'criteria' => [
                'Skills' => ['weight' => 40, 'enabled' => true],
                'Work Experience' => ['weight' => 30, 'enabled' => true],
                'Educational Background' => ['weight' => 20, 'enabled' => true],
                'Certifications' => ['weight' => 10, 'enabled' => true],
            ],
            'passing_score' => 75,
            'required_skills_coverage_min' => 0.6,
        ];

        $effective = is_array($configured) && ! empty($configured) ? $configured : $defaults;
        $serviceDefaults = [
            'weights' => $health['weights'] ?? null,
            'thresholds' => $health['thresholds'] ?? null,
        ];

        // Per-position overrides keyed by Core HR position_id. A position with
        // no entry falls back to the general configuration above.
        $overrides = \Modules\Settings\Models\SystemSetting::where(
            'setting_key',
            'screening.position_configurations'
        )->value('setting_value');

        return response()->json([
            'success' => true,
            'data' => [
                'nlp_service' => [
                    'online' => $health !== null,
                    'base_model' => $health['base_model'] ?? null,
                    'custom_ner_loaded' => $health['custom_ner_loaded'] ?? false,
                    'model_info' => $health['model_info'] ?? null,
                ],
                // 'saved' = the HR configuration stored in the database (null when never saved)
                'saved' => is_array($configured) && ! empty($configured) ? $configured : null,
                // Where 'effective' comes from: a stored row, or the built-in
                // system defaults (seeded row / config layer) on fresh installs.
                'effective_source' => is_array($configured) && ! empty($configured) ? 'saved' : 'system_defaults',
                // 'effective' = what screenings actually run with right now
                'effective' => $effective,
                'service_defaults' => $serviceDefaults,
                // 'position_overrides' = { "<position_id>": configuration }
                'position_overrides' => is_array($overrides) ? $overrides : [],
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* PUT /api/v1/screening/configuration                                 */
    /* Persists the HR scoring configuration used by every screening run.   */
    /* ------------------------------------------------------------------ */

    public function saveConfiguration(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'configuration' => ['required', 'array'],
            'configuration.criteria' => ['required', 'array'],
            'configuration.criteria.*.weight' => ['required', 'numeric', 'min:0', 'max:100'],
            'configuration.criteria.*.enabled' => ['required', 'boolean'],
            'configuration.passing_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'configuration.required_skills_coverage_min' => ['required', 'numeric', 'min:0', 'max:1'],
            // Optional Core HR position — saves an override just for that role.
            'position_id' => ['nullable', 'integer', 'exists:positions,position_id'],
        ]);

        $config = $validated['configuration'];
        $positionId = isset($validated['position_id']) ? (int) $validated['position_id'] : null;

        // Enabled criteria weights must total exactly 100% — the NLP service
        // normalizes the rest, but HR should not be able to save nonsense.
        $enabledTotal = 0.0;
        foreach ($config['criteria'] as $entry) {
            if ($entry['enabled']) {
                $enabledTotal += (float) $entry['weight'];
            }
        }
        if (round($enabledTotal, 2) !== 100.0) {
            return response()->json([
                'message' => "Enabled criteria weights must total 100% (currently {$enabledTotal}%).",
            ], 422);
        }

        if ($positionId !== null) {
            $overrides = \Modules\Settings\Models\SystemSetting::where(
                'setting_key',
                'screening.position_configurations'
            )->value('setting_value');
            $overrides = is_array($overrides) ? $overrides : [];
            $overrides[(string) $positionId] = $config;

            \Modules\Settings\Models\SystemSetting::setValue(
                'screening.position_configurations',
                $overrides,
                $request->user()?->id
            );
        } else {
            \Modules\Settings\Models\SystemSetting::setValue(
                'screening.configuration',
                $config,
                $request->user()?->id
            );
        }

        AuditLogger::log(
            action: $positionId !== null ? 'Screening Configuration Saved for Position' : 'Screening Configuration Saved',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Screening Configuration',
            targetId: $positionId !== null ? "screening.position_configurations.{$positionId}" : 'screening.configuration',
            details: sprintf(
                '%sCriteria weights saved (Skills %s%%, Experience %s%%, Education %s%%, Certifications %s%%) — passing score %s%%, coverage minimum %s%%.',
                $positionId !== null ? "Position #{$positionId}: " : '',
                $config['criteria']['Skills']['enabled'] ? $config['criteria']['Skills']['weight'] : 'off',
                $config['criteria']['Work Experience']['enabled'] ? $config['criteria']['Work Experience']['weight'] : 'off',
                $config['criteria']['Educational Background']['enabled'] ? $config['criteria']['Educational Background']['weight'] : 'off',
                $config['criteria']['Certifications']['enabled'] ? $config['criteria']['Certifications']['weight'] : 'off',
                $config['passing_score'],
                round(((float) $config['required_skills_coverage_min']) * 100) . '%'
            )
        );

        return response()->json([
            'success' => true,
            'data' => $config,
            'message' => $positionId !== null
                ? 'Screening configuration saved for this position. It applies to every new screening run for this role.'
                : 'Screening configuration saved. It applies to every new screening run.',
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* DELETE /api/v1/screening/configuration/{positionId}                 */
    /* Drops the position override; the role inherits the general config.   */
    /* ------------------------------------------------------------------ */

    public function resetConfiguration(Request $request, int $positionId): JsonResponse
    {
        $overrides = \Modules\Settings\Models\SystemSetting::where(
            'setting_key',
            'screening.position_configurations'
        )->value('setting_value');
        $overrides = is_array($overrides) ? $overrides : [];

        if (! array_key_exists((string) $positionId, $overrides)) {
            return response()->json([
                'success' => true,
                'message' => 'This position already uses the general configuration.',
            ]);
        }

        unset($overrides[(string) $positionId]);

        if ($overrides === []) {
            \Modules\Settings\Models\SystemSetting::where(
                'setting_key',
                'screening.position_configurations'
            )->delete();
        } else {
            \Modules\Settings\Models\SystemSetting::setValue(
                'screening.position_configurations',
                $overrides,
                $request->user()?->id
            );
        }

        AuditLogger::log(
            action: 'Screening Configuration Reset for Position',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Screening Configuration',
            targetId: "screening.position_configurations.{$positionId}",
            details: "Position #{$positionId} now uses the general screening configuration."
        );

        return response()->json([
            'success' => true,
            'message' => 'Position reset — it inherits the general screening configuration.',
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* GET /api/v1/screening/reference-data/list                           */
    /* Flat admin listing with optional type filter and search.             */
    /* ------------------------------------------------------------------ */

    public function list(Request $request): JsonResponse
    {
        $query = ScreeningReferenceData::query()->orderBy('data_type')->orderBy('canonical_value');

        if ($type = $request->query('data_type')) {
            if (! in_array($type, ScreeningReferenceData::TYPES, true)) {
                return response()->json([
                    'message' => 'Invalid data_type. Allowed: ' . implode(', ', ScreeningReferenceData::TYPES),
                ], 422);
            }
            $query->ofType($type);
        }

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('canonical_value', 'like', "%{$search}%")
                    ->orWhere('aliases_json', 'like', "%{$search}%");
            });
        }

        $rows = $query->get();

        return response()->json([
            'success' => true,
            'data' => $rows,
            'meta' => [
                'total' => $rows->count(),
                'counts_by_type' => [
                    'education' => $rows->where('data_type', 'education')->count(),
                    'certification' => $rows->where('data_type', 'certification')->count(),
                    'skill' => $rows->where('data_type', 'skill')->count(),
                    'job_role' => $rows->where('data_type', 'job_role')->count(),
                    'experience' => $rows->where('data_type', 'experience')->count(),
                ],
            ],
        ]);
    }

    /* ------------------------------------------------------------------ */
    /* POST /api/v1/screening/reference-data                               */
    /* ------------------------------------------------------------------ */

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'data_type' => ['required', 'in:' . implode(',', ScreeningReferenceData::TYPES)],
            'canonical_value' => [
                'required',
                'string',
                'max:255',
                Rule::unique('screening_reference_data', 'canonical_value')->where(
                    fn ($q) => $q->where('data_type', $request->input('data_type'))
                ),
            ],
            'aliases_json' => ['nullable', 'array'],
            'aliases_json.*' => ['string', 'max:255'],
            'active' => ['boolean'],
        ]);

        $row = ScreeningReferenceData::create([
            'data_type' => $validated['data_type'],
            'canonical_value' => trim($validated['canonical_value']),
            'aliases_json' => $this->normalizeAliases($validated['aliases_json'] ?? []),
            'active' => $validated['active'] ?? true,
        ]);

        self::flushCache();

        AuditLogger::log(
            action: 'Reference Data Added',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Screening Reference Data',
            targetId: (string) $row->ref_id,
            details: "Added {$row->data_type} '{$row->canonical_value}'"
                . ($row->aliases_json ? ' (aliases: ' . implode(', ', $row->aliases_json) . ')' : '')
                . ' to the spaCy screening vocabulary.'
        );

        return response()->json(['success' => true, 'data' => $row, 'message' => 'Reference data created.'], 201);
    }

    /* ------------------------------------------------------------------ */
    /* PUT /api/v1/screening/reference-data/{id}                           */
    /* ------------------------------------------------------------------ */

    public function update(Request $request, int $id): JsonResponse
    {
        $row = ScreeningReferenceData::findOrFail($id);

        $validated = $request->validate([
            'data_type' => ['required', 'in:' . implode(',', ScreeningReferenceData::TYPES)],
            'canonical_value' => [
                'required',
                'string',
                'max:255',
                Rule::unique('screening_reference_data', 'canonical_value')
                    ->where(
                        fn ($q) => $q->where('data_type', $request->input('data_type'))
                    )
                    ->ignore($row->ref_id, 'ref_id'),
            ],
            'aliases_json' => ['nullable', 'array'],
            'aliases_json.*' => ['string', 'max:255'],
            'active' => ['boolean'],
        ]);

        $original = "{$row->data_type}:{$row->canonical_value}";

        $row->update([
            'data_type' => $validated['data_type'],
            'canonical_value' => trim($validated['canonical_value']),
            'aliases_json' => $this->normalizeAliases($validated['aliases_json'] ?? []),
            'active' => array_key_exists('active', $validated) ? (bool) $validated['active'] : $row->active,
        ]);

        self::flushCache();

        AuditLogger::log(
            action: 'Reference Data Updated',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Screening Reference Data',
            targetId: (string) $row->ref_id,
            details: "Updated screening reference '{$original}' -> '{$row->data_type}:{$row->canonical_value}'."
        );

        return response()->json(['success' => true, 'data' => $row, 'message' => 'Reference data updated.']);
    }

    /* ------------------------------------------------------------------ */
    /* DELETE /api/v1/screening/reference-data/{id}                        */
    /* ------------------------------------------------------------------ */

    public function destroy(int $id): JsonResponse
    {
        $row = ScreeningReferenceData::findOrFail($id);
        $details = "{$row->data_type}:{$row->canonical_value}";

        $row->delete();
        self::flushCache();

        AuditLogger::log(
            action: 'Reference Data Deleted',
            module: 'Applicant Management',
            severity: 'Warning',
            targetType: 'Screening Reference Data',
            targetId: (string) $id,
            details: "Deleted screening reference '{$details}'."
        );

        return response()->json(['success' => true, 'message' => "Deleted '{$details}'."]);
    }

    /* ------------------------------------------------------------------ */
    /* PATCH /api/v1/screening/reference-data/{id}/toggle                  */
    /* Inactive rows stay in the table but are excluded from the NLP       */
    /* mapping payload.                                                    */
    /* ------------------------------------------------------------------ */

    public function toggle(int $id): JsonResponse
    {
        $row = ScreeningReferenceData::findOrFail($id);

        $row->update(['active' => ! $row->active]);
        self::flushCache();

        AuditLogger::log(
            action: $row->active ? 'Reference Data Activated' : 'Reference Data Deactivated',
            module: 'Applicant Management',
            severity: 'Info',
            targetType: 'Screening Reference Data',
            targetId: (string) $row->ref_id,
            details: ($row->active ? 'Activated' : 'Deactivated') . " {$row->data_type} '{$row->canonical_value}'."
        );

        return response()->json(['success' => true, 'data' => $row]);
    }

    /** Grouped {skills, job_roles, certifications, education, experience}
     *  mappings with short caching. The NLP service consumes the first three
     *  groups today; the education / experience groups make the managed
     *  vocabulary forward-compatible. */
    public static function groupedMapping(): array
    {
        return Cache::remember('screening_reference_data', 300, function () {
            return [
                'skills' => ScreeningReferenceData::mappingFor(ScreeningReferenceData::TYPE_SKILL),
                'job_roles' => ScreeningReferenceData::mappingFor(ScreeningReferenceData::TYPE_JOB_ROLE),
                'certifications' => ScreeningReferenceData::mappingFor(ScreeningReferenceData::TYPE_CERTIFICATION),
                'education' => ScreeningReferenceData::mappingFor(ScreeningReferenceData::TYPE_EDUCATION),
                'experience' => ScreeningReferenceData::mappingFor(ScreeningReferenceData::TYPE_EXPERIENCE),
            ];
        });
    }

    /** Clears the cached mapping after reference-data changes. */
    public static function flushCache(): void
    {
        Cache::forget('screening_reference_data');
    }

    /** Trim, de-dupe and drop empty alias entries. */
    private function normalizeAliases(array $aliases): array
    {
        return array_values(array_unique(array_filter(
            array_map(fn ($a) => trim((string) $a), $aliases),
            fn ($a) => $a !== ''
        )));
    }
}
