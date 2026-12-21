<?php

namespace App\Console\Commands;

use App\Services\WhatsAppService;
use Illuminate\Console\Command;

/**
 * Port of restaurant.management.commands.send_whatsapp_notifications.
 *
 * Sends the WhatsApp notifications that are due right now and then exits,
 * so it can be scheduled (cron / scheduler) instead of running forever.
 */
class SendWhatsAppNotifications extends Command
{
    protected $signature = 'send_whatsapp_notifications {--limit=25 : أقصى عدد إشعارات في التشغيل الواحد}';

    protected $description = 'إرسال إشعارات واتساب المستحقة من قائمة الانتظار ثم الخروج.';

    public function handle(WhatsAppService $whatsapp): int
    {
        $result = $whatsapp->sendPendingNotifications(max(1, (int) $this->option('limit')));

        $this->info(
            "WhatsApp: {$result['sent']} sent, {$result['failed']} failed, "
            ."{$result['pending']} retry scheduled."
        );

        return self::SUCCESS;
    }
}
