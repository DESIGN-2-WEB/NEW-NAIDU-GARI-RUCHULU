"""Password hashing and verification, the sys admin's viewable copy of each
password, and the sign-in attempt limit."""

import logging
import threading
import time

import bcrypt
from cryptography.fernet import Fernet, InvalidToken

from server.config import config
from server.timeutil import utc_now

logger = logging.getLogger(__name__)


# bcrypt truncates at 72 bytes; reject longer input rather than silently
# accepting a password whose tail is ignored.
MAX_PASSWORD_BYTES = 72
MIN_PASSWORD_LENGTH = 6


def password_problem(password) -> str | None:
    """Why ``password`` cannot be used as a new password, or None if it can."""
    if not isinstance(password, str) or len(password) < MIN_PASSWORD_LENGTH:
        return f"Password must be at least {MIN_PASSWORD_LENGTH} characters"
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        return f"Password must be at most {MAX_PASSWORD_BYTES} bytes"
    return None


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password, hashed) -> bool:
    if not password or not hashed:
        return False
    try:
        stored = hashed if isinstance(hashed, bytes) else str(hashed).encode("utf-8")
        supplied = str(password).encode("utf-8")[:MAX_PASSWORD_BYTES]
        return bcrypt.checkpw(supplied, stored)
    except (ValueError, TypeError) as exc:
        logger.warning("Password verification failed: %s", exc)
        return False


# Checked when the account does not exist, so that answer takes as long as a
# wrong password does and its timing does not tell which emails have accounts.
_NO_ACCOUNT_HASH = "$2b$12$" + "." * 21 + "u" + "." * 31


def verify_account(password, user: dict | None) -> bool:
    """Whether ``password`` is ``user``'s; always one bcrypt check of work."""
    stored = (user or {}).get("password")
    matches = verify_password(password, stored or _NO_ACCOUNT_HASH)
    return bool(stored) and matches


def _vault() -> Fernet | None:
    """The lock for viewable passwords, or None when PASSWORD_VIEW_KEY is
    missing or not a valid key."""
    if not config.PASSWORD_VIEW_KEY:
        return None
    try:
        return Fernet(config.PASSWORD_VIEW_KEY.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        logger.error("PASSWORD_VIEW_KEY is not a valid key; passwords will not be viewable.")
        return None


def can_view_passwords() -> bool:
    return _vault() is not None


def seal_password(password: str) -> str | None:
    """The password locked with PASSWORD_VIEW_KEY (None without a key)."""
    vault = _vault()
    return vault.encrypt(password.encode("utf-8")).decode("ascii") if vault else None


def open_password(sealed) -> str | None:
    """A sealed password back as text; None if missing or sealed with
    another key."""
    vault = _vault()
    if not vault or not isinstance(sealed, str):
        return None
    try:
        return vault.decrypt(sealed.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None


def password_fields(password: str) -> dict:
    """Everything stored when a password is set: the bcrypt hash that sign-in
    checks, when it changed (older sign-ins end), and the sys admin's
    viewable copy."""
    return {
        "password": hash_password(password),
        "passwordChangedAt": utc_now(),
        "passwordSealed": seal_password(password),
    }


class LoginThrottle:
    """Slow down password guessing: after too many failed sign-ins from one
    address, further attempts are refused for a while.

    Counted per address *and* per address + account, so one shop's shared
    connection is not locked out by a single mistyped account. Kept in
    memory: on a host that runs several copies of the API each copy counts
    on its own, which still caps guessing well below what bcrypt alone allows.
    """

    WINDOW_SECONDS = 15 * 60
    MAX_PER_ACCOUNT = 5
    MAX_PER_ADDRESS = 20
    # Memory bound: account names are cut to this length, and the table holds
    # about MAX_KEYS entries: expired ones are swept first, then the oldest
    # entries that are *not* locked out. A lockout still in its window is never
    # dropped to make room, so flooding the table cannot lift one.
    MAX_ACCOUNT_CHARS = 254
    MAX_KEYS = 10_000

    def __init__(self):
        self._failures: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _limits(self, address: str, account: str) -> list[tuple[str, int]]:
        return [
            (f"addr:{address}", self.MAX_PER_ADDRESS),
            (f"acct:{address}:{account[:self.MAX_ACCOUNT_CHARS].lower()}", self.MAX_PER_ACCOUNT),
        ]

    def _recent(self, key: str, now: float) -> list[float]:
        stamps = [t for t in self._failures.get(key, []) if now - t < self.WINDOW_SECONDS]
        if stamps:
            self._failures[key] = stamps
        else:
            self._failures.pop(key, None)
        return stamps

    def retry_after(self, address: str, account: str) -> int:
        """Seconds until another attempt is allowed; 0 when it is allowed now."""
        now = time.monotonic()
        wait = 0.0
        with self._lock:
            for key, limit in self._limits(address, account):
                stamps = self._recent(key, now)
                if len(stamps) >= limit:
                    wait = max(wait, stamps[-limit] + self.WINDOW_SECONDS - now)
        return int(wait) + 1 if wait > 0 else 0

    def failed(self, address: str, account: str) -> None:
        now = time.monotonic()
        with self._lock:
            for key, _ in self._limits(address, account):
                self._failures[key] = [*self._recent(key, now), now]
            if len(self._failures) > self.MAX_KEYS:
                self._shrink(now)

    def _limit_for(self, key: str) -> int:
        return self.MAX_PER_ADDRESS if key.startswith("addr:") else self.MAX_PER_ACCOUNT

    def _shrink(self, now: float) -> None:
        """Drop expired entries; if still over MAX_KEYS, drop the oldest
        entries that are not locked out (locked ones always stay)."""
        for key in list(self._failures):
            self._recent(key, now)
        excess = len(self._failures) - self.MAX_KEYS
        if excess > 0:
            unlocked = [k for k, stamps in self._failures.items() if len(stamps) < self._limit_for(k)]
            for key in sorted(unlocked, key=lambda k: self._failures[k][-1])[:excess]:
                del self._failures[key]

    def succeeded(self, address: str, account: str) -> None:
        """A correct password clears that account's count from this address."""
        with self._lock:
            self._failures.pop(self._limits(address, account)[1][0], None)


class SysadminThrottle(LoginThrottle):
    """The sys admin link's own attempt limit, apart from the staff login.

    Its sign-in is a password alone, so besides a per-address limit it has a
    site-wide one: after MAX_GLOBAL wrong passwords from anywhere within the
    window, sys admin sign-in pauses for everyone. Guessing spread over many
    addresses is stopped too; staff sign-in is not affected.
    """

    MAX_PER_ADDRESS = 5
    MAX_GLOBAL = 25

    def _limits(self, address: str, account: str) -> list[tuple[str, int]]:
        return [
            (f"addr:{address}", self.MAX_PER_ADDRESS),
            ("all", self.MAX_GLOBAL),
        ]

    def _limit_for(self, key: str) -> int:
        return self.MAX_GLOBAL if key == "all" else self.MAX_PER_ADDRESS

    def succeeded(self, address: str, account: str) -> None:
        """The right password clears that address's count (the site-wide
        count runs out on its own)."""
        with self._lock:
            self._failures.pop(f"addr:{address}", None)


login_throttle = LoginThrottle()
sysadmin_throttle = SysadminThrottle()
