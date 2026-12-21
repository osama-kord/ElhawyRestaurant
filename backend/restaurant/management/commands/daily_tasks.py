"""Everything that should run once a day, in one command (PythonAnywhere's free plan has a
single scheduled task):

    python manage.py daily_tasks

1. database backup (backup_db, newest 14 kept)
2. copy of the uploaded dish photos (backups/media-latest.tar.gz)
3. end-of-day summary to the managers' phones
4. activity log older than 180 days removed

Each step runs even if an earlier one failed; the command fails at the end if any did.
"""
import tarfile
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError

from restaurant.services.activity import purge


def _skip_share_images(info):
    return None if info.name == "media/og" or info.name.startswith("media/og/") else info


class Command(BaseCommand):
    help = "Daily backup, photo backup, owner summary and log clean-up."

    def add_arguments(self, parser):
        parser.add_argument("--keep", type=int, default=14, help="Database backups to keep.")
        parser.add_argument("--log-days", type=int, default=180, help="Days of activity log to keep.")
        parser.add_argument("--skip-summary", action="store_true")

    def handle(self, *args, **options):
        failures = []
        steps = [
            ("backup", lambda: call_command("backup_db", keep=options["keep"], stdout=self.stdout)),
            ("photos", self._backup_media),
            ("activity", lambda: self.stdout.write(f"Removed {purge(options['log_days'])} old activity rows.")),
        ]
        if not options["skip_summary"]:
            steps.insert(2, ("summary", lambda: call_command("send_daily_summary", stdout=self.stdout)))
        for name, step in steps:
            try:
                step()
            except Exception as error:  # keep going: one broken step must not skip the backup
                failures.append(name)
                self.stderr.write(f"{name} failed: {error}")
        if failures:
            raise CommandError(f"Failed steps: {', '.join(failures)}")
        self.stdout.write(self.style.SUCCESS("Daily tasks done."))

    def _backup_media(self):
        media = Path(settings.MEDIA_ROOT)
        folder = Path(settings.BASE_DIR) / "backups"
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / "media-latest.tar.gz"
        if not media.exists():
            self.stdout.write("No media folder yet.")
            return
        partial = target.with_suffix(".partial")
        with tarfile.open(partial, "w:gz") as archive:
            # Share images under og/ are rebuilt on demand, so they are left out.
            archive.add(media, arcname="media", filter=_skip_share_images)
        partial.replace(target)
        self.stdout.write(f"Photos saved to {target}.")
