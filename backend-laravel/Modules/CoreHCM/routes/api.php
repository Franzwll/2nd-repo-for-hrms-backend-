<?php

use Illuminate\Support\Facades\Route;
use Modules\CoreHCM\Http\Controllers\DashboardController;
use Modules\CoreHCM\Http\Controllers\GlobalSearchController;
use Modules\CoreHCM\Http\Controllers\UnifiedSearchController;
use Modules\CoreHCM\Http\Controllers\DepartmentController;
use Modules\CoreHCM\Http\Controllers\EmployeeController;
use Modules\CoreHCM\Http\Controllers\HR3RecommendationController;
use Modules\CoreHCM\Http\Controllers\OrgChartController;
use Modules\CoreHCM\Http\Controllers\PositionController;
use Modules\CoreHCM\Http\Controllers\PositionAssessmentQuestionController;
use Modules\CoreHCM\Http\Controllers\PromotionRequestController;
use Modules\CoreHCM\Http\Controllers\SalaryGradeController;

Route::middleware(['auth:sanctum', 'permission:Dashboard'])->prefix('v1')->group(function () {
    Route::get('dashboard/stats', [DashboardController::class, 'stats']);
});

/* Unified site search — auth only; employees group is gated inside the controller. */
Route::middleware(['auth:sanctum', 'throttle:30,1'])->prefix('v1')->group(function () {
    Route::get('search', GlobalSearchController::class);
    Route::get('search/unified', UnifiedSearchController::class);
});

Route::middleware(['auth:sanctum', 'permission:Core HCM'])->prefix('v1')->group(function () {
    /* Read-only endpoints */
    Route::get('departments', [DepartmentController::class, 'index']);
    Route::get('departments/{department}', [DepartmentController::class, 'show']);
    Route::get('positions', [PositionController::class, 'index']);
    Route::get('salary-grades', [SalaryGradeController::class, 'index']);
    Route::get('salary-grades/{salary_grade}', [SalaryGradeController::class, 'show']);
    Route::get('org-chart', [OrgChartController::class, 'index']);
    Route::get('hr3-recommendations', [HR3RecommendationController::class, 'index']);
    Route::get('employees', [EmployeeController::class, 'index']);
    Route::get('employees/{employee}', [EmployeeController::class, 'show']);
    Route::get('promotion-requests', [PromotionRequestController::class, 'index']);
    Route::get('promotion-requests/{promotionRequest}', [PromotionRequestController::class, 'show']);
    
    /* Position Assessment Questions - read */
    Route::get('positions/{position}/assessment-questions', [PositionAssessmentQuestionController::class, 'index']);
});

Route::middleware(['auth:sanctum', 'permission:Core HCM:Edit'])->prefix('v1')->group(function () {
    /* Mutating endpoints */
    Route::post('departments', [DepartmentController::class, 'store']);
    Route::put('departments/{department}', [DepartmentController::class, 'update']);
    Route::delete('departments/{department}', [DepartmentController::class, 'destroy']);
    Route::post('positions', [PositionController::class, 'store']);
    Route::put('positions/{position}', [PositionController::class, 'update']);
    Route::delete('positions/{position}', [PositionController::class, 'destroy']);
    Route::post('salary-grades', [SalaryGradeController::class, 'store']);
    Route::put('salary-grades/{salary_grade}', [SalaryGradeController::class, 'update']);
    Route::delete('salary-grades/{salary_grade}', [SalaryGradeController::class, 'destroy']);
    Route::post('hr3-recommendations/mock', [HR3RecommendationController::class, 'storeMock']);
    Route::post('hr3-recommendations/{recommendation}/acknowledge', [HR3RecommendationController::class, 'acknowledge']);
    Route::post('employees', [EmployeeController::class, 'store']);
    Route::put('employees/{employee}', [EmployeeController::class, 'update']);
    Route::delete('employees/{employee}', [EmployeeController::class, 'destroy']);
    Route::post('employees/{employee}/regularize', [EmployeeController::class, 'regularize']);
    Route::post('employees/{employee}/promote', [EmployeeController::class, 'promote']);
    Route::post('employees/{employee}/transfer', [EmployeeController::class, 'transfer']);
    Route::post('employees/{employee}/exit', [EmployeeController::class, 'exit']);
    Route::post('employees/{employee}/rehire', [EmployeeController::class, 'rehire']);
    Route::post('promotion-requests/{promotionRequest}/review', [PromotionRequestController::class, 'review']);
    Route::post('promotion-requests/{promotionRequest}/forward-to-hr3', [PromotionRequestController::class, 'forwardToHr3']);
    Route::post('promotion-requests/{promotionRequest}/hr3-result', [PromotionRequestController::class, 'linkHr3Result']);
    
    /* Position Assessment Questions - mutate */
    Route::post('positions/{position}/assessment-questions', [PositionAssessmentQuestionController::class, 'store']);
    Route::post('positions/{position}/assessment-questions/bulk', [PositionAssessmentQuestionController::class, 'bulkStore']);
    Route::post('positions/{position}/assessment-questions/generate', [PositionAssessmentQuestionController::class, 'generate']);
    Route::put('assessment-questions/{question:question_id}', [PositionAssessmentQuestionController::class, 'update']);
    Route::delete('assessment-questions/{question:question_id}', [PositionAssessmentQuestionController::class, 'destroy']);
});