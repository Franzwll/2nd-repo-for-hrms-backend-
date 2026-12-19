<?php

use Illuminate\Support\Facades\Route;
use Modules\ApplicantManagement\Http\Controllers\ApplicantManagementController;
use Modules\ApplicantManagement\Http\Controllers\ApplicantAssessmentController;
use Modules\ApplicantManagement\Http\Controllers\AssessmentTestController;
use Modules\ApplicantManagement\Http\Controllers\AssessmentInviteController;
use Modules\ApplicantManagement\Http\Controllers\ApplicantDocumentController;
use Modules\ApplicantManagement\Http\Controllers\FinalEvaluationController;
use Modules\ApplicantManagement\Http\Controllers\FacilityController;
use Modules\ApplicantManagement\Http\Controllers\PracticalTestController;
use Modules\ApplicantManagement\Http\Controllers\ScreeningEvaluationController;
use Modules\ApplicantManagement\Http\Controllers\ScreeningReferenceController;
use Modules\ApplicantManagement\Http\Controllers\ScreeningRequirementTemplateController;
use Modules\ApplicantManagement\Http\Controllers\InterviewController;
use Modules\ApplicantManagement\Http\Controllers\AssessmentConfigController;

/*
 * Resume file preview (token auth, no auth:sanctum header required).
 *
 * The Applicant Management review dialog previews resumes inside a browser
 * <iframe>/<img>, which cannot send an Authorization header, so this route
 * authenticates directly from the ?token= query param (Bearer fallback)
 * instead of relying on the auth:sanctum middleware. Permission is checked
 * in the controller. Serving through /api (not the public /storage symlink)
 * keeps the preview same-origin so the browser renders PDFs/images inline
 * instead of a blank white box.
 */
Route::prefix('v1')->middleware('api')->group(function () {
     Route::get('applicants/{applicant}/resume-document', [ApplicantManagementController::class, 'resumeDocument'])
          ->name('applicants.resume-document');

     // Supporting-document file preview / download (same token-auth rationale
     // as the resume preview above: <iframe>/<a> requests carry ?token=).
     Route::get('applicant-documents/{applicantDocument}/file', [ApplicantDocumentController::class, 'file'])
          ->name('applicants.documents.file');

     // Applicant-facing assessment test (PUBLIC — no login). The staff member
     // generates a single-use link; the applicant opens it on their own device
     // to answer. The answer key never leaves the server and scoring happens on
     // submit, so these two routes intentionally sit outside auth:sanctum.
     Route::get('assessment-invites/{token}', [AssessmentInviteController::class, 'show'])
          ->name('assessment-invites.show');

     Route::post('assessment-invites/{token}/submit', [AssessmentInviteController::class, 'submit'])
          ->name('assessment-invites.submit');
});

