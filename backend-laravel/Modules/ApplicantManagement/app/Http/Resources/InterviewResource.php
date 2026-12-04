<?php

namespace Modules\ApplicantManagement\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Http\Resources\MissingValue;

class InterviewResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $applicant = $this->whenLoaded('applicant');
        $applicantData = $applicant instanceof MissingValue || ! $applicant ? null : [
            'applicant_id'   => $applicant->applicant_id,
            'applicant_code' => $applicant->applicant_code,
            'name'           => $applicant->name,
            'email'          => $applicant->email,
            'phone'          => $applicant->phone,
            'position'       => $applicant->jobPost?->title,
            'department'     => $applicant->jobPost?->department?->name,
            'stage'          => $applicant->stage,
            'fit_score'      => $applicant->fit_score !== null ? (float) $applicant->fit_score : null,
        ];

        // Facility comes from the interview.facilities setting via the
        // Interview::facility accessor (the facilities table is gone).
        $facility = $this->facility;

        return [
            'interview_id'            => $this->interview_id,
            'interview_code'          => $this->interview_code,
            'applicant_id'            => $this->applicant_id,
            'scheduled_date'          => $this->scheduled_date?->toDateString(),
            'scheduled_time'          => $this->scheduled_time,
            'scheduled_end_time'      => $this->scheduled_end_time,
            'mode'                    => $this->mode,
            'facility_id'             => $this->facility_id,
            'facility_status'         => $this->facility_status,
            'facility'                => $facility ? [
                'facility_id' => $facility->facility_id,
                'name'        => $facility->name,
                'type'        => $facility->type,
                'location'    => $facility->location,
                'capacity'    => $facility->capacity,
                'icon'        => $facility->icon,
            ] : null,
            'interviewer_employee_id' => $this->interviewer_employee_id,
            'interviewer_name'        => $this->interviewer_name,
            'zoom_meeting_id'         => $this->zoom_meeting_id,
            'zoom_join_url'           => $this->zoom_join_url,
            'zoom_continue_url'       => $this->zoom_continue_url,
            'zoom_password'           => $this->zoom_password,
            'status'                  => $this->status,
            'round'                   => $this->round ?? 'Initial',
            'interview_notes'         => $this->interview_notes,
            'created_at'              => $this->created_at?->toISOString(),
            'updated_at'              => $this->updated_at?->toISOString(),
            'applicant'               => $applicantData,
        ];
    }
}
