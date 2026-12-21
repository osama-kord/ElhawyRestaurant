"""Create the key pair for Web Push notifications.

    python manage.py generate_vapid_keys            # print the lines to add to .env
    python manage.py generate_vapid_keys --env .env # append them (only if missing)
"""
from pathlib import Path

from django.core.management.base import BaseCommand

from restaurant.services.push import generate_vapid_keys


class Command(BaseCommand):
    help = "توليد مفاتيح إشعارات المتصفح (VAPID)."

    def add_arguments(self, parser):
        parser.add_argument("--env", default="", help="ملف .env يتضاف له المفاتيح لو مش موجودة.")

    def handle(self, *args, env, **options):
        if env:
            path = Path(env)
            current = path.read_text(encoding="utf-8") if path.exists() else ""
            if "VAPID_PRIVATE_KEY=" in current:
                self.stdout.write("مفاتيح الإشعارات موجودة بالفعل؛ متغيرش حاجة.")
                return
        public, private = generate_vapid_keys()
        lines = f"VAPID_PUBLIC_KEY={public}\nVAPID_PRIVATE_KEY={private}\n"
        if env:
            with path.open("a", encoding="utf-8") as handle:
                handle.write(("" if not current or current.endswith("\n") else "\n") + lines)
            self.stdout.write(self.style.SUCCESS(f"اتضافت مفاتيح الإشعارات لـ {path}."))
        else:
            self.stdout.write(lines)
