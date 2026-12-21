<?php

namespace App\Http\Resources;

use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Mirror of restaurant.serializers.ProductSerializer.
 */
class ProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category' => $this->category_id,
            'category_name' => $this->category?->name,
            'category_slug' => $this->category?->slug,
            'name' => $this->name,
            'slug' => $this->slug,
            'description' => $this->description,
            'long_description' => $this->long_description,
            'price' => $this->price,
            'old_price' => $this->old_price,
            'image' => Media::url($this->image),
            'is_featured' => $this->is_featured,
            'is_popular' => $this->is_popular,
            'is_available' => $this->is_available,
            'preparation_minutes' => $this->preparation_minutes,
            'calories' => $this->calories,
            'tags' => $this->tags ?? [],
            'order' => $this->order,
        ];
    }
}
