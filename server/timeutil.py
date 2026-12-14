"""Time helpers.

Everything is stored in MongoDB as UTC. The restaurant reasons in local
(IST) wall-clock time, so "today", the nightly bill-number reset and receipt
timestamps all go through here rather than calling ``datetime.now()`` - which
silently mixes naive local time with UTC-stored values.
"""

from datetime import date, datetime, time, timedelta, timezone

from server.config import config

LOCAL_TZ = timezone(timedelta(minutes=config.TIMEZONE_OFFSET_MINUTES))


def parse_day(value: str | None, name: str) -> date:
    """A ``YYYY-MM-DD`` query value as a date; ValueError says what is wrong."""
    if not value:
        raise ValueError(f"'{name}' is required (YYYY-MM-DD)")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"'{name}' must be a date in YYYY-MM-DD form") from exc


# The longest range one report or backup may cover: 6 months (184 days, so
# 1 Jul - 31 Dec fits). Keeps every download small and quick for the server.
MAX_RANGE_DAYS = 184


def check_range(date_from: date, date_to: date) -> None:
    """ValueError if the range is reversed or longer than MAX_RANGE_DAYS."""
    if date_from > date_to:
        raise ValueError("'from' must be on or before 'to'")
    if (date_to - date_from).days + 1 > MAX_RANGE_DAYS:
        raise ValueError("Pick at most 6 months at a time")


def local_days(date_from: date, date_to: date) -> tuple[datetime, datetime]:
    """Start and end of a range of the restaurant's local days, for comparing
    with stored times: 1 Sept to 30 Sept is 1 Sept 00:00 IST up to (not
    including) 1 Oct 00:00 IST."""
    start = datetime.combine(date_from, time.min, tzinfo=LOCAL_TZ)
    end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=LOCAL_TZ)
    return start, end


def utc_now() -> datetime:
    """Timezone-aware current UTC time."""
    return datetime.now(timezone.utc)


def local_now() -> datetime:
    """Timezone-aware current local (restaurant) time."""
    return datetime.now(LOCAL_TZ)


def as_utc(value: datetime) -> datetime:
    """Attach UTC to a naive datetime; PyMongo returns naive UTC by default."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def local_day_start(days_ago: int = 0) -> datetime:
    """Midnight local time, expressed in UTC, for comparing against stored dates."""
    start = local_now().replace(hour=0, minute=0, second=0, microsecond=0)
    if days_ago:
        start -= timedelta(days=days_ago)
    return start.astimezone(timezone.utc)


def to_iso(value) -> str | None:
    """Serialize a stored datetime to an ISO-8601 string with a UTC offset."""
    if isinstance(value, datetime):
        return as_utc(value).isoformat()
    if isinstance(value, str):
        return value
    return None
