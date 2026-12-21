<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Services\PaymobError;
use App\Services\PaymobService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use stdClass;

/**
 * Mirror of restaurant.views PaymobCheckoutView / PaymobWebhookView.
 */
class PaymentController extends Controller
{
    public function checkout(string $orderNumber, PaymobService $paymob): JsonResponse
    {
        abort_unless(Str::isUuid($orderNumber), 404);

        $order = Order::query()->with('items')->where('order_number', $orderNumber)->firstOrFail();

        try {
            [, $checkoutUrl] = $paymob->createCheckout($order);
        } catch (PaymobError $exception) {
            return response()->json(['detail' => $exception->getMessage()], $exception->statusCode);
        }

        return response()->json([
            'order_number' => (string) $order->order_number,
            'payment_status' => $order->payment_status,
            'checkout_url' => $checkoutUrl,
        ]);
    }

    public function webhook(Request $request, PaymobService $paymob): JsonResponse
    {
        $decoded = json_decode((string) $request->getContent());

        if (! $decoded instanceof stdClass) {
            return response()->json(['detail' => 'بيانات حدث الدفع غير صالحة.'], 400);
        }

        /** @var array<string, mixed> $payload */
        $payload = json_decode((string) $request->getContent(), true);

        try {
            $paymob->processWebhook($payload, (string) $request->query('hmac', ''));
        } catch (PaymobError $exception) {
            return response()->json(['detail' => $exception->getMessage()], $exception->statusCode);
        }

        return response()->json(['received' => true]);
    }
}
