<?php

namespace App\Http\Resources;

use App\Models\RestaurantSettings;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Mirror of restaurant.serializers.OrderDetailSerializer.
 */
class OrderDetailResource extends JsonResource
{
    protected static ?string $resolvedCurrency = null;

    public function toArray(Request $request): array
    {
        return [
            'order_number' => (string) $this->order_number,
            'customer_name' => $this->customer_name,
            'phone' => $this->phone,
            'email' => $this->email,
            'address' => $this->address,
            'area' => $this->area,
            'notes' => $this->notes,
            'branch' => $this->branch_id,
            'branch_name' => $this->branch?->name,
            'fulfillment_type' => $this->fulfillment_type,
            'fulfillment_display' => $this->fulfillmentDisplay(),
            'payment_method' => $this->payment_method,
            'payment_display' => $this->paymentDisplay(),
            'payment_status' => $this->payment_status,
            'subtotal' => $this->subtotal,
            'delivery_fee' => $this->delivery_fee,
            'total' => $this->total,
            'currency' => self::$resolvedCurrency ??= (string) RestaurantSettings::getSolo()->currency,
            'status' => $this->status,
            'status_display' => $this->statusDisplay(),
            'created_at' => $this->created_at?->toIso8601String(),
            'items' => OrderItemResource::collection($this->whenLoaded('items')),
        ];
    }
}
