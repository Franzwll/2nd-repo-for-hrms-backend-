<?php
namespace Tests\Unit\Services;
use App\Services\ResumeStorage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;
class ResumeStorageTest extends TestCase
{
    public function test_store_preserves_real_extension_with_random_name(): void
    {
        Storage::fake('public');
        $file = UploadedFile::fake()->createWithContent('My Resume.DOCX', 'fake-docx-bytes');
        $path = ResumeStorage::store($file);
        $this->assertStringEndsWith('.docx', $path);
        $this->assertStringStartsWith('resumes/', $path);
        $this->assertStringNotContainsString('My Resume', $path);
        $this->assertTrue(Storage::disk('public')->exists($path));
    }
    public function test_store_without_extension_and_custom_directory(): void
    {
        Storage::fake('public');
        $file = UploadedFile::fake()->createWithContent('resume', 'bytes');
        $path = ResumeStorage::store($file, 'documents');
        $this->assertStringStartsWith('documents/', $path);
        $this->assertStringNotContainsString('.', basename($path));
        $this->assertTrue(Storage::disk('public')->exists($path));
    }
}
