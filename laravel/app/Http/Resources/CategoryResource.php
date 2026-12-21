<?php

namespace App\Http\Resources;

use App\Support\Media;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Mirror of restaurant.serializers.CategorySerializer.
 */
class CategoryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'description' => $this->description,
            'image' => Media::url($this->image),
            'icon' => $this->icon,
            'order' => $this->order,
            'product_count' => $this->resolveProductCount(),
        ];
    }

    private function resolveProductCount(): int
    {
        if (isset($this->resource->product_count)) {
            return (int) $this->resource->product_count;
        }

        return (int) $this->products()->where('is_available', true)->count();
    }
}
