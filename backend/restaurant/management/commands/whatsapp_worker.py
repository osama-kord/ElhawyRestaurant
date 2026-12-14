import time

from django.core.management.base import BaseCommand

from restaurant.services.whatsapp import is_configured, send_pending_notifications


class Command(BaseCommand):
    help = "Run the WhatsApp notification outbox worker until interrupted."

    def add_arguments(self, parser):
        parser.add_argument("--interval", type=int, default=15)

    def handle(self, *args, **options):
        if not is_configured():
            self.stderr.write(self.style.ERROR("WhatsApp Cloud API is not configured."))
            return
        interval = max(2, options["interval"])
        self.stdout.write(f"WhatsApp worker started with a {interval}s interval.")
        try:
            while True:
                result = send_pending_notifications()
                if result["sent"] or result["failed"]:
                    self.stdout.write(
                        f"WhatsApp: {result['sent']} sent, {result['failed']} failed."
                    )
                time.sleep(interval)
        except KeyboardInterrupt:
            self.stdout.write(self.style.SUCCESS("WhatsApp worker stopped."))
