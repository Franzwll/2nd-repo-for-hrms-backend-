<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('position_assessment_questions', function (Blueprint $table) {
            $table->id('question_id');
            $table->unsignedBigInteger('position_id');
            $table->string('title', 190);
            $table->string('category', 80)->default('Role Knowledge');
            $table->text('scenario')->nullable();
            $table->json('options_json');
            $table->unsignedTinyInteger('correct_index');
            $table->decimal('points', 5, 2)->default(20.00);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->foreign('position_id')
                ->references('position_id')
                ->on('positions')
                ->onDelete('cascade');

            $table->index('position_id');
            $table->index(['position_id', 'is_active']);
            $table->index(['position_id', 'category']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('position_assessment_questions');
    }
};
