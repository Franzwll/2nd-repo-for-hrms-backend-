<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PositionAssessmentQuestion extends Model
{
    protected $table = 'position_assessment_questions';
    protected $primaryKey = 'question_id';

    protected $fillable = [
        'position_id',
        'title',
        'category',
        'scenario',
        'options_json',
        'correct_index',
        'points',
        'is_active',
    ];

    protected $casts = [
        'options_json' => 'array',
        'correct_index' => 'integer',
        'points' => 'decimal:2',
        'is_active' => 'boolean',
    ];

    protected $attributes = [
        'category' => 'Role Knowledge',
        'points' => 20.00,
        'is_active' => true,
    ];

    public function position(): BelongsTo
    {
        return $this->belongsTo(Position::class, 'position_id', 'position_id');
    }
}
