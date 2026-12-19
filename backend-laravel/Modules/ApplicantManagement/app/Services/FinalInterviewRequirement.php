<?php

namespace Modules\ApplicantManagement\Services;

use App\Models\Position as CorePosition;
use Modules\RecruitmentManagement\Models\JobPost;

/**
 * Single source of truth for "does this position require a Final Interview round?".
 *
 * Core HCM OWNS this flag: positions.requires_final_interview (toggled in
 * the Department & Position module) is authoritative. The job_posts column
 * is kept in sync by PositionController::update() and acts as a read-only
 * fallback for older rows.
 *
 * Priority: position.requires_final_interview (Core HCM owner)
 *           > job_post.requires_final_interview (copy-down fallback)
 *           > false
 */
class FinalInterviewRequirement
{
    /**
     * True when the Final Interview round applies to this applicant's post.
     */
    public static function required(?JobPost $jobPost, ?string $position = null, ?CorePosition $corePosition = null): bool
    {
        // 1. Core HCM Position flag — OWNER.
        $pos = $corePosition ?? ($jobPost ? $jobPost->position : null);
        if (! $pos && $jobPost && $jobPost->position_id) {
            $pos = CorePosition::find($jobPost->position_id);
        }
        if (! $pos && $position) {
            $pos = CorePosition::where('title', trim($position))->first();
        }

        if ($pos !== null && $pos->requires_final_interview !== null) {
            return (bool) $pos->requires_final_interview;
        }

        // 2. Legacy job post flag — read-only fallback.
        if ($jobPost && $jobPost->requires_final_interview !== null) {
            return (bool) $jobPost->requires_final_interview;
        }

        return false;
    }
}
