"""Unit tests for the faster bill loading; no database or server needed.

    python -m unittest tests.performance_test
"""

import gzip
import json
import unittest
from datetime import datetime, timezone

from flask import Flask, jsonify
from werkzeug.datastructures import MultiDict

from server.api import compress_json
from server.routes.bills import MAX_PAGE_SIZE, MAX_RANGE_BILLS, bills_query


class BillsQueryTest(unittest.TestCase):
    def test_a_date_range_gets_every_bill_of_those_days(self):
        query, limit = bills_query(MultiDict({"from": "2026-12-01", "to": "2026-12-14"}))
        self.assertEqual(limit, MAX_RANGE_BILLS, "a range keeps a safety cap")
        start, end = query["createdAt"]["$gte"], query["createdAt"]["$lt"]
        # 1 Dec 00:00 IST is 30 Nov 18:30 UTC; the range ends 15 Dec 00:00 IST.
        self.assertEqual(start.astimezone(timezone.utc), datetime(2026, 11, 30, 18, 30, tzinfo=timezone.utc))
        self.assertEqual(end.astimezone(timezone.utc), datetime(2026, 12, 14, 18, 30, tzinfo=timezone.utc))

    def test_more_than_six_months_is_refused(self):
        with self.assertRaises(ValueError):
            bills_query(MultiDict({"from": "2026-01-01", "to": "2026-12-14"}))

    def test_without_dates_the_newest_bills_up_to_the_cap(self):
        query, limit = bills_query(MultiDict({"limit": "999999"}))
        self.assertNotIn("createdAt", query)
        self.assertEqual(limit, MAX_PAGE_SIZE)


class CompressionTest(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)

    def _response(self, payload, accept="gzip, deflate, br"):
        with self.app.test_request_context():
            return compress_json(jsonify(payload), accept)

    def test_large_json_is_compressed_and_intact(self):
        payload = {"bills": [{"id": str(i), "items": [{"name": "Dosa", "qty": 2, "price": 120}]} for i in range(500)]}
        r = self._response(payload)
        self.assertEqual(r.headers.get("Content-Encoding"), "gzip")
        self.assertEqual(json.loads(gzip.decompress(r.get_data())), payload)
        self.assertLess(len(r.get_data()), len(json.dumps(payload)) / 5)

    def test_small_json_and_old_browsers_are_left_alone(self):
        self.assertIsNone(self._response({"ok": True}).headers.get("Content-Encoding"))
        big = {"x": "y" * 5000}
        self.assertIsNone(self._response(big, accept="identity").headers.get("Content-Encoding"))


if __name__ == "__main__":
    unittest.main()
