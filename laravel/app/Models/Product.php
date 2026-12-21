<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Product extends Model
{
    protected $table = 'products';

    public $timestamps = false;

    protected $fillable = [
        'name',
        'slug',
        'order',
        'is_active',
        'category_id',
        'description',
        'long_description',
        'price',
        'old_price',
        'image',
        'is_featured',
        'is_popular',
        'is_available',
        'preparation_minutes',
        'calories',
        'tags',
    ];

    protected function casts(): array
    {
        return [
            'order' => 'integer',
            'is_active' => 'boolean',
            'price' => 'decimal:2',
            'old_price' => 'decimal:2',
            'is_featured' => 'boolean',
            'is_popular' => 'boolean',
            'is_available' => 'boolean',
            'preparation_minutes' => 'integer',
            'calories' => 'integer',
            'tags' => 'array',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'category_id');
    }
}
