<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // The report buttons now read "Generate report" (sentence case);
        // keep the seeded chatbot guidance pointing at the same label.
        DB::table('chatbot_faqs')
            ->where('question', 'How do I export a report?')
            ->update([
                'answer' => DB::raw("REPLACE(answer, 'Generate Report', 'Generate report')"),
            ]);
    }

    public function down(): void
    {
        DB::table('chatbot_faqs')
            ->where('question', 'How do I export a report?')
            ->update([
                'answer' => DB::raw("REPLACE(answer, 'Generate report', 'Generate Report')"),
            ]);
    }
};
