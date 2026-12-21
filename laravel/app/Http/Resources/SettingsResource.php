<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Mirror of restaurant.serializers.RestaurantSettingsSerializer.
 */
class SettingsResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'tagline' => $this->tagline,
            'phone' => $this->phone,
            'whatsapp' => $this->whatsapp,
            'address' => $this->address,
            'opening_hours' => $this->opening_hours,
            'delivery_fee' => $this->delivery_fee,
            'minimum_order' => $this->minimum_order,
            'currency' => $this->currency,
        ];
    }
}
