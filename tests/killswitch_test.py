"""Unit tests for the sys admin's kill switch; no database or server needed.

    python -m unittest tests.killswitch_test
"""

import unittest
from unittest import mock

from bson.objectid import ObjectId
from flask import Flask
from flask_jwt_extended import JWTManager, create_access_token

from server import api, db, killswitch
from server.routes import auth, killswitch as routes, system


class FakeMeta:
    """Just enough of the ``meta`` collection for one document."""

    def __init__(self):
        self.doc = None

    def find_one(self, _query):
        return self.doc

    def update_one(self, _query, change, upsert=False):
        self.doc = {**(self.doc or {}), **change["$set"]}


class KillSwitchTest(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.config["JWT_SECRET_KEY"] = "test-secret-key-long-enough-for-hs256-signing"
        JWTManager(app)
        app.register_blueprint(auth.bp)
        app.register_blueprint(routes.bp)
        app.register_blueprint(system.bp)
        self.client = app.test_client()
        with app.app_context():
            self.headers = {"Authorization": f"Bearer {create_access_token(identity=str(ObjectId()))}"}
        users = mock.MagicMock()
        users.find.return_value.sort.return_value = []
        patcher = mock.patch.multiple(db, client=object(), meta=FakeMeta(), users=users)
        patcher.start()
        self.addCleanup(patcher.stop)
        killswitch._cache = None
        self.addCleanup(setattr, killswitch, "_cache", None)

    def _as(self, role, method, path, **kwargs):
        user = {"_id": ObjectId(), "role": role, "username": role}
        with mock.patch.object(api, "current_user", return_value=user):
            return self.client.open(path, method=method, headers=self.headers, **kwargs)

    def _switch(self, on, role="sysadmin", **extra):
        return self._as(role, "PUT", "/api/killswitch", json={"on": on, **extra})

    def test_off_until_used(self):
        self.assertEqual(self._as("cashier", "GET", "/api/auth/verify").status_code, 200)

    def test_on_refuses_signed_in_staff_but_not_the_sys_admin(self):
        self.assertEqual(self._switch(True, message="Back at 5").status_code, 200)
        for role in ("admin", "cashier"):
            reply = self._as(role, "GET", "/api/auth/verify")
            self.assertEqual((reply.status_code, reply.get_json()["error"]), (423, "Back at 5"))
        self.assertEqual(self._as("sysadmin", "GET", "/api/auth/verify").status_code, 200)

    def test_on_refuses_staff_sign_in_without_checking_the_password(self):
        self._switch(True)
        with mock.patch.object(auth, "verify_account") as check:
            reply = self.client.post("/api/auth/login", json={"account": "admin", "password": "right"})
        self.assertEqual(reply.status_code, 423)
        check.assert_not_called()

    def test_open_pages_are_told_without_signing_in(self):
        self.assertIsNone(self.client.get("/api/portal-status").get_json()["off"])
        self._switch(True, message="Back at 5")
        self.assertEqual(self.client.get("/api/portal-status").get_json()["off"], "Back at 5")
        self._switch(False)
        self.assertIsNone(self.client.get("/api/portal-status").get_json()["off"])

    def test_turning_it_off_lets_staff_back_in(self):
        self._switch(True)
        self._switch(False)
        self.assertEqual(self._as("cashier", "GET", "/api/auth/verify").status_code, 200)

    def test_only_the_sys_admin_can_use_it(self):
        for role in ("admin", "cashier"):
            self.assertEqual(self._switch(True, role=role).status_code, 403)
            self.assertEqual(self._as(role, "GET", "/api/killswitch").status_code, 403)
        self.assertEqual(self.client.put("/api/killswitch", json={"on": True}).status_code, 401)
        self.assertFalse(killswitch.state()["on"])

    def test_unclear_requests_change_nothing(self):
        for body in ({}, {"on": "false"}, {"on": 1}, [], {"on": True, "message": "x" * 201}):
            self.assertEqual(self._as("sysadmin", "PUT", "/api/killswitch", json=body).status_code, 400, body)
        self.assertFalse(killswitch.state()["on"])


if __name__ == "__main__":
    unittest.main()
