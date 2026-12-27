"""Login, token verification, logout and changing your own password."""

import logging
import os
import re

from flask import Blueprint, request
from flask_jwt_extended import create_access_token

from server import db, killswitch
from server.api import fail, forget_user, handle_errors, ok, public_user, roles_required
from server.security import (
    LoginThrottle,
    login_throttle,
    password_fields,
    password_problem,
    sysadmin_throttle,
    verify_account,
    verify_password,
)
from server.roles import ROLES, SYSADMIN

logger = logging.getLogger(__name__)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _account_name(user: dict) -> str:
    """How the login page names an account: its username (emails are never
    sent to a browser that has not signed in)."""
    return user.get("username") or user["email"]


def _find_account(account: str) -> dict | None:
    """The user behind what the login page sent: an email, or a username
    (matched ignoring case; usernames are unique that way)."""
    if "@" in account:
        return db.users.find_one({"email": account.lower()})
    return db.users.find_one({"username": {"$regex": f"^{re.escape(account)}$", "$options": "i"}})


def _client_address() -> str:
    """The caller's address, for the sign-in attempt limit.

    On Vercel the platform sets X-Real-IP (and rewrites X-Forwarded-For) to
    the caller's real address, so a client cannot choose its own. Anywhere
    else no proxy is trusted: the connection's own address is used, since a
    forwarding header there could be typed by the caller.
    """
    if os.getenv("VERCEL"):
        route = request.access_route
        return request.headers.get("X-Real-IP") or (route[-1] if route else "unknown")
    return request.remote_addr or "unknown"


@bp.get("/accounts")
@handle_errors
def accounts():
    """The account picker on the staff login page: names and roles only. The
    sys admin signs in on their own page (/sysadmin) and is not listed."""
    users = db.users.find(
        {
            "role": {"$in": [role for role in ROLES if role != SYSADMIN]},
            "password": {"$type": "string"},
        },
        {"_id": 0, "email": 1, "username": 1, "role": 1},
    ).sort("username", 1)
    switch = killswitch.state()
    return ok({
        # The kill switch's message while it is on, for the login page.
        "portalOff": switch["message"] if switch["on"] else None,
        "accounts": [
            {"value": _account_name(user), "label": _account_name(user), "role": user["role"]}
            for user in users
            if user.get("email")
        ]
    })


def _sign_in(throttle: LoginThrottle, address: str, throttle_key: str, find_user, password: str):
    """Check a password with the attempt limit applied, and hand out a token.

    ``find_user(password)`` returns the matching account or None. The same
    message is given for a wrong account and a wrong password, so replies
    cannot be used to find out which accounts exist.
    """
    wait = throttle.retry_after(address, throttle_key)
    if wait:
        minutes = max(1, round(wait / 60))
        logger.warning("Sign-in blocked for %r from %s (too many attempts)", throttle_key, address)
        return fail(f"Too many sign-in attempts. Try again in {minutes} minute{'s' if minutes > 1 else ''}.", 429)

    user = find_user(password)
    if not user:
        throttle.failed(address, throttle_key)
        logger.info("Failed login attempt for %r", throttle_key)
        return fail("Invalid credentials", 401)

    throttle.succeeded(address, throttle_key)
    logger.info("Login: %s (%s)", user.get("username"), user.get("role"))
    return ok(
        {
            "message": "Login successful",
            "token": create_access_token(identity=str(user["_id"])),
            "user": public_user(user),
        }
    )


@bp.post("/login")
@handle_errors
def login():
    """Staff sign-in: an account from the login list (or an email) and its password."""
    switch = killswitch.state()
    if switch["on"]:
        return fail(switch["message"], 423)

    data = request.get_json(silent=True) or {}
    account = str(data.get("account") or data.get("email") or "").strip()
    password = data.get("password", "")

    if not account or not password:
        return fail("Account and password are required", 400)
    if len(account) > LoginThrottle.MAX_ACCOUNT_CHARS:
        return fail("Invalid credentials", 401)

    # The password is checked against the scrambled (bcrypt) copy stored with
    # the account; the viewable copy is never used for signing in.
    def find(pw):
        user = _find_account(account)
        return user if verify_account(pw, user) else None

    return _sign_in(login_throttle, _client_address(), account, find, password)


@bp.post("/sysadmin-login")
@handle_errors
def sysadmin_login():
    """The sys admin's sign-in (/sysadmin): the password alone. There is one
    sys admin account, so no account name is asked for."""
    password = (request.get_json(silent=True) or {}).get("password", "")
    if not password:
        return fail("Password is required", 400)

    accounts = list(db.users.find({"role": SYSADMIN}, {"password": 1, "username": 1, "email": 1, "role": 1}).limit(2))
    if len(accounts) > 1:
        logger.error("Sys admin sign-in refused: more than one sys admin account exists")
        return fail("Sys admin sign-in is unavailable: more than one sys admin account exists", 409)

    def find(pw):
        if accounts and verify_password(pw, accounts[0].get("password")):
            return accounts[0]
        return None

    return _sign_in(sysadmin_throttle, _client_address(), SYSADMIN, find, password)


@bp.get("/verify")
@roles_required()
@handle_errors
def verify(user):
    return ok({"user": public_user(user)})


@bp.post("/logout")
@roles_required()
@handle_errors
def logout(user):
    """Acknowledge logout.

    Tokens are stateless, so the client discards it; this endpoint exists so
    the UI gets a clean 200 instead of a 404 in the console.
    """
    logger.info("Logout: %s", user.get("username"))
    return ok({"message": "Logged out"})


@bp.post("/password")
@roles_required()
@handle_errors
def change_password(user):
    """Management -> My account: change your own password (the current one
    is asked for, so an unattended signed-in screen cannot be used to).

    Changing it signs out every other device; this one gets a fresh token.
    """
    data = request.get_json(silent=True) or {}
    stored = db.users.find_one({"_id": user["_id"]}, {"password": 1})
    if not stored or not verify_password(data.get("currentPassword", ""), stored.get("password")):
        return fail("Your current password is not correct", 400)
    new_password = data.get("newPassword", "")
    problem = password_problem(new_password)
    if problem:
        return fail(problem, 400)
    if verify_password(new_password, stored.get("password")):
        return fail("The new password must be different from the current one", 400)

    db.users.update_one({"_id": user["_id"]}, {"$set": password_fields(new_password)})
    forget_user(user["_id"])
    logger.info("Password changed: %s", user.get("username"))
    return ok({"message": "Password changed", "token": create_access_token(identity=str(user["_id"]))})
