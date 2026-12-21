<?php

namespace App\Console\Commands;

use App\Services\WhatsAppService;
use Illuminate\Console\Command;

/**
 * Port of restaurant.management.commands.whatsapp_worker.
 *
 * Runs the WhatsApp notification outbox in a loop until the process is
 * interrupted (Ctrl+C), mirroring the Django management command.
 */
class WhatsAppWorker extends Command
{
    protected $signature = 'whatsapp_worker {--interval=15 : عدد الثواني بين كل دورة}';

    protected $description = 'تشغيل عامل إشعارات واتساب (outbox) بشكل مستمر حتى الإيقاف.';

    public function handle(WhatsAppService $whatsapp): int
    {
        if (! $whatsapp->isConfigured()) {
            $this->error('WhatsApp Cloud API is not configured.');

            return self::SUCCESS;
        }

        $interval = max(2, (int) $this->option('interval'));
        $this->info("WhatsApp worker started with a {$interval}s interval.");

        while (true) {
            $result = $whatsapp->sendPendingNotifications();

            if ($result['sent'] || $result['failed']) {
                $this->line("WhatsApp: {$result['sent']} sent, {$result['failed']} failed.");
            }

            sleep($interval);
        }
    }
}
