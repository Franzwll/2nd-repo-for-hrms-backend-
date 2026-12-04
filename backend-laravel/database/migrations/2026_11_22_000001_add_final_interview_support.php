<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Adds Final Interview support:
     *   - interviews.round            ('Initial'|'Final', default 'Initial')
     *   - applicant_evaluations.round (nullable, backfill 'Initial' for interview_assessment rows)
     *   - positions.requires_final_interview  (boolean, default false)
     *   - job_posts.requires_final_interview  (boolean, default false)
     *   - Extends chk_applicants_stage to include 'Final Interview'
     */
    public function up(): void
    {
        // 1. interviews.round
        Schema::table('interviews', function (Blueprint $table) {
            $table->string('round', 10)->default('Initial')->after('mode');
            $table->index(['applicant_id', 'round'], 'interviews_applicant_round_index');
        });
        DB::statement("ALTER TABLE `interviews` ADD CONSTRAINT `chk_interviews_round` CHECK (`round` IN ('Initial', 'Final'))");

        // 2. applicant_evaluations.round
        Schema::table('applicant_evaluations', function (Blueprint $table) {
            $table->string('round', 10)->nullable()->after('eval_type');
        });
        DB::statement("ALTER TABLE `applicant_evaluations` ADD CONSTRAINT `chk_applicant_evaluations_round` CHECK (`round` IS NULL OR `round` IN ('Initial', 'Final'))");
        // Backfill: existing interview_assessment rows get 'Initial'
        DB::statement("UPDATE `applicant_evaluations` SET `round` = 'Initial' WHERE `eval_type` = 'interview_assessment' AND `round` IS NULL");

        // 3. positions.requires_final_interview
        Schema::table('positions', function (Blueprint $table) {
            $table->boolean('requires_final_interview')->default(false)->after('requires_practical');
        });

        // 4. job_posts.requires_final_interview
        Schema::table('job_posts', function (Blueprint $table) {
            $table->boolean('requires_final_interview')->default(false)->after('requires_assessment');
        });

        // 5. Extend stage CHECK to include 'Final Interview'
        $this->dropStageCheck();
        DB::statement("ALTER TABLE `applicants` ADD CONSTRAINT `chk_applicants_stage` CHECK (`stage` IN ('Screened', 'Interview Scheduled', 'Assessed', 'Offer', 'Hired', 'Rejected', 'Accepted', 'Assessment Test', 'Practical Test', 'Final Evaluation', 'Final Interview'))");

        // 6. Extend interviews status CHECK to include 'Cancelled'
        $version = (string) DB::selectOne('SELECT VERSION() AS v')->v;
        $syntax = str_contains($version, 'MariaDB') ? 'DROP CONSTRAINT' : 'DROP CHECK';
        try {
            DB::statement("ALTER TABLE `interviews` {$syntax} `chk_interviews_status`");
        } catch (\Throwable) {}
        DB::statement("ALTER TABLE `interviews` ADD CONSTRAINT `chk_interviews_status` CHECK (`status` IN ('Scheduled', 'Completed', 'No Show', 'Cancelled'))");
    }

    public function down(): void
    {
        // Active applicants still sitting at Final Interview would violate the
        // restored CHECK; move them back to the last stage the old schema allows.
        DB::table('applicants')->where('stage', 'Final Interview')->update(['stage' => 'Assessed']);

        // Restore stage CHECK (without 'Final Interview')
        $this->dropStageCheck();
        DB::statement("ALTER TABLE `applicants` ADD CONSTRAINT `chk_applicants_stage` CHECK (`stage` IN ('Screened', 'Interview Scheduled', 'Assessed', 'Offer', 'Hired', 'Rejected', 'Accepted', 'Assessment Test', 'Practical Test', 'Final Evaluation'))");

        // Drop job_posts flag
        Schema::table('job_posts', function (Blueprint $table) {
            $table->dropColumn('requires_final_interview');
        });

        // Drop positions flag
        Schema::table('positions', function (Blueprint $table) {
            $table->dropColumn('requires_final_interview');
        });

        // Drop applicant_evaluations.round
        $this->dropConstraintIfExists('applicant_evaluations', 'chk_applicant_evaluations_round');
        Schema::table('applicant_evaluations', function (Blueprint $table) {
            $table->dropColumn('round');
        });

        // Drop interviews.round
        $this->dropConstraintIfExists('interviews', 'chk_interviews_round');
        Schema::table('interviews', function (Blueprint $table) {
            $table->dropIndex('interviews_applicant_round_index');
            $table->dropColumn('round');
        });
    }

    private function dropStageCheck(): void
    {
        $version = (string) DB::selectOne('SELECT VERSION() AS v')->v;
        $syntax = str_contains($version, 'MariaDB') ? 'DROP CONSTRAINT' : 'DROP CHECK';

        try {
            DB::statement("ALTER TABLE `applicants` {$syntax} `chk_applicants_stage`");
        } catch (Throwable) {
            // Constraint may not exist yet on a fresh schema — nothing to drop.
        }
    }

    private function dropConstraintIfExists(string $table, string $name): void
    {
        $version = (string) DB::selectOne('SELECT VERSION() AS v')->v;
        $syntax = str_contains($version, 'MariaDB') ? 'DROP CONSTRAINT' : 'DROP CHECK';

        try {
            DB::statement("ALTER TABLE `{$table}` {$syntax} `{$name}`");
        } catch (Throwable) {
            // May not exist — ignore.
        }
    }
};
