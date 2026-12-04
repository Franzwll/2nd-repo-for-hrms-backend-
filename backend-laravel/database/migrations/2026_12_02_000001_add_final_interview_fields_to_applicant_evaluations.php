<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicant_evaluations', function (Blueprint $table) {
            if (! Schema::hasColumn('applicant_evaluations', 'final_interview_required')) {
                $table->boolean('final_interview_required')->default(false)->after('interview_result');
            }
            if (! Schema::hasColumn('applicant_evaluations', 'final_interview_score')) {
                $table->decimal('final_interview_score', 5, 2)->nullable()->after('final_interview_required');
            }
            if (! Schema::hasColumn('applicant_evaluations', 'final_interview_result')) {
                $table->string('final_interview_result', 32)->nullable()->after('final_interview_score');
            }
        });
    }

    public function down(): void
    {
        Schema::table('applicant_evaluations', function (Blueprint $table) {
            $cols = array_filter([
                Schema::hasColumn('applicant_evaluations', 'final_interview_result') ? 'final_interview_result' : null,
                Schema::hasColumn('applicant_evaluations', 'final_interview_score') ? 'final_interview_score' : null,
                Schema::hasColumn('applicant_evaluations', 'final_interview_required') ? 'final_interview_required' : null,
            ]);
            if (! empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};
