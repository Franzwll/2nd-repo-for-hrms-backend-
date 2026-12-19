<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->decimal('offer_salary', 12, 2)->nullable()->after('offer_response_recorded_by');
        });

        Schema::table('new_hires', function (Blueprint $table) {
            $table->decimal('offer_salary', 12, 2)->nullable()->after('start_date');
        });

        Schema::table('employees', function (Blueprint $table) {
            $table->decimal('monthly_rate', 12, 2)->nullable()->after('salary_grade_id');
        });

        Schema::create('offer_negotiations', function (Blueprint $table) {
            $table->id('offer_negotiation_id');
            $table->unsignedBigInteger('applicant_id');
            $table->unsignedSmallInteger('round');
            $table->decimal('amount', 12, 2);
            $table->text('note')->nullable();
            $table->string('status', 20);
            $table->timestamp('decided_at')->nullable();
            $table->unsignedBigInteger('decided_by_user_id')->nullable();
            $table->text('decision_note')->nullable();
            $table->timestamps();

            $table->unique(['applicant_id', 'round']);
            $table->index('applicant_id');
            $table->index('status');

            $table->foreign('applicant_id')
                ->references('applicant_id')->on('applicants')
                ->cascadeOnDelete();
            $table->foreign('decided_by_user_id')
                ->references('system_user_id')->on('system_users')
                ->nullOnDelete();
        });

        DB::statement("ALTER TABLE `offer_negotiations` ADD CONSTRAINT `chk_offer_negotiations_status` CHECK (`status` IN ('Pending', 'Accepted', 'Rejected', 'Withdrawn'))");
    }

    public function down(): void
    {
        $version = (string) DB::selectOne('SELECT VERSION() AS v')->v;
        $syntax = str_contains($version, 'MariaDB') ? 'DROP CONSTRAINT' : 'DROP CHECK';

        try {
            DB::statement("ALTER TABLE `offer_negotiations` {$syntax} `chk_offer_negotiations_status`");
        } catch (Throwable) {
            // Constraint may already be gone with the table.
        }

        Schema::dropIfExists('offer_negotiations');

        Schema::table('employees', function (Blueprint $table) {
            $table->dropColumn('monthly_rate');
        });

        Schema::table('new_hires', function (Blueprint $table) {
            $table->dropColumn('offer_salary');
        });

        Schema::table('applicants', function (Blueprint $table) {
            $table->dropColumn('offer_salary');
        });
    }
};
