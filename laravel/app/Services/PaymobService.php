<?php

namespace App\Services;

use App\Models\Order;
use App\Models\PaymentAttempt;
use App\Models\PaymentEvent;
use App\Models\RestaurantSettings;
use App\Support\Money;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class PaymobService
{
    public const HMAC_FIELDS = [
        'amount_cents',
        'created_at',
        'currency',
        'error_occured',
        'has_parent_transaction',
        'id',
        'integration_id',
        'is_3d_secure',
        'is_auth',
        'is_capture',
        'is_refunded',
        'is_standalone_payment',
        'is_voided',
        'order.id',
        'owner',
        'pending',
        'source_data.pan',
        'source_data.sub_type',
        'source_data.type',
        'success',
    ];

    protected function config(): array
    {
        return config('elhawy.paymob');
    }

    public function enabled(): bool
    {
        $config = $this->config();

        return (bool) ($config['api_key']
            && $config['secret_key']
            && $config['hmac_secret']
            && $config['public_key']
            && $config['card_integration_id']);
    }

    protected function cents(mixed $amount): int
    {
        return Money::cents($amount);
    }

    protected function nested(array $data, string $path): mixed
    {
        $current = $data;
        foreach (explode('.', $path) as $key) {
            if (! is_array($current)) {
                return null;
            }
            $current = $current[$key] ?? null;
        }

        return $current;
    }

    protected function hmacValue(mixed $value): string
    {
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }

        return $value === null ? '' : (string) $value;
    }

    public function calculateHmac(array $obj): string
    {
        $concatenated = '';
        foreach (self::HMAC_FIELDS as $field) {
            $concatenated .= $this->hmacValue($this->nested($obj, $field));
        }

        return hash_hmac('sha512', $concatenated, (string) $this->config()['hmac_secret']);
    }

    public function verifyHmac(array $obj, string $provided): bool
    {
        if ($provided === '' || ! $this->config()['hmac_secret']) {
            return false;
        }

        return hash_equals($this->calculateHmac($obj), strtolower(trim($provided)));
    }

    /**
     * @throws PaymobError
     */
    protected function requestJson(string $method, string $url, ?array $payload = null, array $headers = []): array
    {
        $config = $this->config();

        try {
            $request = Http::withHeaders($headers)->timeout($config['timeout_seconds']);
            $response = strtoupper($method) === 'POST'
                ? $request->post($url, $payload ?? [])
                : $request->get($url);
        } catch (ConnectionException $exception) {
            throw new PaymobError('بوابة الدفع غير متاحة مؤقتًا.', 503);
        }

        if ($response->failed()) {
            Log::warning('Paymob HTTP '.$response->status().' for '.strtok($url, '?'));
            throw new PaymobError('بوابة الدفع رفضت الطلب مؤقتًا.', 502);
        }

        $parsed = $response->json();
        if (! is_array($parsed)) {
            throw new PaymobError('استجابة بوابة الدفع غير صالحة.', 502);
        }

        return $parsed;
    }

    /**
     * @return list<int>
     */
    protected function integrationIds(): array
    {
        $config = $this->config();
        $raw = [$config['card_integration_id']];
        if ($config['wallet_integration_id']) {
            $raw[] = $config['wallet_integration_id'];
        }

        $ids = [];
        foreach (array_filter($raw) as $value) {
            if (! is_numeric($value)) {
                throw new PaymobError('إعدادات وسائل الدفع في Paymob غير صالحة.', 503);
            }
            $ids[] = (int) $value;
        }

        return $ids;
    }

    /**
     * @throws PaymobError
     */
    protected function authToken(): string
    {
        $data = $this->requestJson(
            'POST',
            $this->config()['base_url'].'/api/auth/tokens',
            ['api_key' => $this->config()['api_key']],
            ['Content-Type' => 'application/json'],
        );

        $token = (string) ($data['token'] ?? '');
        if ($token === '') {
            throw new PaymobError('تعذر الحصول على رمز التحقق من Paymob.', 502);
        }

        return $token;
    }

    public function inquireTransaction(string $transactionId): array
    {
        $token = $this->authToken();
        $url = $this->config()['base_url'].'/api/acceptance/transactions/'.rawurlencode($transactionId)
            .'?'.http_build_query(['token' => $token]);

        return $this->requestJson('GET', $url);
    }

    /**
     * @return array{0: PaymentAttempt, 1: string}
     *
     * @throws PaymobError
     */
    public function createCheckout(Order $order): array
    {
        if (! $this->enabled()) {
            throw new PaymobError('الدفع أونلاين غير مفعّل حاليًا.', 503);
        }
        if ($order->payment_method !== 'paymob') {
            throw new PaymobError('هذا الطلب لا يستخدم الدفع أونلاين.', 400);
        }
        if ($order->status === 'cancelled') {
            throw new PaymobError('لا يمكن الدفع لطلب ملغي.', 400);
        }
        if (in_array($order->payment_status, ['paid', 'refunded'], true)) {
            throw new PaymobError('تمت تسوية الدفع لهذا الطلب بالفعل.', 400);
        }

        $amount = Money::quantize($order->total);
        $currency = RestaurantSettings::getSolo()->currency;

        $items = [];
        foreach ($order->items as $item) {
            $items[] = [
                'name' => mb_substr((string) $item->product_name, 0, 120),
                'amount' => $this->cents($item->line_total),
                'quantity' => (int) $item->quantity,
            ];
        }
        if ($items === []) {
            throw new PaymobError('لا توجد أصناف في هذا الطلب.', 400);
        }

        $nameParts = preg_split('/\s+/', trim((string) $order->customer_name), 2) ?: [];
        $firstName = $nameParts[0] ?? 'NA';
        $lastName = $nameParts[1] ?? 'NA';
        $address = trim((string) $order->address) !== '' ? trim((string) $order->address) : 'NA';
        $area = trim((string) $order->area) !== '' ? trim((string) $order->area) : 'Cairo';

        $payload = [
            'amount' => $this->cents($amount),
            'currency' => $currency,
            'payment_methods' => $this->integrationIds(),
            'items' => $items,
            'billing_data' => [
                'first_name' => $firstName,
                'last_name' => $lastName,
                'phone_number' => $order->phone,
                'email' => $order->email ?: 'NA',
                'apartment' => 'NA',
                'floor' => 'NA',
                'street' => $address,
                'building' => 'NA',
                'shipping_method' => 'NA',
                'postal_code' => 'NA',
                'city' => $area,
                'country' => 'EG',
                'state' => $area,
            ],
            'special_reference' => (string) $order->order_number,
            'extras' => ['order_number' => (string) $order->order_number],
            'notification_url' => config('elhawy.backend_base_url').'/api/payments/paymob/webhook/',
            'redirection_url' => config('elhawy.frontend_base_url').'/order-success/'.rawurlencode((string) $order->order_number),
        ];

        $data = $this->requestJson(
            'POST',
            $this->config()['base_url'].'/v1/intention/',
            $payload,
            [
                'Authorization' => 'Token '.$this->config()['secret_key'],
                'Content-Type' => 'application/json',
            ],
        );

        $intentionId = (string) ($data['id'] ?? '');
        $clientSecret = (string) ($data['client_secret'] ?? '');
        if ($intentionId === '' || $clientSecret === '') {
            throw new PaymobError('استجابة بوابة الدفع غير مكتملة.', 502);
        }

        $attempt = PaymentAttempt::query()->create([
            'order_id' => $order->getKey(),
            'intention_id' => $intentionId,
            'amount' => $amount,
            'currency' => $currency,
        ]);

        $checkoutUrl = $this->config()['checkout_base_url'].'?'.http_build_query([
            'publicKey' => $this->config()['public_key'],
            'clientSecret' => $clientSecret,
        ]);

        return [$attempt, $checkoutUrl];
    }

    public function eventType(array $obj): string
    {
        if (($obj['is_refunded'] ?? null) === true) {
            return 'refunded';
        }
        if (($obj['is_voided'] ?? null) === true) {
            return 'voided';
        }
        if (($obj['success'] ?? null) === true && ($obj['pending'] ?? null) !== true) {
            return 'paid';
        }
        if (($obj['pending'] ?? null) === true) {
            return 'pending';
        }

        return 'failed';
    }

    /**
     * @return array{duplicate: bool}
     *
     * @throws PaymobError
     */
    public function processWebhook(array $payload, string $providedHmac): array
    {
        if (! $this->enabled()) {
            throw new PaymobError('الدفع أونلاين غير مفعّل حاليًا.', 503);
        }
        if (($payload['type'] ?? null) !== 'TRANSACTION') {
            throw new PaymobError('نوع حدث الدفع غير مدعوم.', 400);
        }
        $obj = $payload['obj'] ?? null;
        if (! is_array($obj)) {
            throw new PaymobError('بيانات حدث الدفع غير صالحة.', 400);
        }
        if (! $this->verifyHmac($obj, $providedHmac)) {
            throw new PaymobError('توقيع حدث الدفع غير صحيح.', 401);
        }

        $transactionId = (string) ($obj['id'] ?? '');
        if ($transactionId === '') {
            throw new PaymobError('معرّف عملية الدفع مطلوب.', 400);
        }

        $rawAmount = $obj['amount_cents'] ?? null;
        if (! is_numeric($rawAmount)) {
            throw new PaymobError('مبلغ عملية الدفع غير صالح.', 400);
        }
        $amountCents = (int) $rawAmount;
        $currency = (string) ($obj['currency'] ?? '');
        $eventType = $this->eventType($obj);
        $intentionId = (string) ($this->nested($obj, 'payment_key_claims.next_payment_intention') ?? '');
        $merchantOrderId = (string) ($this->nested($obj, 'order.merchant_order_id') ?? '');

        $integrationId = (string) ($obj['integration_id'] ?? '');
        $allowedIntegrations = array_map('strval', $this->integrationIds());
        if ($integrationId !== '' && ! in_array($integrationId, $allowedIntegrations, true)) {
            throw new PaymobError('وسيلة الدفع لا تخص هذا المتجر.', 400);
        }

        if ($eventType === 'paid') {
            $verified = $this->inquireTransaction($transactionId);
            if (($verified['success'] ?? null) !== true || ($verified['pending'] ?? null) === true) {
                throw new PaymobError('تعذر التحقق من نجاح الدفع.', 502);
            }
            if ((int) ($verified['amount_cents'] ?? -1) !== $amountCents
                || (string) ($verified['currency'] ?? '') !== $currency) {
                throw new PaymobError('بيانات عملية الدفع لا تطابق الطلب.', 400);
            }
        }

        $dedupeKey = hash('sha256', "paymob:{$transactionId}:{$eventType}");

        $whatsApp = app(WhatsAppService::class);

        return DB::transaction(function () use (
            $intentionId,
            $merchantOrderId,
            $dedupeKey,
            $transactionId,
            $eventType,
            $amountCents,
            $currency,
            $obj,
            $whatsApp
        ) {
            $attempt = null;
            if ($intentionId !== '') {
                $attempt = PaymentAttempt::query()
                    ->where('intention_id', $intentionId)
                    ->lockForUpdate()
                    ->first();
            }

            if ($attempt === null && $merchantOrderId !== '') {
                if (! preg_match('/^[0-9a-fA-F-]{36}$/', $merchantOrderId)) {
                    throw new PaymobError('مرجع الطلب غير صالح.', 400);
                }
                $attempt = PaymentAttempt::query()
                    ->whereHas('order', fn ($query) => $query->where('order_number', $merchantOrderId))
                    ->orderByDesc('created_at')
                    ->lockForUpdate()
                    ->first();
            }

            if ($attempt === null) {
                throw new PaymobError('محاولة الدفع غير موجودة.', 404);
            }

            $order = Order::query()->whereKey($attempt->order_id)->lockForUpdate()->first();
            if ($order === null) {
                throw new PaymobError('محاولة الدفع غير موجودة.', 404);
            }

            if ($merchantOrderId !== '' && $merchantOrderId !== (string) $order->order_number) {
                throw new PaymobError('مرجع الطلب لا يطابق محاولة الدفع.', 400);
            }
            if ($amountCents !== $this->cents($attempt->amount) || $currency !== $attempt->currency) {
                throw new PaymobError('مبلغ عملية الدفع لا يطابق الطلب.', 400);
            }

            $event = PaymentEvent::query()->firstOrCreate(
                ['dedupe_key' => $dedupeKey],
                [
                    'attempt_id' => $attempt->getKey(),
                    'transaction_id' => $transactionId,
                    'event_type' => $eventType,
                    'amount' => $attempt->amount,
                    'currency' => $currency,
                    'success' => $eventType === 'paid',
                    'details' => $obj,
                ],
            );

            if (! $event->wasRecentlyCreated) {
                return ['duplicate' => true];
            }

            if ($eventType === 'paid') {
                $attempt->status = 'paid';
                $attempt->transaction_id = $transactionId;
                $attempt->error_code = '';
                $attempt->save();

                if ($order->payment_status !== 'refunded') {
                    $order->payment_status = 'paid';
                }
                if ($order->status === 'pending') {
                    $order->status = 'confirmed';
                }
                $order->save();

                $whatsApp->enqueueOrderNotifications($order, 'payment_paid', $order->statusDisplay());
            } elseif ($eventType === 'refunded') {
                $attempt->status = 'refunded';
                $attempt->transaction_id = $transactionId;
                $attempt->save();

                if ($order->payment_status === 'paid') {
                    $order->payment_status = 'refunded';
                    $order->save();
                }

                $whatsApp->enqueueOrderNotifications($order, 'payment_refunded', $order->paymentStatusDisplay());
            } elseif (in_array($eventType, ['failed', 'voided'], true)) {
                if (! in_array($attempt->status, ['paid', 'refunded'], true)
                    && ! in_array($order->payment_status, ['paid', 'refunded'], true)) {
                    $attempt->status = 'failed';
                    $attempt->transaction_id = $transactionId;
                    $attempt->error_code = mb_substr((string) ($this->nested($obj, 'data.txn_response_code') ?? ''), 0, 40);
                    $attempt->save();

                    $order->payment_status = 'failed';
                    $order->save();

                    $whatsApp->enqueueOrderNotifications($order, 'payment_failed', $order->paymentStatusDisplay());
                }
            } elseif (! $attempt->transaction_id) {
                $attempt->transaction_id = $transactionId;
                $attempt->save();
            }

            return ['duplicate' => false];
        });
    }
}
