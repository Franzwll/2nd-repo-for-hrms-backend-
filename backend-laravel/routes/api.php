<?php

use App\Http\Controllers\Dev\NlpAccuracyController;
use App\Http\Controllers\Dev\ServiceTestController;
use Illuminate\Support\Facades\Route;

/*
 * Dev-only tester endpoints behind the /test-services UI page.
 * Both controllers additionally 404 outside local/testing environments.
 */
Route::prefix('v1/dev')->middleware('auth:sanctum')->group(function () {
    Route::get('service-tests', [ServiceTestController::class, 'index']);
    Route::post('service-tests/{key}/run', [ServiceTestController::class, 'run'])
        ->where('key', '[a-z0-9\-]+');
    Route::post('nlp-accuracy/run', [NlpAccuracyController::class, 'run']);
});
