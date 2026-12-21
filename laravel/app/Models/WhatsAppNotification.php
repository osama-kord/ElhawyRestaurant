<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WhatsAppNotification extends Model
{
    public const AUDIENCE_CHOICES = [
        'customer' => 'العميل',
        'admin' => 'الإدارة',
    ];

    public const STATUS_CHOICES = [
        'pending' => 'في الانتظار',
        'sending' => 'جارٍ الإرسال',
        'sent' => 'تم الإرسال',
        'failed' => 'فشل الإرسال',
    ];

    protected $table = 'whatsapp_notifications';

    protected $fillable = [
        'order_id',
        'audience',
        'recipient',
        'template_name',
        'language_code',
        'parameters',
        'status',
        'dedupe_key',
        'attempts',
        'next_attempt_at',
        'provider_message_id',
        'last_error',
        'sent_at',
    ];

    protected function casts(): array
    {
        return [
            'parameters' => 'array',
            'attempts' => 'integer',
            'next_attempt_at' => 'datetime',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
            'sent_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class, 'order_id');
    }
}