Route::prefix('v1')
     ->middleware(['auth:sanctum', 'permission:Applicant Management'])
     ->group(function () {

           /* ------------------------------------------------------------------ */
           /* Applicants                                                           */
           /* ------------------------------------------------------------------ */
           Route::get('applicants/stats', [ApplicantManagementController::class, 'stats'])
                ->name('applicants.stats');

           // Preview screening for an uploaded resume (no applicant created yet)
           Route::post('applicants/screen-resume', [ApplicantManagementController::class, 'screenResume'])
                ->name('applicants.screen-resume');

           // Lightweight NLP extraction (profile only) - autofills wizard contact fields
           Route::post('applicants/extract-resume', [ApplicantManagementController::class, 'extractResume'])
                ->name('applicants.extract-resume');

           // Latest full spaCy screening detail for one applicant
           Route::get('applicants/{applicant}/screening', [ApplicantManagementController::class, 'screeningDetail'])
                ->name('applicants.screening');

           // Previous applications + cooldown countdown (HR profile strip)
           Route::get('applicants/{applicant}/history', [ApplicantManagementController::class, 'history'])
                ->name('applicants.history');

           // HR allows early re-application (lifts cooldown, audited)
           Route::post('applicants/{applicant}/cooldown/override', [ApplicantManagementController::class, 'overrideCooldown'])
                ->name('applicants.cooldown.override');

           // Recompute the ranking score/status with the current supporting-
           // document evidence (after uploading / re-verifying documents).
           Route::post('applicants/{applicant}/screening/recompute', [ApplicantManagementController::class, 'recomputeScreening'])
                ->name('applicants.screening.recompute');

          // Research evaluation (SOP 1/2/3/5)
          Route::post('applicants/{applicant}/ground-truth', [ScreeningEvaluationController::class, 'storeGroundTruth'])
               ->name('applicants.ground-truth');
          Route::get('applicants/screening-stats', [ScreeningEvaluationController::class, 'stats'])
               ->name('applicants.screening-stats');
          Route::get('evaluation/sop2-detection', [ScreeningEvaluationController::class, 'sop2'])
               ->name('evaluation.sop2');
          Route::get('evaluation/sop3-screening-metrics', [ScreeningEvaluationController::class, 'sop3'])
               ->name('evaluation.sop3');
          Route::get('evaluation/sop5-score-alignment', [ScreeningEvaluationController::class, 'sop5'])
               ->name('evaluation.sop5');

           // DB-managed screening reference data (skills/roles/certifications + aliases)
           Route::get('screening/reference-data', [ScreeningReferenceController::class, 'index'])
                ->name('screening.reference-data');
           Route::get('screening/reference-data/list', [ScreeningReferenceController::class, 'list'])
                ->name('screening.reference-data.list');

           // NLP service status + HR scoring configuration (Screening Setup dialog)
           Route::get('screening/status', [ScreeningReferenceController::class, 'status'])
                ->name('screening.status');
           Route::put('screening/configuration', [ScreeningReferenceController::class, 'saveConfiguration'])
                ->name('screening.configuration.save');
           // Drop a per-position override so the role inherits the general config.
           Route::delete('screening/configuration/{positionId}', [ScreeningReferenceController::class, 'resetConfiguration'])
                ->whereNumber('positionId')
                ->name('screening.configuration.reset');

           Route::post('screening/reference-data', [ScreeningReferenceController::class, 'store'])
                ->name('screening.reference-data.store');
          Route::put('screening/reference-data/{id}', [ScreeningReferenceController::class, 'update'])
               ->name('screening.reference-data.update');
          Route::patch('screening/reference-data/{id}/toggle', [ScreeningReferenceController::class, 'toggle'])
               ->name('screening.reference-data.toggle');
          Route::delete('screening/reference-data/{id}', [ScreeningReferenceController::class, 'destroy'])
               ->name('screening.reference-data.destroy');

          // Requirement templates (Screening Setup) — reusable per-position
          // requirement entities applied to a job post in the Job Post Builder.
          Route::get('screening/requirement-templates', [ScreeningRequirementTemplateController::class, 'index'])
               ->name('screening.requirement-templates.index');
          Route::post('screening/requirement-templates', [ScreeningRequirementTemplateController::class, 'store'])
               ->name('screening.requirement-templates.store');
          Route::put('screening/requirement-templates/{id}', [ScreeningRequirementTemplateController::class, 'update'])
               ->name('screening.requirement-templates.update');
          Route::patch('screening/requirement-templates/{id}/toggle', [ScreeningRequirementTemplateController::class, 'toggle'])
               ->name('screening.requirement-templates.toggle');
          Route::delete('screening/requirement-templates/{id}', [ScreeningRequirementTemplateController::class, 'destroy'])
               ->name('screening.requirement-templates.destroy');

          Route::apiResource('applicants', ApplicantManagementController::class)
               ->parameters(['applicants' => 'applicant'])
               ->names('applicant');

          // Advance applicant to Offer / Hired stage
          Route::post('applicants/{applicant}/hire', [ApplicantManagementController::class, 'hire'])
               ->name('applicants.hire');

          // Super Admin: return a Rejected / Hired applicant to an active
          // stage and resume their recruitment process.
          Route::post('applicants/{applicant}/return-to-pipeline', [ApplicantManagementController::class, 'returnToPipeline'])
               ->name('applicants.return-to-pipeline');

          Route::post('applicants/{applicant}/move-to-stage', [ApplicantManagementController::class, 'moveToStage'])
               ->name('applicants.move-to-stage');

          Route::post('applicants/{applicant}/reopen', [ApplicantManagementController::class, 'reopenApplication'])
               ->name('applicants.reopen');

          Route::post('applicants/{applicant}/correct-hiring', [ApplicantManagementController::class, 'correctHiringDecision'])
               ->name('applicants.correct-hiring');

          Route::post('applicants/{applicant}/archive', [ApplicantManagementController::class, 'archiveApplicant'])
               ->name('applicants.archive');
          Route::post('applicants/{applicant}/restore', [ApplicantManagementController::class, 'restoreApplicant'])
               ->name('applicants.restore');

          Route::post('applicants/{applicant}/block', [ApplicantManagementController::class, 'blockApplicant'])
               ->name('applicants.block');
          Route::post('applicants/{applicant}/unblock', [ApplicantManagementController::class, 'unblockApplicant'])
               ->name('applicants.unblock');

          // Send email (accept / reject / offer) to applicant
          Route::post('applicants/{applicant}/send-email', [ApplicantManagementController::class, 'sendEmail'])
               ->name('applicants.send-email');

          /* ------------------------------------------------------------------ */
          /* Interviews                                                           */
          /* ------------------------------------------------------------------ */
          Route::apiResource('interviews', InterviewController::class)
               ->parameters(['interviews' => 'interview'])
               ->except(['create', 'edit'])
               ->names('interview');

          // Facility request: confirm the reserved interview facility (mock
          // auto-approval) and automatically email the applicant.
          Route::post('interviews/{interview}/facility-approve', [InterviewController::class, 'facilityApprove'])
               ->name('interview.facility-approve');

          // Meeting SDK signature for the embedded in-popup Zoom meeting
          // (frontend Component View). Falls back gracefully when unconfigured.
          Route::post('interviews/{interview}/zoom-signature', [InterviewController::class, 'zoomSignature'])
               ->name('interview.zoom-signature');

          // Save interviewer notes during/after the interview
          Route::patch('interviews/{interview}/notes', [InterviewController::class, 'saveNotes'])
               ->name('interview.save-notes');

          /* ------------------------------------------------------------------ */
          /* Facilities                                                           */
          /* ------------------------------------------------------------------ */
          Route::get('facilities', [FacilityController::class, 'index'])
               ->name('facilities.index');

           /* Global assessment switches (owned by Core HCM, read here)          */
          Route::get('assessments/config', [AssessmentConfigController::class, 'show'])
               ->name('assessments.config');


          /* ------------------------------------------------------------------ */
          /* Interview assessments (criteria comments + Passed/Failed verdict)    */
          /* ------------------------------------------------------------------ */
          Route::get('assessments', [ApplicantAssessmentController::class, 'index'])
               ->name('assessments.index');

          Route::post('applicants/{applicant}/assessments', [ApplicantAssessmentController::class, 'store'])
               ->name('applicants.assessments.store');

          Route::put('assessments/{assessment}', [ApplicantAssessmentController::class, 'update'])
               ->name('assessments.update');

          /* ------------------------------------------------------------------ */
          /* Assessment tests (after interview assessment)                        */
          /* ------------------------------------------------------------------ */
          Route::get('assessment-tests', [AssessmentTestController::class, 'index'])
               ->name('assessment-tests.index');

          Route::post('applicants/{applicant}/assessment-tests', [AssessmentTestController::class, 'store'])
               ->name('applicants.assessment-tests.store');

          Route::put('assessment-tests/{assessmentTest}', [AssessmentTestController::class, 'update'])
               ->name('assessment-tests.update');

          /* ------------------------------------------------------------------ */
          /* Assessment test LINKS (applicant answers on their own device)        */
          /* ------------------------------------------------------------------ */
          Route::get('assessment-invites', [AssessmentInviteController::class, 'index'])
               ->name('assessment-invites.index');

          Route::post('applicants/{applicant}/assessment-invites', [AssessmentInviteController::class, 'store'])
               ->name('applicants.assessment-invites.store');

          Route::get('applicants/{applicant}/assessment-questions', [AssessmentInviteController::class, 'bank'])
               ->name('applicants.assessment-questions.bank');

          /* ------------------------------------------------------------------ */
          /* Practical assessments (designated positions only)                    */
          /* ------------------------------------------------------------------ */
          Route::get('practical-tests', [PracticalTestController::class, 'index'])
               ->name('practical-tests.index');

          Route::post('applicants/{applicant}/practical-tests', [PracticalTestController::class, 'store'])
               ->name('applicants.practical-tests.store');

          Route::put('practical-tests/{practicalTest}', [PracticalTestController::class, 'update'])
               ->name('practical-tests.update');

          /* ------------------------------------------------------------------ */
          /* Final evaluations (whole-process verdict)                            */
          /* ------------------------------------------------------------------ */
           Route::get('final-evaluations', [FinalEvaluationController::class, 'index'])
                ->name('final-evaluations.index');

           Route::get('applicants/{applicant}/final-evaluations/preview', [FinalEvaluationController::class, 'preview'])
                ->name('applicants.final-evaluations.preview');

           Route::post('applicants/{applicant}/final-evaluations', [FinalEvaluationController::class, 'store'])
                ->name('applicants.final-evaluations.store');

          Route::put('final-evaluations/{finalEvaluation}', [FinalEvaluationController::class, 'update'])
               ->name('final-evaluations.update');

          /* ------------------------------------------------------------------ */
          /* Offer workflow — email the offer after the final evaluation and     */
          /* record the applicant's reply (7-day response window).               */
          /* ------------------------------------------------------------------ */
          Route::post('applicants/{applicant}/offer', [FinalEvaluationController::class, 'offer'])
               ->name('applicants.offer.send');

          Route::post('applicants/{applicant}/offer/response', [FinalEvaluationController::class, 'respondToOffer'])
               ->name('applicants.offer.respond');

          Route::post('applicants/{applicant}/offer/counter', [FinalEvaluationController::class, 'counter'])
               ->name('applicants.offer.counter');

          Route::post('applicants/{applicant}/offer/counter/{negotiation}/decision', [FinalEvaluationController::class, 'decideCounter'])
               ->name('applicants.offer.counter.decision');

          /* ------------------------------------------------------------------ */
          /* Verification documents (COE / Certificate / Credential / Others)     */
          /* ------------------------------------------------------------------ */
          Route::post('applicants/{applicant}/documents', [ApplicantDocumentController::class, 'store'])
               ->name('applicants.documents.store');

          Route::get('applicants/{applicant}/documents', [ApplicantDocumentController::class, 'index'])
               ->name('applicants.documents.index');

          Route::delete('applicant-documents/{applicantDocument}', [ApplicantDocumentController::class, 'destroy'])
               ->name('applicants.documents.destroy');

          Route::post('applicant-documents/{applicantDocument}/verify', [ApplicantDocumentController::class, 'verify'])
               ->name('applicants.documents.verify');

          Route::post('applicant-documents/{applicantDocument}/override', [ApplicantDocumentController::class, 'override'])
               ->name('applicants.documents.override');
     });
