"""Rate limits and usage logs (PROJECT_BRIEF.md "Usage limits and logs").

A tiny app with the real middleware counts how often the route body runs, so a
429 provably makes no downstream call. One test checks the real app is wired.
Run from the repo root: python -m unittest discover -s tests -v
"""

import json
import os
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from routes import analyze_readiness as app_module
from services import usage
from services.auth import CurrentUser, InvalidToken


SECRET = "p" * 40


def make_app():
    app = FastAPI()
    calls = {"n": 0}

    @app.post("/api/analyze")
    async def analyze():
        calls["n"] += 1
        return {"ok": True}

    @app.post("/api/score")
    async def score():
        return {"ok": True}

    @app.get("/api/roles")
    async def roles():
        return {"ok": True}

    app.middleware("http")(usage.usage_middleware)
    return app, calls


class Base(unittest.TestCase):
    limits = {"BRIDGE_RATE_PER_MINUTE": "3", "BRIDGE_RATE_PER_HOUR": "100", "BRIDGE_RATE_GLOBAL_PER_HOUR": "1000"}

    def setUp(self) -> None:
        env = patch.dict(os.environ, {**self.limits, "BRIDGE_PROXY_SECRET": SECRET})
        env.start()
        self.addCleanup(env.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.app, self.calls = make_app()
        self.client = TestClient(self.app)

    def post(self, ip: str | None = None, secret: str | None = SECRET, path: str = "/api/analyze", **headers):
        if ip is not None:
            headers["X-Bridge-Client-IP"] = ip
            if secret is not None:
                headers["X-Bridge-Proxy-Secret"] = secret
        return self.client.post(path, json={}, headers=headers)


class LimitTests(Base):
    def test_per_minute_limit_returns_429_without_calling_the_route(self) -> None:
        for _ in range(3):
            self.assertEqual(self.post().status_code, 200)
        response = self.post()
        self.assertEqual(response.status_code, 429)
        self.assertRegex(response.json()["detail"], r"^Too many requests\. Try again in \d+ seconds\.$")
        self.assertGreaterEqual(int(response.headers["Retry-After"]), 1)
        self.assertEqual(self.calls["n"], 3)

    def test_trusted_forwarded_ips_are_counted_separately(self) -> None:
        for _ in range(3):
            self.assertEqual(self.post("203.0.113.1").status_code, 200)
        self.assertEqual(self.post("203.0.113.1").status_code, 429)
        self.assertEqual(self.post("203.0.113.2").status_code, 200)

    def test_forwarded_ip_without_the_right_secret_is_ignored(self) -> None:
        # A client cannot dodge the limit by inventing a new IP header each time.
        for i in range(3):
            self.assertEqual(self.post(f"203.0.113.{i}", secret="wrong").status_code, 200)
        self.assertEqual(self.post("203.0.113.99", secret=None).status_code, 429)

    def test_short_proxy_secret_is_never_trusted(self) -> None:
        with patch.dict(os.environ, {"BRIDGE_PROXY_SECRET": "short"}):
            for i in range(3):
                self.assertEqual(self.post(f"203.0.113.{i}", secret="short").status_code, 200)
            self.assertEqual(self.post("203.0.113.50", secret="short").status_code, 429)

    def test_signed_in_users_are_counted_by_user_id(self) -> None:
        def fake_verify(token: str) -> CurrentUser:
            if token == "bad":
                raise InvalidToken()
            return CurrentUser(user_id=token, role="learner")

        with patch.object(usage, "verify_token", side_effect=fake_verify):
            for _ in range(3):
                self.assertEqual(self.post(Authorization="Bearer user-a").status_code, 200)
            self.assertEqual(self.post(Authorization="Bearer user-a").status_code, 429)
            self.assertEqual(self.post(Authorization="Bearer user-b").status_code, 200)
            # An invalid token is not rejected here; it falls back to the IP bucket.
            self.assertEqual(self.post(Authorization="Bearer bad").status_code, 200)

    def test_code_only_endpoints_are_not_limited(self) -> None:
        for _ in range(10):
            self.assertEqual(self.client.get("/api/roles").status_code, 200)
            self.assertEqual(self.post(path="/api/score").status_code, 200)


class GlobalLimitTests(Base):
    limits = {"BRIDGE_RATE_PER_MINUTE": "100", "BRIDGE_RATE_PER_HOUR": "100", "BRIDGE_RATE_GLOBAL_PER_HOUR": "4"}

    def test_global_cap_applies_across_clients(self) -> None:
        for i in range(4):
            self.assertEqual(self.post(f"203.0.113.{i}").status_code, 200)
        self.assertEqual(self.post("203.0.113.200").status_code, 429)


class WindowTests(unittest.TestCase):
    def test_hits_expire_after_the_window(self) -> None:
        windows = usage._Windows()
        with patch.dict(os.environ, {"BRIDGE_RATE_PER_MINUTE": "2", "BRIDGE_RATE_PER_HOUR": "3",
                                     "BRIDGE_RATE_GLOBAL_PER_HOUR": "1000"}):
            self.assertIsNone(windows.check("k", 0))
            self.assertIsNone(windows.check("k", 1))
            self.assertAlmostEqual(windows.check("k", 2), 58)          # minute full
            self.assertIsNone(windows.check("k", 61))                  # minute rolled over
            self.assertAlmostEqual(windows.check("k", 62), 3600 - 62)  # hour full (3 hits)
            self.assertIsNone(windows.check("k", 3601))                # first hit expired

    def test_bad_limit_values_fall_back_to_defaults(self) -> None:
        for value in ("", "abc", "0", "-5"):
            with patch.dict(os.environ, {"BRIDGE_RATE_PER_MINUTE": value}):
                self.assertEqual(usage._limit("BRIDGE_RATE_PER_MINUTE", 20), 20)


class LogTests(Base):
    def test_logs_contain_no_user_text_ip_or_id(self) -> None:
        marker = "SYNTHETIC-CV-TEXT-7f3a"
        with self.assertLogs("bridge.usage", level="INFO") as logs:
            self.client.post("/api/analyze", json={"cv": marker},
                             headers={"X-Bridge-Client-IP": "203.0.113.77", "X-Bridge-Proxy-Secret": SECRET})
            self.client.get("/api/roles")
        text = "\n".join(logs.output)
        for secret_value in (marker, "203.0.113.77", SECRET):
            self.assertNotIn(secret_value, text)
        record = json.loads(logs.records[0].getMessage())
        self.assertEqual(set(record), {"ts", "method", "path", "status", "ms", "ai", "client"})
        self.assertEqual((record["path"], record["status"], record["ai"]), ("/api/analyze", 200, True))
        self.assertRegex(record["client"], r"^[0-9a-f]{16}$")
        roles = json.loads(logs.records[1].getMessage())
        self.assertEqual((roles["ai"], roles["client"]), (False, None))

    def test_rejected_requests_are_logged_as_429(self) -> None:
        for _ in range(3):
            self.post()
        with self.assertLogs("bridge.usage", level="INFO") as logs:
            self.post()
        self.assertEqual(json.loads(logs.records[0].getMessage())["status"], 429)


class RealAppTests(unittest.TestCase):
    def test_real_app_limits_ai_endpoints(self) -> None:
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        client = TestClient(app_module.app)
        with patch.dict(os.environ, {"BRIDGE_RATE_PER_MINUTE": "2"}):
            statuses = [client.post("/api/analyze", json={}).status_code for _ in range(3)]
        self.assertEqual(statuses[:2], [422, 422])  # invalid body: counted, no AI call
        self.assertEqual(statuses[2], 429)


if __name__ == "__main__":
    unittest.main()
