<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Position extends Model
{
    protected $table = 'positions';
    protected $primaryKey = 'position_id';

    protected $fillable = [
        'position_code',
        'title',
        'department_id',
        'salary_grade_id',
        'level',
        'headcount',
        'filled_count',
        'requires_assessment',
        'requires_practical',
        'requires_final_interview',
    ];

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class, 'department_id', 'department_id');
    }

    public function salaryGrade(): BelongsTo
    {
        return $this->belongsTo(SalaryGrade::class, 'salary_grade_id', 'salary_grade_id');
    }

    public function employees(): HasMany
    {
        return $this->hasMany(Employee::class, 'position_id', 'position_id');
    }

    public function assessmentQuestions(): HasMany
    {
        return $this->hasMany(PositionAssessmentQuestion::class, 'position_id', 'position_id');
    }

    protected $casts = [
        'requires_assessment' => 'boolean',
        'requires_practical' => 'boolean',
        'requires_final_interview' => 'boolean',
    ];
}
