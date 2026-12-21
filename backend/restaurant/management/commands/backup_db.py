"""Daily database backup that works the same on SQLite and PostgreSQL.

    python manage.py backup_db               # writes backups/elhawy-YYYYmmdd-HHMMSS.json.gz
    python manage.py backup_db --keep 30     # keep the newest 30 files (default 14)

Restore with:  python manage.py loaddata backups/<file>.json.gz
"""
from __future__ import annotations

import gzip
import io
from pathlib import Path

from django.conf import settings
from django.core.management import BaseCommand, CommandError, call_command
from django.utils import timezone

# Rebuilt by migrations, or throwaway data: excluding them keeps restores clean.
EXCLUDE = ["contenttypes", "auth.permission", "sessions", "admin.logentry"]


class Command(BaseCommand):
    help = "Dump all restaurant data to a gzipped JSON file and prune old backups."

    def add_arguments(self, parser):
        parser.add_argument("--dir", default=str(Path(settings.BASE_DIR) / "backups"))
        parser.add_argument("--keep", type=int, default=14)

    def handle(self, *args, **options):
        keep = options["keep"]
        if keep < 1:
            raise CommandError("--keep must be at least 1.")
        folder = Path(options["dir"])
        folder.mkdir(parents=True, exist_ok=True)

        buffer = io.StringIO()
        call_command(
            "dumpdata", exclude=EXCLUDE, natural_foreign=True, natural_primary=True,
            indent=None, stdout=buffer,
        )
        stamp = timezone.localtime().strftime("%Y%m%d-%H%M%S")
        target = folder / f"elhawy-{stamp}.json.gz"
        # Write to a temp name first so a crash never leaves a half-written "latest" backup.
        partial = target.with_suffix(".partial")
        with gzip.open(partial, "wt", encoding="utf-8") as handle:
            handle.write(buffer.getvalue())
        partial.replace(target)

        backups = sorted(folder.glob("elhawy-*.json.gz"))
        for old in backups[:-keep]:
            old.unlink()
        self.stdout.write(self.style.SUCCESS(
            f"Backup written: {target} ({target.stat().st_size // 1024} KB); kept {min(len(backups), keep)}."
        ))
