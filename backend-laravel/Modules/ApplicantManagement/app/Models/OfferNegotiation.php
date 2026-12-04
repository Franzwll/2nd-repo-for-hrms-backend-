<?php

namespace Modules\ApplicantManagement\Models;

use App\Models\SystemUser;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OfferNegotiation extends Model
{
    protected $table = 'offer_negotiations';
    protected $primaryKey = 'offer_negotiation_id';

    protected $fillable = [
        'applicant_id',
        'round',
        'amount',
        'note',
        'status',
        'decided_at',
        'decided_by_user_id',
        'decision_note',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'decided_at' => 'datetime',
    ];

    public function applicant(): BelongsTo
    {
        return $this->belongsTo(Applicant::class, 'applicant_id', 'applicant_id');
    }

    public function decidedBy(): BelongsTo
    {
        return $this->belongsTo(SystemUser::class, 'decided_by_user_id', 'system_user_id');
    }
}
