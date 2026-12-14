from django.core.management.base import BaseCommand

from restaurant.services.whatsapp import send_pending_notifications


class Command(BaseCommand):
    help = "Send due WhatsApp Cloud API notifications from the outbox."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=25)

    def handle(self, *args, **options):
        result = send_pending_notifications(limit=max(1, options["limit"]))
        self.stdout.write(
            self.style.SUCCESS(
                f"WhatsApp: {result['sent']} sent, {result['failed']} failed, "
                f"{result['pending']} retry scheduled."
            )
        )
