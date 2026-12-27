"""The kill switch: the sys admin stops the billing portal for all staff.

While it is on, every admin and cashier is refused - at sign-in and on every
request of anyone already signed in. The sys admin keeps full access, so it
can always be turned off again. Nothing is deleted or changed.

Its state is one document in ``meta``, which a restore leaves alone: loading
an old backup can neither start nor lift it.
"""

import time

from server import db
from server.timeutil import to_iso, utc_now

DOC_ID = "killswitch"
DEFAULT_MESSAGE = "The billing portal is switched off for now. Please contact the administrator."
MAX_MESSAGE_CHARS = 200

# Read on every staff request; kept this long to save a database round trip.
# Another running copy of the API follows a change within this time.
CACHE_SECONDS = 5
_cache: tuple[float, dict] | None = None


def state() -> dict:
    """``{on, message, changedAt, changedBy}``; off until it is first used."""
    global _cache
    if _cache and _cache[0] > time.monotonic():
        return _cache[1]
    doc = db.meta.find_one({"_id": DOC_ID}) or {}
    current = {
        "on": bool(doc.get("on")),
        "message": doc.get("message") or DEFAULT_MESSAGE,
        "changedAt": to_iso(doc.get("changedAt")),
        "changedBy": doc.get("changedBy", ""),
    }
    _cache = (time.monotonic() + CACHE_SECONDS, current)
    return current


def set_state(on: bool, message: str, changed_by: str) -> dict:
    global _cache
    db.meta.update_one(
        {"_id": DOC_ID},
        {"$set": {"on": on, "message": message, "changedAt": utc_now(), "changedBy": changed_by}},
        upsert=True,
    )
    _cache = None
    return state()
