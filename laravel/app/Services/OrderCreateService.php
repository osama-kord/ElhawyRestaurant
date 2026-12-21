<?php

namespace App\Services;

use App\Models\Branch;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\RestaurantSettings;
use App\Support\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Mirror of restaurant.serializers.OrderCreateSerializer.create().
 */
class OrderCreateService
{
    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ValidationException
     */
    public function create(array $data): Order
    {
        $merged = [];
        foreach ($data['items'] as $item) {
            $productId = (int) $item['product_id'];
            $merged[$productId] = ($merged[$productId] ?? 0) + (int) $item['quantity'];
        }

        return DB::transaction(function () use ($data, $merged): Order {
            // Re-read and lock products so availability and prices are stable while ordering.
            $products = Product::query()
                ->with('category')
                ->whereIn('id', array_keys($merged))
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->filter(fn (Product $product) => $product->is_available
                    && $product->is_active
                    && $product->category !== null
                    && $product->category->is_active)
                ->keyBy('id');

            if ($products->count() !== count($merged)) {
                throw ValidationException::withMessages([
                    'items' => 'أحد الأصناف لم يعد متاحًا. يرجى تحديث الطلب والمحاولة مجددًا.',
                ]);
            }

            $settings = RestaurantSettings::query()->whereKey(1)->lockForUpdate()->first()
                ?? RestaurantSettings::getSolo();

            $subtotal = 0.0;
            foreach ($merged as $productId => $quantity) {
                $subtotal += (float) $products[$productId]->price * $quantity;
            }

            if ($subtotal < (float) $settings->minimum_order) {
                throw ValidationException::withMessages([
                    'items' => sprintf(
                        'الحد الأدنى للطلب %s.',
                        Money::format($settings->minimum_order, (string) $settings->currency),
                    ),
                ]);
            }

            $branch = null;
            if (! empty($data['branch'])) {
                $branch = Branch::query()->whereKey((int) $data['branch'])->lockForUpdate()->first();
                if ($branch !== null && ! $branch->is_active) {
                    throw ValidationException::withMessages([
                        'branch' => 'هذا الفرع غير متاح حاليًا.',
                    ]);
                }
            }

            $fulfillment = (string) ($data['fulfillment_type'] ?? 'delivery');
            $paymentMethod = (string) ($data['payment_method'] ?? 'cash');
            $deliveryFee = $fulfillment === 'delivery' ? (float) $settings->delivery_fee : 0.0;
            $total = Money::quantize($subtotal + $deliveryFee);

            $order = Order::query()->create([
                'customer_name' => $data['customer_name'],
                'phone' => $data['phone'],
                'email' => $data['email'] ?? '',
                'address' => $fulfillment === 'delivery' ? ($data['address'] ?? '') : '',
                'area' => $fulfillment === 'delivery' ? ($data['area'] ?? '') : '',
                'notes' => $data['notes'] ?? '',
                'branch_id' => $branch?->getKey(),
                'fulfillment_type' => $fulfillment,
                'payment_method' => $paymentMethod,
                'payment_status' => $paymentMethod === 'paymob' ? 'pending' : 'not_required',
                'subtotal' => Money::quantize($subtotal),
                'delivery_fee' => Money::quantize($deliveryFee),
                'total' => $total,
            ]);

            $rows = [];
            foreach ($merged as $productId => $quantity) {
                $product = $products[$productId];
                $rows[] = [
                    'order_id' => $order->getKey(),
                    'product_id' => $productId,
                    'product_name' => $product->name,
                    'unit_price' => Money::quantize($product->price),
                    'quantity' => $quantity,
                    'line_total' => Money::quantize((float) $product->price * $quantity),
                ];
            }
            OrderItem::query()->insert($rows);

            return $order;
        });
    }
}
