<?php

namespace Tests\Feature;

use App\Models\Department;
use App\Models\Position;
use App\Models\PositionAssessmentQuestion;
use App\Models\SystemUser;
use App\Models\SystemRole;
use Laravel\Sanctum\Sanctum;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\ApplicantManagement\Models\AssessmentInvite;
use Modules\RecruitmentManagement\Models\JobPost;
use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class AssessmentInviteWithBankTest extends TestCase
{
    use RefreshesSeededDatabase;

    protected SystemUser $user;
    protected Position $position;
    protected JobPost $jobPost;
    protected Applicant $applicant;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = SystemUser::create([
            'username' => 'test_user',
            'email' => 'test@test.com',
            'password_hash' => bcrypt('password'),
            'full_name' => 'Test User',
            'role_id' => 1, // Super admin
            'status' => 'Active',
        ]);

        $department = Department::first() ?? Department::create([
            'name' => 'Test Department',
            'description' => 'Test',
        ]);
        
        $this->position = Position::create([
            'position_code' => 'TEST-001',
            'title' => 'Restaurant Server',
            'department_id' => $department->department_id,
            'level' => 'Entry',
            'headcount' => 1,
            'filled_count' => 0,
            'requires_assessment' => true,
        ]);

        $this->jobPost = JobPost::create([
            'position_id' => $this->position->position_id,
            'department_id' => $department->department_id,
            'title' => 'Restaurant Server',
            'summary' => 'Serve guests',
            'description' => 'Provide excellent service',
            'employment_type' => 'Full-time',
            'status' => 'Draft',
        ]);

        $this->applicant = Applicant::create([
            'applicant_code' => 'APP-001',
            'job_post_id' => $this->jobPost->job_post_id,
            'name' => 'John Doe',
            'email' => 'john@example.com',
            'stage' => 'Assessment Test',
            'status' => 'fit',
            'applied_at' => now(),
        ]);
    }

    public function test_invite_draws_questions_from_position_bank(): void
    {
        // Create assessment questions for the position.
        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Guest Service 1',
            'category' => 'Guest Service',
            'scenario' => 'Scenario 1',
            'options_json' => ['A', 'B', 'C', 'D'],
            'correct_index' => 0,
            'points' => 20,
            'is_active' => true,
        ]);

        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Safety 1',
            'category' => 'Safety',
            'scenario' => 'Scenario 2',
            'options_json' => ['W', 'X', 'Y', 'Z'],
            'correct_index' => 1,
            'points' => 20,
            'is_active' => true,
        ]);

        Sanctum::actingAs($this->user);

        $response = $this->postJson("/api/v1/applicants/{$this->applicant->applicant_id}/assessment-invites", [
            'count' => 2,
        ]);

        $response->assertCreated();

        $invite = AssessmentInvite::where('applicant_id', $this->applicant->applicant_id)->first();
        $this->assertNotNull($invite);
        $this->assertCount(2, $invite->questions_json);
        $this->assertEqualsCanonicalizing(
            ['Guest Service 1', 'Safety 1'],
            array_column($invite->questions_json, 'title')
        );
    }

    public function test_staff_can_load_active_bank_for_applicant_runner(): void
    {
        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Active Bank Question',
            'category' => 'Guest Service',
            'scenario' => 'Active scenario',
            'options_json' => ['A', 'B', 'C', 'D'],
            'correct_index' => 2,
            'points' => 20,
            'is_active' => true,
        ]);

        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Inactive Bank Question',
            'category' => 'Safety',
            'scenario' => 'Inactive scenario',
            'options_json' => ['W', 'X', 'Y', 'Z'],
            'correct_index' => 1,
            'points' => 20,
            'is_active' => false,
        ]);

        Sanctum::actingAs($this->user);

        $response = $this->getJson("/api/v1/applicants/{$this->applicant->applicant_id}/assessment-questions");

        $response->assertOk()
            ->assertJsonPath('position_title', 'Restaurant Server')
            ->assertJsonCount(1, 'questions')
            ->assertJsonPath('questions.0.title', 'Active Bank Question')
            ->assertJsonPath('questions.0.correct_index', 2);
    }

    public function test_invite_rejects_empty_bank(): void
    {
        // No questions created for the position.
        Sanctum::actingAs($this->user);

        $response = $this->postJson("/api/v1/applicants/{$this->applicant->applicant_id}/assessment-invites", [
            'count' => 10,
        ]);

        $response->assertStatus(422)
            ->assertJsonFragment(['message' => 'This position has no assessment questions yet. Add or generate them in Core HCM → Edit Position → Assessment Questions.']);
    }

    public function test_invite_draws_only_active_questions(): void
    {
        // Create active and inactive questions.
        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Active Question',
            'category' => 'Guest Service',
            'scenario' => 'Active',
            'options_json' => ['A', 'B', 'C', 'D'],
            'correct_index' => 0,
            'points' => 20,
            'is_active' => true,
        ]);

        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Inactive Question',
            'category' => 'Guest Service',
            'scenario' => 'Inactive',
            'options_json' => ['W', 'X', 'Y', 'Z'],
            'correct_index' => 1,
            'points' => 20,
            'is_active' => false,
        ]);

        Sanctum::actingAs($this->user);

        $response = $this->postJson("/api/v1/applicants/{$this->applicant->applicant_id}/assessment-invites", [
            'count' => 10,
        ]);

        $response->assertCreated();

        $invite = AssessmentInvite::where('applicant_id', $this->applicant->applicant_id)->first();
        $this->assertCount(1, $invite->questions_json);
        $this->assertEquals('Active Question', $invite->questions_json[0]['title']);
    }

    public function test_invite_includes_category_in_questions(): void
    {
        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Test Question',
            'category' => 'Guest Service',
            'scenario' => 'Test scenario',
            'options_json' => ['A', 'B', 'C', 'D'],
            'correct_index' => 0,
            'points' => 20,
            'is_active' => true,
        ]);

        Sanctum::actingAs($this->user);

        $response = $this->postJson("/api/v1/applicants/{$this->applicant->applicant_id}/assessment-invites", [
            'count' => 1,
        ]);

        $response->assertCreated();

        $invite = AssessmentInvite::where('applicant_id', $this->applicant->applicant_id)->first();
        $this->assertEquals('Guest Service', $invite->questions_json[0]['category']);
    }

    public function test_staff_list_includes_questions_and_answers_for_completed_invite(): void
    {
        $invite = AssessmentInvite::create([
            'token' => 'test-token',
            'applicant_id' => $this->applicant->applicant_id,
            'created_by_user_id' => $this->user->system_user_id,
            'test_title' => 'Test Assessment',
            'questions_json' => [
                [
                    'title' => 'Q1',
                    'category' => 'Guest Service',
                    'scenario' => 'S1',
                    'options' => ['A', 'B', 'C', 'D'],
                    'correctIndex' => 0,
                    'points' => 20,
                ],
            ],
            'answers_json' => [0],
            'passing_score' => 75.00,
            'total_score' => 100.00,
            'result' => 'Passed',
            'status' => 'Completed',
            'submitted_at' => now(),
            'expires_at' => now()->addDays(7),
        ]);

        Sanctum::actingAs($this->user);

        $response = $this->getJson("/api/v1/assessment-invites?applicant_id={$this->applicant->applicant_id}");

        $response->assertOk();
        
        $data = $response->json('data');
        $this->assertCount(1, $data);
        $this->assertArrayHasKey('questions', $data[0]);
        $this->assertArrayHasKey('answers', $data[0]);
        $this->assertEquals([0], $data[0]['answers']);
    }

    public function test_public_show_strips_correct_index_but_includes_category(): void
    {
        $invite = AssessmentInvite::create([
            'token' => 'test-token-public',
            'applicant_id' => $this->applicant->applicant_id,
            'created_by_user_id' => $this->user->system_user_id,
            'test_title' => 'Public Test',
            'questions_json' => [
                [
                    'title' => 'Q1',
                    'category' => 'Guest Service',
                    'scenario' => 'S1',
                    'options' => ['A', 'B', 'C', 'D'],
                    'correctIndex' => 2,
                    'points' => 20,
                ],
            ],
            'passing_score' => 75.00,
            'status' => 'Pending',
            'expires_at' => now()->addDays(7),
        ]);

        $response = $this->getJson("/api/v1/assessment-invites/test-token-public");

        $response->assertOk();
        
        $questions = $response->json('data.questions');
        $this->assertCount(1, $questions);
        $this->assertEquals('Guest Service', $questions[0]['category']);
        $this->assertArrayNotHasKey('correctIndex', $questions[0]);
        $this->assertArrayNotHasKey('correct_index', $questions[0]);
    }

    public function test_default_test_title_uses_position_title(): void
    {
        PositionAssessmentQuestion::create([
            'position_id' => $this->position->position_id,
            'title' => 'Q1',
            'category' => 'Role Knowledge',
            'scenario' => 'Test',
            'options_json' => ['A', 'B', 'C', 'D'],
            'correct_index' => 0,
            'points' => 20,
            'is_active' => true,
        ]);

        Sanctum::actingAs($this->user);

        $response = $this->postJson("/api/v1/applicants/{$this->applicant->applicant_id}/assessment-invites", [
            'count' => 1,
        ]);

        $response->assertCreated();

        $invite = AssessmentInvite::where('applicant_id', $this->applicant->applicant_id)->first();
        $this->assertEquals('Restaurant Server — Job Knowledge Test', $invite->test_title);
    }
}
