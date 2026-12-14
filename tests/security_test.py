"""Unit tests for the sign-in protections; no database or server needed.

    python -m unittest tests.security_test
"""

import time
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token, decode_token, verify_jwt_in_request

from server.api import signed_in_before_password_change
from server.security import LoginThrottle, SysadminThrottle


class LoginThrottleTest(unittest.TestCase):
    def test_blocks_an_account_after_five_failures(self):
        throttle = LoginThrottle()
        for _ in range(LoginThrottle.MAX_PER_ACCOUNT):
            self.assertEqual(throttle.retry_after("1.2.3.4", "cashier"), 0)
            throttle.failed("1.2.3.4", "cashier")
        self.assertGreater(throttle.retry_after("1.2.3.4", "cashier"), 0)
        # Another account from the same address is still allowed.
        self.assertEqual(throttle.retry_after("1.2.3.4", "admin"), 0)
        # The same account from another address is still allowed.
        self.assertEqual(throttle.retry_after("5.6.7.8", "cashier"), 0)

    def test_account_names_ignore_case(self):
        throttle = LoginThrottle()
        for _ in range(LoginThrottle.MAX_PER_ACCOUNT):
            throttle.failed("1.2.3.4", "Cashier")
        self.assertGreater(throttle.retry_after("1.2.3.4", "cashier"), 0)

    def test_blocks_an_address_trying_many_accounts(self):
        throttle = LoginThrottle()
        for n in range(LoginThrottle.MAX_PER_ADDRESS):
            throttle.failed("1.2.3.4", f"user{n}")
        self.assertGreater(throttle.retry_after("1.2.3.4", "someone-new"), 0)

    def test_success_clears_the_account_count(self):
        throttle = LoginThrottle()
        for _ in range(LoginThrottle.MAX_PER_ACCOUNT - 1):
            throttle.failed("1.2.3.4", "cashier")
        throttle.succeeded("1.2.3.4", "cashier")
        throttle.failed("1.2.3.4", "cashier")
        self.assertEqual(throttle.retry_after("1.2.3.4", "cashier"), 0)

    def test_memory_stays_bounded(self):
        throttle = LoginThrottle()
        throttle.MAX_KEYS = 50
        for n in range(500):
            throttle.failed(f"10.0.{n // 256}.{n % 256}", "x" * 5000)
        self.assertLessEqual(len(throttle._failures), throttle.MAX_KEYS)
        self.assertTrue(all(len(key) < 300 for key in throttle._failures))

    def test_flooding_cannot_lift_a_lockout(self):
        throttle = LoginThrottle()
        throttle.MAX_KEYS = 50
        for _ in range(LoginThrottle.MAX_PER_ACCOUNT):
            throttle.failed("1.2.3.4", "admin")
        for n in range(500):
            throttle.failed(f"10.0.{n // 256}.{n % 256}", f"junk{n}")
        self.assertGreater(throttle.retry_after("1.2.3.4", "admin"), 0)

    def test_failures_expire_after_the_window(self):
        throttle = LoginThrottle()
        start = time.monotonic()
        with mock.patch("server.security.time.monotonic", return_value=start):
            for _ in range(LoginThrottle.MAX_PER_ACCOUNT):
                throttle.failed("1.2.3.4", "cashier")
        later = start + LoginThrottle.WINDOW_SECONDS + 1
        with mock.patch("server.security.time.monotonic", return_value=later):
            self.assertEqual(throttle.retry_after("1.2.3.4", "cashier"), 0)


class SysadminThrottleTest(unittest.TestCase):
    def test_blocks_one_address_after_five_failures(self):
        throttle = SysadminThrottle()
        for _ in range(SysadminThrottle.MAX_PER_ADDRESS):
            self.assertEqual(throttle.retry_after("1.2.3.4", "sysadmin"), 0)
            throttle.failed("1.2.3.4", "sysadmin")
        self.assertGreater(throttle.retry_after("1.2.3.4", "sysadmin"), 0)
        self.assertEqual(throttle.retry_after("5.6.7.8", "sysadmin"), 0)

    def test_guessing_from_many_addresses_pauses_it_for_everyone(self):
        throttle = SysadminThrottle()
        for n in range(SysadminThrottle.MAX_GLOBAL):
            throttle.failed(f"10.0.0.{n}", "sysadmin")
        self.assertGreater(throttle.retry_after("192.168.1.1", "sysadmin"), 0)

    def test_separate_from_the_staff_login(self):
        staff, sysadmin = LoginThrottle(), SysadminThrottle()
        for _ in range(SysadminThrottle.MAX_PER_ADDRESS):
            sysadmin.failed("1.2.3.4", "sysadmin")
        staff.succeeded("1.2.3.4", "sysadmin")
        self.assertGreater(sysadmin.retry_after("1.2.3.4", "sysadmin"), 0)
        self.assertEqual(staff.retry_after("1.2.3.4", "cashier"), 0)


class PasswordChangeSignsOutTest(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config["JWT_SECRET_KEY"] = "test-secret-key-long-enough-for-hs256-signing"
        JWTManager(self.app)
        with self.app.app_context():
            self.token = create_access_token(identity="user-1")
            self.issued = datetime.fromtimestamp(decode_token(self.token)["iat"], timezone.utc)

    def _check(self, user):
        with self.app.test_request_context(headers={"Authorization": f"Bearer {self.token}"}):
            verify_jwt_in_request()
            return signed_in_before_password_change(user)

    def test_token_from_before_the_change_is_refused(self):
        self.assertTrue(self._check({"passwordChangedAt": self.issued + timedelta(minutes=5)}))

    def test_token_issued_after_the_change_is_kept(self):
        self.assertFalse(self._check({"passwordChangedAt": self.issued - timedelta(minutes=5)}))

    def test_token_issued_in_the_same_second_is_kept(self):
        self.assertFalse(self._check({"passwordChangedAt": self.issued + timedelta(milliseconds=400)}))

    def test_stored_time_without_a_zone_is_read_as_utc(self):
        naive = (self.issued + timedelta(minutes=5)).replace(tzinfo=None)
        self.assertTrue(self._check({"passwordChangedAt": naive}))

    def test_account_never_changed_is_kept(self):
        self.assertFalse(self._check({}))


if __name__ == "__main__":
    unittest.main()
