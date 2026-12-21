<?php

namespace App\Services;

use App\Models\Order;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class OrderStatusService
{
    public const ALLOWED_TRANSITIONS = [
        'pending' => ['confirmed', 'completed', 'cancelled'],
        'confirmed' => ['preparing', 'completed', 'cancelled'],
        'preparing' => ['on_the_way', 'completed', 'cancelled'],
        'on_the_way' => ['completed', 'cancelled'],
        'completed' => [],
        'cancelled' => [],
    ];

    /**
     * Mirror of services.orders.transition_order_status.
     *
     * @throws InvalidArgumentException
     */
    public function transition(Order $order, string $newStatus): bool
    {
        return DB::transaction(function () use ($order, $newStatus) {
            $locked = Order::query()->whereKey($order->getKey())->lockForUpdate()->firstOrFail();

            if (! array_key_exists($newStatus, Order::STATUS_CHOICES)) {
                throw new InvalidArgumentException('Invalid order status.');
            }
            if ($locked->status === $newStatus) {
                return false;
            }
            if (! in_array($newStatus, self::ALLOWED_TRANSITIONS[$locked->status] ?? [], true)) {
                throw new InvalidArgumentException('This order status transition is not allowed.');
            }
            if ($locked->payment_method === 'paymob'
                && $locked->payment_status !== 'paid'
                && $newStatus !== 'cancelled') {
                throw new InvalidArgumentException('Online orders must be paid before preparation.');
            }

            $locked->status = $newStatus;
            $locked->save();

            app(WhatsAppService::class)->enqueueOrderNotifications(
                $locked,
                "status_{$newStatus}",
                $locked->statusDisplay(),
            );

            return true;
        });
    }
}
