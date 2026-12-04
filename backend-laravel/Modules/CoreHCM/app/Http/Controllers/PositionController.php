<?php

namespace Modules\CoreHCM\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\Position;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Modules\CoreHCM\Http\Controllers\Concerns\AppliesTableQuery;
use Modules\CoreHCM\Http\Controllers\Concerns\HcmCache;
use Modules\CoreHCM\Http\Requests\StorePositionRequest;
use Modules\CoreHCM\Http\Requests\UpdatePositionRequest;
use Modules\CoreHCM\Http\Resources\PositionResource;

class PositionController extends Controller
{
    use AppliesTableQuery;

    public function index(Request $request): JsonResponse
    {
        $payload = $this->rememberHcmIndex($request, 'hcm:positions', function () use ($request) {
            $query = Position::query()->with(['department', 'salaryGrade']);

            if ($request->filled('q')) {
                $search = $request->string('q');

                $query->where(function ($q) use ($search) {
                    $q->where('title', 'like', "%{$search}%")
                        ->orWhere('position_code', 'like', "%{$search}%");
                });
            }

            if ($request->filled('department_id')) {
                $query->where('department_id', $request->integer('department_id'));
            }

            if ($request->filled('level')) {
                $query->where('level', $request->string('level'));
            }

            $this->applyFilters($request, $query, [
                'department_id' => 'department_id',
                'level' => 'level',
                'salary_grade_id' => 'salary_grade_id',
            ]);

            $this->applySort($request, $query, [
                'position_code' => 'position_code',
                'title' => 'title',
                'level' => 'level',
                'headcount' => 'headcount',
                'filled_count' => 'filled_count',
                'created_at' => 'created_at',
            ], ['title', 'asc']);

            $positions = $query->paginate($request->integer('per_page', 25));

            return [
                'data' => PositionResource::collection($positions)->resolve(),
                'meta' => [
                    'current_page' => $positions->currentPage(),
                    'last_page' => $positions->lastPage(),
                    'per_page' => $positions->perPage(),
                    'total' => $positions->total(),
                ],
            ];
        });

        return response()->json($payload);
    }

    public function store(StorePositionRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $position = Position::create([
            ...$validated,
            'position_code' => $validated['position_code'] ?? $this->nextCode(),
            'level' => $validated['level'] ?? 'Rank & File',
            'filled_count' => 0,
        ]);
        HcmCache::flush();

        return response()->json([
            'message' => 'Position created successfully.',
            'data' => new PositionResource($position->load('department', 'salaryGrade')),
        ], 201);
    }

    public function update(UpdatePositionRequest $request, Position $position): JsonResponse
    {
        $validated = $request->validated();
        $position->update($validated);

        if (array_key_exists('requires_assessment', $validated) || array_key_exists('requires_practical', $validated) || array_key_exists('requires_final_interview', $validated)) {
            $sync = [];
            if (array_key_exists('requires_assessment', $validated)) {
                $sync['requires_assessment'] = (bool) $validated['requires_assessment'];
            }
            if (array_key_exists('requires_practical', $validated)) {
                $sync['requires_practical'] = (bool) $validated['requires_practical'];
            }
            if (array_key_exists('requires_final_interview', $validated)) {
                $sync['requires_final_interview'] = (bool) $validated['requires_final_interview'];
            }
            \Modules\RecruitmentManagement\Models\JobPost::where('position_id', $position->position_id)->update($sync);
        }

        HcmCache::flush();

        return response()->json([
            'message' => 'Position updated successfully.',
            'data' => new PositionResource($position->load('department', 'salaryGrade')),
        ]);
    }

    public function destroy(Position $position): JsonResponse
    {
        if ($position->employees()->exists()) {
            return response()->json(['message' => 'Cannot delete a position with assigned employees.'], 422);
        }

        $title = $position->title;
        $position->delete();
        HcmCache::flush();

        return response()->json(['message' => 'Position deleted successfully.']);
    }

    private function nextCode(): string
    {
        return DB::transaction(function () {
            DB::selectOne('SELECT GET_LOCK(?, 5)', ['position_code_gen']);
            try {
                $count = Position::count() + 1;

                return 'POS-' . str_pad((string) $count, 3, '0', STR_PAD_LEFT);
            } finally {
                DB::selectOne('SELECT RELEASE_LOCK(?)', ['position_code_gen']);
            }
        });
    }
}