<?php

namespace App\Services;

use App\Models\Order;
use App\Models\RestaurantSettings;
use App\Models\WhatsAppNotification;
use App\Support\Money;
use App\Support\Phone;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class WhatsAppService
{
    public const TERMINAL_ERROR_CODES = [131026, 131050, 132000, 132001, 132015];

    protected function config(): array
    {
        return config('elhawy.whatsapp');
    }

    public function isConfigured(): bool
    {
        $config = $this->config();

        return (bool) ($config['enabled']
            && $config['access_token']
            && $config['phone_number_id']
            && $config['customer_template']);
    }

    public function toE164(?string $value): string
    {
        return Phone::toE164($value);
    }

    protected function dedupeKey(int $orderId, string $event, string $audience, string $recipient = ''): string
    {
        return hash('sha256', "{$orderId}:{$event}:{$audience}:{$recipient}");
    }

    protected function queue(
        Order $order,
        string $event,
        string $audience,
        string $recipient,
        string $templateName,
        array $parameters,
    ): ?WhatsAppNotification {
        if ($recipient === '' || $templateName === '') {
            return null;
        }

        return WhatsAppNotification::query()->firstOrCreate(
            ['dedupe_key' => $this->dedupeKey($order->getKey(), $event, $audience, $recipient)],
            [
                'order_id' => $order->getKey(),
                'audience' => $audience,
                'recipient' => $recipient,
                'template_name' => $templateName,
                'language_code' => $this->config()['template_language'],
                'parameters' => $parameters,
                'next_attempt_at' => Carbon::now(),
            ],
        );
    }

    /**
     * @return list<WhatsAppNotification>
     */
    public function enqueueOrderNotifications(Order $order, string $event, ?string $statusLabel = null): array
    {
        if (! $this->isConfigured()) {
            return [];
        }

        $config = $this->config();
        $currency = RestaurantSettings::getSolo()->currency;
        $total = Money::format($order->total, $currency);
        $label = $statusLabel ?? $order->statusDisplay();

        $queued = [];

        $customer = $this->queue(
            $order,
            $event,
            'customer',
            $this->toE164($order->phone),
            $config['customer_template'],
            [(string) $order->order_number, $label, $total],
        );
        if ($customer) {
            $queued[] = $customer;
        }

        if ($event !== 'payment_failed' && $config['admin_recipients']) {
            foreach ($config['admin_recipients'] as $rawRecipient) {
                $admin = $this->queue(
                    $order,
                    $event,
                    'admin',
                    $this->toE164($rawRecipient),
                    $config['admin_template'],
                    [
                        (string) $order->order_number,
                        $order->customer_name,
                        $order->phone,
                        $total,
                        $order->fulfillmentDisplay(),
                    ],
                );
                if ($admin) {
                    $queued[] = $admin;
                }
            }
        }

        return $queued;
    }

    public function sendTemplate(WhatsAppNotification $notification): string
    {
        if (! $this->isConfigured()) {
            throw new WhatsAppError('WhatsApp Cloud API is not configured.');
        }

        $config = $this->config();
        $url = "{$config['base_url']}/{$config['api_version']}/{$config['phone_number_id']}/messages";

        $payload = [
            'messaging_product' => 'whatsapp',
            'recipient_type' => 'individual',
            'to' => $notification->recipient,
            'type' => 'template',
            'template' => [
                'name' => $notification->template_name,
                'language' => ['code' => $notification->language_code],
                'components' => [
                    [
                        'type' => 'body',
                        'parameters' => array_map(
                            fn ($value) => ['type' => 'text', 'text' => (string) $value],
                            $notification->parameters ?? [],
                        ),
                    ],
                ],
            ],
        ];

        try {
            $response = Http::withToken($config['access_token'])
                ->timeout($config['timeout_seconds'])
                ->post($url, $payload);
        } catch (Throwable $exception) {
            throw new WhatsAppError('WhatsApp API is temporarily unavailable.');
        }

        if ($response->failed()) {
            $message = 'WhatsApp API rejected the message.';
            $code = null;
            $details = $response->json('error');
            if (is_array($details)) {
                $message = (string) ($details['message'] ?? $message);
                $code = isset($details['code']) ? (int) $details['code'] : null;
            }

            throw new WhatsAppError(mb_substr($message, 0, 300), $code);
        }

        $messageId = (string) ($response->json('messages.0.id') ?? '');
        if ($messageId === '') {
            throw new WhatsAppError('WhatsApp API did not return a message ID.');
        }

        return $messageId;
    }

    /**
     * @return array{sent: int, failed: int, pending: int}
     */
    public function sendPendingNotifications(int $limit = 25): array
    {
        if (! $this->isConfigured()) {
            return ['sent' => 0, 'failed' => 0, 'pending' => 0];
        }

        $config = $this->config();

        WhatsAppNotification::query()
            ->where('status', 'sending')
            ->where('updated_at', '<', Carbon::now()->subSeconds($config['timeout_seconds'] * 3))
            ->update(['status' => 'pending', 'updated_at' => Carbon::now()]);

        $due = WhatsAppNotification::query()
            ->where('status', 'pending')
            ->where('next_attempt_at', '<=', Carbon::now())
            ->orderBy('next_attempt_at')
            ->limit($limit)
            ->get();

        $result = ['sent' => 0, 'failed' => 0, 'pending' => 0];

        foreach ($due as $notification) {
            $claimed = WhatsAppNotification::query()
                ->whereKey($notification->getKey())
                ->where('status', 'pending')
                ->update([
                    'status' => 'sending',
                    'attempts' => $notification->attempts + 1,
                    'updated_at' => Carbon::now(),
                ]);

            if (! $claimed) {
                continue;
            }

            $notification->refresh();

            try {
                $messageId = $this->sendTemplate($notification);
            } catch (WhatsAppError $exception) {
                Log::warning("WhatsApp notification {$notification->getKey()} failed: {$exception->getMessage()}");

                $isTerminal = in_array($exception->code, self::TERMINAL_ERROR_CODES, true)
                    || $notification->attempts >= $config['max_attempts'];

                if ($isTerminal) {
                    WhatsAppNotification::query()->whereKey($notification->getKey())->update([
                        'status' => 'failed',
                        'last_error' => mb_substr($exception->getMessage(), 0, 300),
                        'updated_at' => Carbon::now(),
                    ]);
                    $result['failed']++;
                } else {
                    $delay = min(30 * (2 ** ($notification->attempts - 1)), 3600);
                    WhatsAppNotification::query()->whereKey($notification->getKey())->update([
                        'status' => 'pending',
                        'last_error' => mb_substr($exception->getMessage(), 0, 300),
                        'next_attempt_at' => Carbon::now()->addSeconds($delay),
                        'updated_at' => Carbon::now(),
                    ]);
                    $result['pending']++;
                }

                continue;
            }

            WhatsAppNotification::query()->whereKey($notification->getKey())->update([
                'status' => 'sent',
                'provider_message_id' => mb_substr($messageId, 0, 120),
                'last_error' => '',
                'sent_at' => Carbon::now(),
                'updated_at' => Carbon::now(),
            ]);
            $result['sent']++;
        }

        return $result;
    }
}
