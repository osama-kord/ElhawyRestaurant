<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Mirror of restaurant.serializers_manage.ManageProductSerializer.
 */
class ManageProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'category' => $this->category_id,
            'category_name' => $this->category?->name,
            'name' => $this->name,
            'slug' => $this->slug,
            'description' => $this->description,
            'price' => $this->price,
            'old_price' => $this->old_price,
            'is_active' => $this->is_active,
            'is_available' => $this->is_available,
            'is_featured' => $this->is_featured,
            'is_popular' => $this->is_popular,
            'order' => $this->order,
        ];
    }
}
