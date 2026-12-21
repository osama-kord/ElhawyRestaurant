"""Push yesterday's numbers to the managers' phones.

    python manage.py send_daily_summary               # the last restaurant day that closed
    python manage.py send_daily_summary --date 2026-12-20
    python manage.py send_daily_summary --dry-run     # print it, send nothing
"""
from datetime import date

from django.core.management.base import BaseCommand, CommandError

from restaurant.services import push, reports


class Command(BaseCommand):
    help = "Send the end-of-day summary to managers as a phone notification."

    def add_arguments(self, parser):
        parser.add_argument("--date", help="YYYY-MM-DD (restaurant day; default: the last one that closed)")
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **options):
        try:
            day = date.fromisoformat(options["date"]) if options["date"] else reports.last_finished_day()
        except ValueError as error:
            raise CommandError("Use --date YYYY-MM-DD") from error
        summary = reports.summarize(day)
        message = reports.push_message(summary)
        self.stdout.write(f"{message['title']}\n{message['body']}")
        if options["dry_run"]:
            return
        if not push.is_configured():
            self.stdout.write(self.style.WARNING("Push is not configured (VAPID keys missing): nothing sent."))
            return
        devices = push.staff_subscriptions(managers_only=True)
        sent = reports.send_summary(summary, devices)
        self.stdout.write(self.style.SUCCESS(f"Sent to {sent} of {len(devices)} manager device(s)."))
