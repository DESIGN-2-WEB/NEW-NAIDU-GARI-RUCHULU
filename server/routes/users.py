"""Staff accounts, managed in Management -> Users.

The same rules as ``python -m server.passwords``: an account is an email,
a username shown on the login list, a role and a bcrypt-hashed password.

An admin manages cashier accounts; the sys admin manages every account,
admins included, and can view each password (see server.security). Nobody
can delete their own account, the last admin or the last sys admin, so the
shop can never lock itself out.
"""

import logging
import re

from bson.errors import InvalidId
from bson.objectid import ObjectId
from flask import Blueprint, request

from server import db
from server.api import fail, forget_user, handle_errors, ok, roles_required
from server.roles import ADMIN, ROLES, SYSADMIN, can_manage
from server.security import can_view_passwords, open_password, password_fields, password_problem
from server.timeutil import to_iso, utc_now

logger = logging.getLogger(__name__)

bp = Blueprint("users", __name__, url_prefix="/api/users")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}$")

# Never sent to a browser in an account list.
HIDDEN_FIELDS = {"password": 0, "passwordSealed": 0}


def _object_id(value: str):
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        return None


def _row(user: dict, me: dict, sealed: bool = False) -> dict:
    is_you = user["_id"] == me["_id"]
    sysadmin = me.get("role") == SYSADMIN
    row = {
        "id": str(user["_id"]),
        "username": user.get("username", ""),
        "email": user.get("email", ""),
        "role": user.get("role", ""),
        "createdAt": to_iso(user.get("createdAt")),
        "isYou": is_you,
        "canManage": not is_you and can_manage(me.get("role"), user.get("role")),
    }
    if sysadmin:
        row["passwordChangedAt"] = to_iso(user.get("passwordChangedAt"))
        row["passwordViewable"] = sealed
    return row


def _visible_roles(me: dict) -> list[str]:
    """An admin's list leaves out sys admin accounts."""
    return list(ROLES) if me.get("role") == SYSADMIN else [r for r in ROLES if r != SYSADMIN]


@bp.get("")
@roles_required(ADMIN)
@handle_errors
def list_users(user):
    query = {"role": {"$in": _visible_roles(user)}}
    rows = db.users.find(query, HIDDEN_FIELDS).sort([("role", 1), ("username", 1)])
    # Which accounts have a viewable password, without reading those copies.
    viewable = {u["_id"] for u in db.users.find({**query, "passwordSealed": {"$type": "string"}}, {"_id": 1})}
    return ok({
        "users": [_row(u, user, sealed=u["_id"] in viewable) for u in rows],
        "passwordsViewable": user.get("role") == SYSADMIN and can_view_passwords(),
    })


@bp.post("")
@roles_required(ADMIN)
@handle_errors
def create_user(user):
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    role = str(data.get("role", "")).strip().lower()
    password = data.get("password", "")

    if not USERNAME_RE.match(username):
        return fail("Username: 2-30 letters, numbers, spaces, dots, dashes or underscores", 400)
    if "@" in username:
        return fail("A username cannot contain @", 400)
    if not EMAIL_RE.match(email):
        return fail("Enter a valid email address", 400)
    if role not in ROLES:
        return fail(f"Role must be one of: {', '.join(ROLES)}", 400)
    if role == SYSADMIN:
        return fail("There is one sys admin account; it is set up with python -m server.passwords", 403)
    if not can_manage(user.get("role"), role):
        return fail(f"Only the sys admin can add {role} accounts", 403)
    problem = password_problem(password)
    if problem:
        return fail(problem, 400)
    if db.users.find_one({"email": email}):
        return fail("An account with this email already exists", 400)
    if db.users.find_one({"username": {"$regex": f"^{re.escape(username)}$", "$options": "i"}}):
        return fail("An account with this username already exists", 400)

    new_user = {
        "username": username,
        "email": email,
        "role": role,
        **password_fields(password),
        "createdAt": utc_now(),
        "createdBy": user.get("email", "unknown"),
    }
    new_user["_id"] = db.users.insert_one(new_user).inserted_id
    logger.info("Account added by %s: %s (%s)", user.get("username"), username, role)
    return ok({"message": f"Account {username} added", "user": _row(new_user, user)}, 201)


def _managed_target(user: dict, user_id: str):
    """The account ``user`` wants to change, or the failure response."""
    oid = _object_id(user_id)
    target = db.users.find_one({"_id": oid}, {"username": 1, "email": 1, "role": 1}) if oid else None
    if not target or target.get("role") not in _visible_roles(user):
        return None, fail("Account not found", 404)
    if not can_manage(user.get("role"), target.get("role")):
        return None, fail("Only the sys admin can change this account", 403)
    return target, None


@bp.delete("/<user_id>")
@roles_required(ADMIN)
@handle_errors
def delete_user(user, user_id):
    target, error = _managed_target(user, user_id)
    if error:
        return error
    if target["_id"] == user["_id"]:
        return fail("You cannot delete your own account", 400)
    role = target.get("role")
    if role in (ADMIN, SYSADMIN) and db.users.count_documents({"role": role}) <= 1:
        return fail(f"The last {role} account cannot be deleted", 400)

    db.users.delete_one({"_id": target["_id"]})
    forget_user(target["_id"])
    logger.info("Account deleted by %s: %s", user.get("username"), target.get("username"))
    return ok({"message": f"Account {target.get('username') or target.get('email')} deleted"})


@bp.put("/<user_id>/password")
@roles_required(ADMIN)
@handle_errors
def reset_password(user, user_id):
    """Set a new password for someone who has forgotten theirs."""
    target, error = _managed_target(user, user_id)
    if error:
        return error
    password = (request.get_json(silent=True) or {}).get("password", "")
    problem = password_problem(password)
    if problem:
        return fail(problem, 400)

    db.users.update_one({"_id": target["_id"]}, {"$set": password_fields(password)})
    forget_user(target["_id"])
    logger.info("Password reset by %s for %s", user.get("username"), target.get("username"))
    return ok({"message": f"New password set for {target.get('username')}"})


@bp.get("/<user_id>/password")
@roles_required(SYSADMIN)
@handle_errors
def view_password(user, user_id):
    """Sys admin only: show an account's current password. Every view is
    written to the log."""
    oid = _object_id(user_id)
    target = db.users.find_one({"_id": oid}, {"username": 1, "passwordSealed": 1}) if oid else None
    if not target:
        return fail("Account not found", 404)
    if not can_view_passwords():
        return fail("Viewing passwords is not set up on this server (PASSWORD_VIEW_KEY)", 503)
    password = open_password(target.get("passwordSealed"))
    if password is None:
        return fail("Not recorded yet: set a new password for this account once, then it can be viewed", 404)
    logger.warning("Password viewed by %s for %s", user.get("username"), target.get("username"))
    return ok({"password": password})
