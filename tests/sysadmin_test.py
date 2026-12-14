"""Unit tests for the sys admin rules and viewable passwords; no database.

    python -m unittest tests.sysadmin_test
"""

import unittest
from datetime import datetime, timezone
from unittest import mock

from cryptography.fernet import Fernet
from flask import Flask

from server import security
from server.routes.backup import _bill_range
from server.roles import ADMIN, CASHIER, SYSADMIN, can_manage, granted


class RoleRulesTest(unittest.TestCase):
    def test_sysadmin_passes_wherever_admin_does(self):
        self.assertIn(SYSADMIN, granted([ADMIN]))
        self.assertIn(SYSADMIN, granted([ADMIN, CASHIER]))
        self.assertNotIn(SYSADMIN, granted([CASHIER]))
        self.assertEqual(granted([SYSADMIN]), {SYSADMIN})

    def test_who_manages_whom(self):
        self.assertTrue(can_manage(SYSADMIN, ADMIN))
        self.assertTrue(can_manage(SYSADMIN, SYSADMIN))
        self.assertTrue(can_manage(SYSADMIN, CASHIER))
        self.assertTrue(can_manage(ADMIN, CASHIER))
        self.assertFalse(can_manage(ADMIN, ADMIN))
        self.assertFalse(can_manage(ADMIN, SYSADMIN))
        self.assertFalse(can_manage(CASHIER, CASHIER))


class ViewablePasswordTest(unittest.TestCase):
    def _with_key(self, key):
        return mock.patch.object(security.config, "PASSWORD_VIEW_KEY", key)

    def test_sealed_password_opens_with_the_same_key(self):
        with self._with_key(Fernet.generate_key().decode()):
            sealed = security.seal_password("secret-123")
            self.assertNotIn("secret-123", sealed)
            self.assertEqual(security.open_password(sealed), "secret-123")

    def test_another_key_cannot_open_it(self):
        with self._with_key(Fernet.generate_key().decode()):
            sealed = security.seal_password("secret-123")
        with self._with_key(Fernet.generate_key().decode()):
            self.assertIsNone(security.open_password(sealed))

    def test_without_a_key_nothing_viewable_is_stored(self):
        with self._with_key(""):
            self.assertFalse(security.can_view_passwords())
            fields = security.password_fields("secret-123")
            self.assertIsNone(fields["passwordSealed"])
            self.assertTrue(security.verify_password("secret-123", fields["password"]))

    def test_a_bad_key_is_treated_as_no_key(self):
        with self._with_key("not-a-valid-key"):
            self.assertFalse(security.can_view_passwords())
            self.assertIsNone(security.seal_password("secret-123"))

    def test_password_fields_keep_sign_in_working(self):
        with self._with_key(Fernet.generate_key().decode()):
            fields = security.password_fields("secret-123")
            self.assertTrue(security.verify_password("secret-123", fields["password"]))
            self.assertEqual(security.open_password(fields["passwordSealed"]), "secret-123")
            self.assertIn("passwordChangedAt", fields)


class BackupRangeTest(unittest.TestCase):
    def _range(self, query):
        with Flask(__name__).test_request_context("/api/backup" + query):
            return _bill_range()

    def test_six_months_is_the_most(self):
        self._range("?from=2026-07-01&to=2026-12-31")  # 184 days: allowed
        with self.assertRaises(ValueError):
            self._range("?from=2026-06-30&to=2026-12-31")  # 185 days

    def test_a_range_covers_whole_local_days(self):
        bills_filter, name, span = self._range("?from=2026-12-08&to=2026-12-14")
        start, end = bills_filter["createdAt"]["$gte"], bills_filter["createdAt"]["$lt"]
        # 8 Dec 00:00 IST is 7 Dec 18:30 UTC; the range ends at 15 Dec 00:00 IST.
        self.assertEqual(start.astimezone(timezone.utc), datetime(2026, 12, 7, 18, 30, tzinfo=timezone.utc))
        self.assertEqual(end.astimezone(timezone.utc), datetime(2026, 12, 14, 18, 30, tzinfo=timezone.utc))
        self.assertEqual(name, "2026-12-08_to_2026-12-14")
        self.assertEqual(span, {"from": "2026-12-08", "to": "2026-12-14"})

    def test_bad_ranges_are_refused(self):
        for query in ("", "?from=2026-12-14&to=2026-12-01", "?from=2026-12-14", "?from=14-12-2026&to=2026-12-14"):
            with self.assertRaises(ValueError, msg=query):
                self._range(query)


if __name__ == "__main__":
    unittest.main()
