<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PaymentAttempt extends Model
{
    public const PROVIDER_CHOICES = [
        'paymob' => 'Paymob',
    ];

    public const STATUS_CHOICES = [
        'pending' => 'بانتظار الدفع',
        'paid' => 'مدفوع',
        'failed' => 'فشل الدفع',
        'expired' => 'منتهي',
        'refunded' => 'مسترد',
    ];

    protected $table = 'payment_attempts';

    protected $fillable = [
        'order_id',
        'provider',
        'intention_id',
        'status',
        'amount',
        'currency',
        'transaction_id',
        'error_code',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'order_id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(PaymentEvent::class, 'attempt_id');
    }
}
