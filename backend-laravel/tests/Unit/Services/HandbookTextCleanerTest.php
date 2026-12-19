<?php
namespace Tests\Unit\Services;
use App\Services\HandbookTextCleaner;
use Tests\TestCase;
class HandbookTextCleanerTest extends TestCase
{
    public function test_empty_and_whitespace_return_empty(): void
    {
        $this->assertSame('', HandbookTextCleaner::clean(''));
        $this->assertSame('', HandbookTextCleaner::clean("  \n  "));
    }
    public function test_strips_running_header_and_footer_and_cid_artifacts(): void
    {
        $text = "INTERNAL USE ONLY - Printed copies are uncontrolled Page 1 of 3\n"
            . "Fire Safety and Emergency Response Handbook | Rev. 4\n"
            . "Real content line.\n(cid:127) bullet item\n\n\nMore prose here.";
        $clean = HandbookTextCleaner::clean($text);
        $this->assertStringNotContainsString('Printed copies are uncontrolled', $clean);
        $this->assertStringNotContainsString('Rev. 4', $clean);
        $this->assertStringNotContainsString('(cid:', $clean);
        $this->assertStringContainsString('Real content line.', $clean);
        $this->assertStringContainsString('- bullet item', $clean);
        $this->assertStringNotContainsString("\n\n\n", $clean);
    }
    public function test_strips_leading_table_of_contents(): void
    {
        $text = "Contents\n1. Purpose, scope, and policy 6\n2. Fire science 9\nPurpose\nThis handbook defines how staff prevent fires.";
        $clean = HandbookTextCleaner::clean($text);
        $this->assertStringNotContainsString('Purpose, scope, and policy 6', $clean);
        $this->assertStringContainsString('This handbook defines how staff prevent fires.', $clean);
    }
    public function test_preserves_ordinary_prose_untouched(): void
    {
        $text = "Staff must evacuate calmly.\nKeep exits clear at all times.";
        $this->assertSame($text, HandbookTextCleaner::clean($text));
    }
}
