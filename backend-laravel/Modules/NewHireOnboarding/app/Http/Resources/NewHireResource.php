<?php

namespace Modules\NewHireOnboarding\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class NewHireResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'new_hire_id'         => $this->new_hire_id,
            'new_hire_code'       => $this->new_hire_code,
            'applicant_id'        => $this->applicant_id,
            'employee_id'         => $this->employee_id,
            'name'                => $this->name,
            'email'               => $this->email,
            'phone'               => $this->phone,
            'position_id'         => $this->position_id,
            'department_id'       => $this->department_id,
            'department'          => $this->whenLoaded('department', fn () => $this->department->name),
            'position'            => $this->whenLoaded('position',   fn () => $this->position->title),
            'stage'               => $this->stage,
            'start_date'          => $this->start_date?->toDateString(),
            'agreed_start_date'   => $this->whenLoaded('applicant', fn () => $this->applicant?->offer_start_date?->toDateString()),
            'offer_salary'        => $this->offer_salary !== null ? (float) $this->offer_salary : null,
            'evaluation_requested_at' => $this->evaluation_requested_at?->toISOString(),
            'completed_at'        => $this->completed_at?->toISOString(),
            'completion_percent'  => $this->whenLoaded('onboardingItems', fn () => $this->visibleCompletionPercentage()),
            'onboarding_items'    => $this->whenLoaded('onboardingItems', function () {
                return $this->visibleOnboardingItems();
            }),
            'created_at'          => $this->created_at?->toISOString(),
            'updated_at'          => $this->updated_at?->toISOString(),
        ];
    }
}
