"""Shared HTTP helpers: response envelope and role-based access control."""

import functools
import gzip
import logging
import time
from datetime import datetime, timezone

from bson.errors import InvalidId
from bson.objectid import ObjectId
from flask import jsonify
from flask_jwt_extended import get_jwt, get_jwt_identity, jwt_required

from server import db, killswitch
from server.roles import SYSADMIN, granted
from server.settings import SettingsMissing

logger = logging.getLogger(__name__)


# Smaller JSON answers are not worth compressing.
COMPRESS_MIN_BYTES = 1024


def compress_json(response, accept_encoding: str):
    """Send a JSON answer gzip-compressed when the browser accepts it. A month
    of bills shrinks about tenfold, so Analytics loads far faster on a phone
    and stays well under the host's 4.5 MB answer limit."""
    if (
        response.mimetype == "application/json"
        and not response.direct_passthrough
        and "gzip" in accept_encoding
        and "Content-Encoding" not in response.headers
    ):
        data = response.get_data()
        if len(data) >= COMPRESS_MIN_BYTES:
            response.set_data(gzip.compress(data, compresslevel=6))
            response.headers["Content-Encoding"] = "gzip"
            response.headers.add("Vary", "Accept-Encoding")
    return response


def ok(payload: dict | None = None, status: int = 200):
    body = {"success": True}
    if payload:
        body.update(payload)
    return jsonify(body), status


def fail(message: str, status: int = 400, **extra):
    body = {"success": False, "error": message}
    body.update(extra)
    return jsonify(body), status


# Signed-in users looked up in the last minute: saves a database round trip
# (~90 ms) on almost every request. A changed role or a deleted account
# takes effect within USER_CACHE_SECONDS.
USER_CACHE_SECONDS = 60
_user_cache: dict[str, tuple[float, dict]] = {}


def current_user() -> dict | None:
    """Look up the user behind the request's JWT, or None if it no longer exists."""
    identity = get_jwt_identity()
    if not identity:
        return None
    cached = _user_cache.get(identity)
    if cached and cached[0] > time.monotonic():
        return cached[1]
    try:
        user = db.users.find_one({"_id": ObjectId(identity)}, {"password": 0, "passwordSealed": 0})
    except (InvalidId, TypeError):
        return None
    if user is None:
        _user_cache.pop(identity, None)
    else:
        _user_cache[identity] = (time.monotonic() + USER_CACHE_SECONDS, user)
    return user


def forget_user(identity: str) -> None:
    """Drop a user from the cache, so a deleted account or a new password
    takes effect on its next request instead of up to a minute later."""
    _user_cache.pop(str(identity), None)


def signed_in_before_password_change(user: dict) -> bool:
    """True when the request's token was issued before the account's password
    last changed: a new password signs out every device that knew the old one."""
    changed = user.get("passwordChangedAt")
    if not isinstance(changed, datetime):
        return False
    if changed.tzinfo is None:  # PyMongo hands back UTC times without a zone
        changed = changed.replace(tzinfo=timezone.utc)
    issued = get_jwt().get("iat")
    # Token times are whole seconds; compare at that resolution so a token
    # issued in the same second as the change (the one handed back by a
    # password change) stays valid.
    return isinstance(issued, (int, float)) and int(issued) < int(changed.timestamp())


def public_user(user: dict) -> dict:
    return {
        "id": str(user["_id"]),
        "username": user.get("username", ""),
        "email": user.get("email", ""),
        "role": user.get("role", "staff"),
    }


def roles_required(*roles: str):
    """Require a valid JWT whose user holds one of ``roles`` (a sys admin
    passes wherever an admin does). No roles: any signed-in user. While the
    kill switch is on, only the sys admin passes (others get 423)."""
    allowed = granted(roles)

    def decorator(view):
        @functools.wraps(view)
        @jwt_required()
        def wrapper(*args, **kwargs):
            # Checked here too: the user lookup below runs before handle_errors.
            if db.client is None:
                return fail("Database unavailable", 503)
            user = current_user()
            if user is None or signed_in_before_password_change(user):
                return fail("Session expired. Please log in again.", 401)
            if user.get("role") != SYSADMIN:
                switch = killswitch.state()
                if switch["on"]:
                    return fail(switch["message"], 423)
            if roles and user.get("role") not in allowed:
                return fail("Access denied", 403)
            return view(*args, user=user, **kwargs)

        return wrapper

    return decorator


def handle_errors(view):
    """Turn an unexpected exception into a 500 JSON envelope instead of HTML."""

    @functools.wraps(view)
    def wrapper(*args, **kwargs):
        try:
            db.require_db()
            return view(*args, **kwargs)
        except db.DatabaseUnavailable:
            return fail("Database unavailable", 503)
        except SettingsMissing as exc:
            return fail(str(exc), 503)
        except Exception:
            logger.exception("Unhandled error in %s", view.__name__)
            return fail("Internal server error", 500)

    return wrapper
