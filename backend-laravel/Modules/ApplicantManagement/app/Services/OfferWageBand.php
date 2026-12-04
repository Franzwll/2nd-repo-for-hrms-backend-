<?php

namespace Modules\ApplicantManagement\Services;

use App\Models\SystemUser;
use Modules\ApplicantManagement\Models\Applicant;
use Modules\RecruitmentManagement\Models\JobPost;

class OfferWageBand
{
    /** @return array{min: float, max: float}|null */
    public static function forApplicant(Applicant $applicant): ?array
    {
        $applicant->loadMissing([
            'jobPost.position.salaryGrade',
            'finalEvaluation.recommendedJobPost.position.salaryGrade',
        ]);

        $final = $applicant->finalEvaluation;
        $post = $final
            && $final->recommendation === 'For Another Position'
            && $final->recommendedJobPost
            ? $final->recommendedJobPost
            : $applicant->jobPost;

        return self::fromPost($post);
    }

    /** @return array{min: float, max: float}|null */
    private static function fromPost(?JobPost $post): ?array
    {
        $grade = $post?->position?->salaryGrade;
        if ($grade && $grade->min_salary !== null && $grade->max_salary !== null) {
            return ['min' => (float) $grade->min_salary, 'max' => (float) $grade->max_salary];
        }

        if ($post && $post->salary_min !== null && $post->salary_max !== null) {
            return ['min' => (float) $post->salary_min, 'max' => (float) $post->salary_max];
        }

        return null;
    }

    public static function violation(Applicant $applicant, float $amount, ?SystemUser $user): ?string
    {
        $band = self::forApplicant($applicant);
        if ($band === null || ($amount >= $band['min'] && $amount <= $band['max'])) {
            return null;
        }

        $privileged = $user && ($user->isSuperAdmin() || $user->role?->role_name === 'Admin');
        if ($privileged) {
            return null;
        }

        return 'This wage is outside the salary band of '
            . number_format($band['min'], 2) . '–' . number_format($band['max'], 2)
            . '. An Admin or Super Admin must send it.';
    }
}
