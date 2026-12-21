<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Branch extends Model
{
    protected $table = 'branches';

    public $timestamps = false;

    protected $fillable = [
        'name',
        'slug',
        'order',
        'is_active',
        'address',
        'phone',
        'map_url',
        'latitude',
        'longitude',
        'opening_hours',
        'image',
    ];

    protected function casts(): array
    {
        return [
            'order' => 'integer',
            'is_active' => 'boolean',
            'latitude' => 'decimal:6',
            'longitude' => 'decimal:6',
            'opening_hours' => 'array',
        ];
    }
}
