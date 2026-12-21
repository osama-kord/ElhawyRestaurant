<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Order extends Model
{
    public const FULFILLMENT_CHOICES = [
        'delivery' => 'توصيل',
        'pickup' => 'استلام من الفرع',
    ];

    public const PAYMENT_CHOICES = [
        'cash' => 'نقدًا',
        'card_on_delivery' => 'بطاقة عند الاستلام',
        'paymob' => 'دفع أونلاين عبر Paymob',
    ];

    public const PAYMENT_STATUS_CHOICES = [
        'not_required' => 'غير مطلوب',
        'pending' => 'بانتظار الدفع',
        'paid' => 'مدفوع',
        'failed' => 'فشل الدفع',
        'refunded' => 'مسترد',
    ];

    public const STATUS_CHOICES = [
        'pending' => 'قيد الانتظار',
        'confirmed' => 'تم التأكيد',
        'preparing' => 'جارٍ التحضير',
        'on_the_way' => 'في الطريق',
        'completed' => 'مكتمل',
        'cancelled' => 'ملغي',
    ];

    protected $table = 'orders';

    const CREATED_AT = 'created_at';

    const UPDATED_AT = null;

    protected $fillable = [
        'order_number',
        'customer_name',
        'phone',
        'email',
        'address',
        'area',
        'notes',
        'branch_id',
        'fulfillment_type',
        'payment_method',
        'payment_status',
        'subtotal',
        'delivery_fee',
        'total',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'subtotal' => 'decimal:2',
            'delivery_fee' => 'decimal:2',
            'total' => 'decimal:2',
            'created_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Order $order): void {
            if (empty($order->order_number)) {
                $order->order_number = (string) Str::uuid();
            }
            if (empty($order->status)) {
                $order->status = 'pending';
            }
            if (empty($order->payment_status)) {
                $order->payment_status = 'not_required';
            }
        });
    }

    public function statusDisplay(): string
    {
        return self::STATUS_CHOICES[$this->status] ?? (string) $this->status;
    }

    public function fulfillmentDisplay(): string
    {
        return self::FULFILLMENT_CHOICES[$this->fulfillment_type] ?? (string) $this->fulfillment_type;
    }

    public function paymentDisplay(): string
    {
        return self::PAYMENT_CHOICES[$this->payment_method] ?? (string) $this->payment_method;
    }

    public function paymentStatusDisplay(): string
    {
        return self::PAYMENT_STATUS_CHOICES[$this->payment_status] ?? (string) $this->payment_status;
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'branch_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class, 'order_id')->orderBy('id');
    }

    public function paymentAttempts(): HasMany
    {
        return $this->hasMany(PaymentAttempt::class, 'order_id');
    }

    public function whatsappNotifications(): HasMany
    {
        return $this->hasMany(WhatsAppNotification::class, 'order_id');
    }
}
