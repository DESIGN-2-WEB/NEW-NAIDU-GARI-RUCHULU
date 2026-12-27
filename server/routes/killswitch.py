"""The sys admin's kill switch (/sysadmin -> Kill switch); see server/killswitch.py."""

import logging

from flask import Blueprint, request

from server import killswitch
from server.api import fail, handle_errors, ok, roles_required
from server.roles import SYSADMIN

logger = logging.getLogger(__name__)

bp = Blueprint("killswitch", __name__, url_prefix="/api/killswitch")


@bp.get("")
@roles_required(SYSADMIN)
@handle_errors
def read(user):
    return ok({"killSwitch": killswitch.state()})


@bp.put("")
@roles_required(SYSADMIN)
@handle_errors
def change(user):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("on"), bool):
        return fail("'on' must be true or false", 400)
    message = str(data.get("message") or "").strip()
    if len(message) > killswitch.MAX_MESSAGE_CHARS:
        return fail(f"The message can be at most {killswitch.MAX_MESSAGE_CHARS} characters", 400)

    current = killswitch.set_state(data["on"], message, user.get("username", ""))
    logger.warning("Kill switch turned %s by %s", "ON" if current["on"] else "off", user.get("username"))
    return ok({"killSwitch": current})
