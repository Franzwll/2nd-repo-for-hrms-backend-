<?php

use App\Http\Controllers\Dev\NlpAccuracyController;
use App\Http\Controllers\Dev\ServiceTestController;
use Illuminate\Support\Facades\Route;

/*
 * Dev-only tester endpoints behind the /test-services UI page.
 * No auth middleware on purpose: like the existing unauthenticated Python
 * debug consoles (test-nlp-* pages), these pages must open without login.
 * The controllers 404 outside local/testing environments, which is the
 * actual security boundary — never expose this file in production routing.
 */
Route::prefix('v1/dev')->group(function () {
    Route::get('service-tests', [ServiceTestController::class, 'index']);
    Route::post('service-tests/{key}/run', [ServiceTestController::class, 'run'])
        ->where('key', '[a-z0-9\-]+');
    Route::post('nlp-accuracy/run', [NlpAccuracyController::class, 'run']);
});
