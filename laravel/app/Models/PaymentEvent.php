<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PaymentEvent extends Model
{
    protected $table = 'payment_events';

    const CREATED_AT = 'received_at';

    const UPDATED_AT = null;

    protected $fillable = [
        'attempt_id',
        'dedupe_key',
        'transaction_id',
        'event_type',
        'amount',
        'currency',
        'success',
        'details',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'success' => 'boolean',
            'details' => 'array',
            'received_at' => 'datetime',
        ];
    }

    public function attempt(): BelongsTo
    {
        return $this->belongsTo(PaymentAttempt::class, 'attempt_id');
    }
}
