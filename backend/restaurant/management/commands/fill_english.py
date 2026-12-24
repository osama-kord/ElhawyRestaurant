from django.core.management.base import BaseCommand

from restaurant.demo_english import fill_english


class Command(BaseCommand):
    help = "املا الترجمة الإنجليزي للمنيو والفروع التجريبية (الخانات الفاضية بس)."

    def handle(self, *args, **options):
        changed = fill_english()
        self.stdout.write(self.style.SUCCESS(f"اتملت الترجمة الإنجليزي في {changed} سجل."))
