<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\OrderCreateRequest;
use App\Http\Resources\OrderDetailResource;
use App\Http\Resources\OrderTrackingResource;
use App\Models\Order;
use App\Services\OrderCreateService;
use App\Services\WhatsAppService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

/**
 * Mirror of restaurant.views OrderCreateView / OrderTrackingView.
 */
class OrderController extends Controller
{
    public function store(OrderCreateRequest $request, OrderCreateService $service): JsonResponse
    {
        $order = $service->create($request->validated());

        if ($order->payment_method !== 'paymob') {
            app(WhatsAppService::class)->enqueueOrderNotifications($order, 'created');
        }

        return response()->json(
            OrderDetailResource::make($order->load(['items', 'branch'])),
            201,
        );
    }

    public function track(string $orderNumber): JsonResponse
    {
        abort_unless(Str::isUuid($orderNumber), 404);

        $order = Order::query()
            ->with(['items', 'branch'])
            ->where('order_number', $orderNumber)
            ->firstOrFail();

        return response()->json(OrderTrackingResource::make($order));
    }
}
