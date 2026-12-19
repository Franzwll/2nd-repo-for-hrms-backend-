<?php

namespace App\Policies;

use App\Models\Position;
use App\Models\PositionAssessmentQuestion;
use App\Models\SystemUser;

class PositionAssessmentQuestionPolicy
{
    /**
     * Determine if the user can view any assessment questions.
     */
    public function viewAny(SystemUser $user, Position $position): bool
    {
        return $user->isSuperAdmin() || $user->hasModuleAccess('Core HCM');
    }

    /**
     * Determine if the user can create assessment questions.
     */
    public function create(SystemUser $user, Position $position): bool
    {
        return $user->isSuperAdmin() || $user->hasModuleAccess('Core HCM');
    }

    /**
     * Determine if the user can update an assessment question.
     */
    public function update(SystemUser $user, PositionAssessmentQuestion $question): bool
    {
        return $user->isSuperAdmin() || $user->hasModuleAccess('Core HCM');
    }

    /**
     * Determine if the user can delete an assessment question.
     */
    public function delete(SystemUser $user, PositionAssessmentQuestion $question): bool
    {
        return $user->isSuperAdmin() || $user->hasModuleAccess('Core HCM');
    }
}
