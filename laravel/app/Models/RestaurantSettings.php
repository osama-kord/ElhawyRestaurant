<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use RuntimeException;

class RestaurantSettings extends Model
{
    protected $table = 'restaurant_settings';

    protected $primaryKey = 'id';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = [
        'name',
        'tagline',
        'phone',
        'whatsapp',
        'address',
        'opening_hours',
        'delivery_fee',
        'minimum_order',
        'currency',
    ];

    protected function casts(): array
    {
        return [
            'opening_hours' => 'array',
            'delivery_fee' => 'decimal:2',
            'minimum_order' => 'decimal:2',
        ];
    }

    /**
     * Fetch (or create) the single settings row, always keyed by primary key 1.
     */
    public static function getSolo(): self
    {
        return static::query()->firstOrCreate(['id' => 1]);
    }

    public function save(array $options = []): bool
    {
        $this->id = 1;

        return parent::save($options);
    }

    public function delete(): ?bool
    {
        throw new RuntimeException('لا يمكن حذف إعدادات المطعم؛ يمكن تعديلها فقط.');
    }
}
