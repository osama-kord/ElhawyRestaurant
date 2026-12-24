"""Opening-hours logic: is the restaurant open now, and when does that change?

A shift starts on a calendar day at ``opens_at``. If ``closes_at`` is at or before
``opens_at`` the shift ends the next day (e.g. 12:00 → 02:00). ``closed_days`` lists the
weekdays (0=Monday … 6=Sunday) on which no shift *starts*.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from django.utils import timezone

from ..models import RestaurantSettings


@dataclass(frozen=True)
class HoursStatus:
    is_open: bool  # inside opening hours
    accepting_orders: bool  # open AND not manually paused
    closes_at: datetime | None  # end of the current shift, when open
    next_open_at: datetime | None  # start of the next shift, when closed
    message: str
    message_en: str = ""

    def as_dict(self) -> dict:
        return {
            "is_open": self.is_open,
            "accepting_orders": self.accepting_orders,
            "closes_at": self.closes_at.isoformat() if self.closes_at else None,
            "next_open_at": self.next_open_at.isoformat() if self.next_open_at else None,
            "message": self.message,
            "message_en": self.message_en,
        }


def _shift(settings: RestaurantSettings, day: date) -> tuple[datetime, datetime] | None:
    if day.weekday() in (settings.closed_days or []):
        return None
    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(day, settings.opens_at), tz)
    end = timezone.make_aware(datetime.combine(day, settings.closes_at), tz)
    if end <= start:
        end += timedelta(days=1)
    return start, end


def hours_status(settings: RestaurantSettings, now: datetime | None = None) -> HoursStatus:
    now = timezone.localtime(now or timezone.now())
    today = now.date()
    current_end = None
    for offset in (-1, 0):
        shift = _shift(settings, today + timedelta(days=offset))
        if shift and shift[0] <= now < shift[1]:
            current_end = shift[1]
            break

    next_open = None
    if current_end is None:
        for offset in range(0, 9):
            shift = _shift(settings, today + timedelta(days=offset))
            if shift and shift[0] > now:
                next_open = shift[0]
                break

    is_open = current_end is not None
    accepting = is_open and settings.is_accepting_orders
    if accepting:
        message = message_en = ""
    elif is_open:
        message = settings.pause_message or "المطبخ عليه ضغط كبير دلوقتي، وموقفين الطلبات الجديدة لدقايق."
        # A custom Arabic note without an English copy is shown as is.
        message_en = settings.pause_message_en or settings.pause_message or (
            "The kitchen is very busy right now, so new orders are paused for a few minutes."
        )
    else:
        message = "المطعم مقفول دلوقتي."
        message_en = "The restaurant is closed right now."
    return HoursStatus(is_open, accepting, current_end, next_open, message, message_en)
