"""POST /api/evidence/github. httpx is mocked with MockTransport: no test reaches the network."""

import os
import unittest
from datetime import date
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from models.evidence import EvidenceItem
from routes import analyze_readiness as app_module
from services import github_evidence, usage
from services.evidence_signing import evidence_signature_valid

USER = {"login": "Test-User", "public_repos": 4}
REPOS = [
    {"name": "api", "fork": False, "language": "Python", "stargazers_count": 3, "pushed_at": "2026-10-02T10:00:00Z"},
    {"name": "ml", "fork": False, "language": "Python", "stargazers_count": 0, "pushed_at": "2024-01-05T10:00:00Z"},
    {"name": "site", "fork": False, "language": "TypeScript", "stargazers_count": 2, "pushed_at": "2026-06-01T10:00:00Z"},
    {"name": "forked", "fork": True, "language": "Rust", "stargazers_count": 900, "pushed_at": "2026-11-01T10:00:00Z"},
]
FORBIDDEN = ("master", "expert", "proficien", "fluent", "advanced", "wrote", "built", "author", "skilled", "certified")


class Recorder:
    """A MockTransport handler that records every request it sees."""

    def __init__(self, routes=None, status=200, headers=None, exc=None):
        self.requests: list[httpx.Request] = []
        self.routes = routes if routes is not None else {"/users/Test-User": USER, "/users/Test-User/repos": REPOS}
        self.status, self.headers, self.exc = status, headers or {}, exc

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.exc:
            raise self.exc
        if self.status != 200:
            return httpx.Response(self.status, headers=self.headers, json={"message": "x"})
        if request.url.path not in self.routes:
            return httpx.Response(404, json={"message": "Not Found"})
        return httpx.Response(200, json=self.routes[request.url.path])


class Base(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "true"})
        env.start(); self.addCleanup(env.stop)
        os.environ.pop("EVIDENCE_SIGNING_KEY", None)
        os.environ.pop("GITHUB_TOKEN", None)
        usage.reset_usage(); self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)

    def call(self, handler, username="Test-User"):
        with patch.object(github_evidence, "TRANSPORT", httpx.MockTransport(handler)):
            return self.client.post("/api/evidence/github", json={"username": username})


class UsernameTests(Base):
    def test_invalid_usernames_rejected_before_any_request(self) -> None:
        for bad in ("", "-abc", "abc-", "a--b", "a b", "@octocat", "a" * 40, "octo/../x",
                    "https://evil.example", "api.github.com", "user?x=1", "ذكي"):
            handler = Recorder()
            response = self.call(handler, bad)
            self.assertEqual(response.status_code, 422, bad)
            self.assertEqual(response.json(), {"detail": "Enter a valid GitHub username."})
            self.assertEqual(handler.requests, [], bad)

    def test_valid_formats(self) -> None:
        for good in ("a", "octocat", "a-b-c", "A1" * 19 + "z", "  octocat  "):
            self.assertIsNotNone(github_evidence.valid_username(good), good)

    def test_only_api_github_com_is_contacted_without_redirects(self) -> None:
        handler = Recorder()
        self.assertEqual(self.call(handler).status_code, 200)
        self.assertEqual({r.url.host for r in handler.requests}, {"api.github.com"})
        self.assertEqual({r.url.scheme for r in handler.requests}, {"https"})
        self.assertNotIn("authorization", handler.requests[0].headers)

    def test_token_is_sent_when_set(self) -> None:
        handler = Recorder()
        with patch.dict(os.environ, {"GITHUB_TOKEN": "ghp_test"}):
            body = self.call(handler).json()
        self.assertEqual(handler.requests[0].headers["authorization"], "Bearer ghp_test")
        self.assertNotIn("ghp_test", str(body))


class ItemTests(Base):
    def test_items_are_verified_signed_unapproved_and_worded_as_activity(self) -> None:
        response = self.call(Recorder())
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["login"], "Test-User")
        items = body["evidence"]
        self.assertTrue(items)
        for raw in items:
            self.assertEqual((raw["sourceType"], raw["trustLevel"], raw["userApproved"]), ("github", "verified", False))
            self.assertEqual(raw["sourceRef"], "https://github.com/Test-User")
            self.assertTrue(evidence_signature_valid(EvidenceItem(**raw)))
            self.assertIn("confirmed by BRIDGE", raw["claim"])
            text = (raw["claim"] + " " + raw["quote"]).lower()
            for word in FORBIDDEN:
                self.assertNotIn(word, text)
        claims = [i["claim"] for i in items]
        self.assertIn("Public GitHub repositories in Python (activity confirmed by BRIDGE)", claims)
        self.assertNotIn("Rust", " ".join(claims))  # forks ignored

    def test_quotes_are_factual_api_data(self) -> None:
        items = github_evidence.build_items("u", REPOS, date(2026, 11, 19))
        quotes = {i.category + ":" + i.quote for i in items}
        self.assertEqual(quotes, {
            "project:3 public repositories that are not forks",
            "skill:Python: 2 public repositories, latest push 2026-10-02",
            "skill:TypeScript: 1 public repository, latest push 2026-06-01",
            "project:2 public repositories pushed since 2025-11-19",
            "achievement:5 stars across public repositories",
        })

    def test_no_public_repositories_gives_no_items(self) -> None:
        handler = Recorder(routes={"/users/Test-User": USER, "/users/Test-User/repos": []})
        self.assertEqual(self.call(handler).json()["evidence"], [])

    def test_items_score_through_existing_pipeline(self) -> None:
        # The signed item is accepted by /api/score's signature check unchanged.
        item = EvidenceItem(**self.call(Recorder()).json()["evidence"][1])
        from services.readiness_v1 import countable_evidence
        approved = item.model_copy(update={"userApproved": True})
        self.assertTrue(evidence_signature_valid(approved))
        # readiness-v2: alone it is a suggestion, not credit; backing a CV claim it counts.
        self.assertEqual(countable_evidence([approved]), [])
        cv = EvidenceItem(id="cv-1", claim="Python scripting", category="skill", sourceType="cv",
                          sourceRef="cv.pdf", quote="Python scripting for data cleaning",
                          trustLevel="claimed", userApproved=True)
        self.assertEqual(countable_evidence([cv, approved]), [cv, approved])


class ErrorTests(Base):
    def test_unknown_user_404(self) -> None:
        response = self.call(Recorder(routes={}))
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {"detail": "No public GitHub account with that username was found."})

    def test_redirect_is_not_followed(self) -> None:
        handler = Recorder(status=301, headers={"location": "https://evil.example/x"})
        self.assertEqual(self.call(handler).status_code, 404)
        self.assertEqual(len(handler.requests), 1)

    def test_rate_limits(self) -> None:
        for status, headers in ((403, {"x-ratelimit-remaining": "0"}), (429, {"retry-after": "30"})):
            response = self.call(Recorder(status=status, headers=headers))
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.json(), {"detail": "GitHub is limiting requests right now. Please try again later."})
        self.assertEqual(response.headers["retry-after"], "30")

    def test_timeout_and_failures(self) -> None:
        cases = [
            (Recorder(exc=httpx.ReadTimeout("slow")), 504),
            (Recorder(exc=httpx.ConnectError("down")), 502),
            (Recorder(status=500), 502),
            (Recorder(routes={"/users/Test-User": USER, "/users/Test-User/repos": {"not": "a list"}}), 502),
        ]
        for handler, status in cases:
            response = self.call(handler)
            self.assertEqual(response.status_code, status)
            self.assertNotIn("Test-User", response.text)

    def test_missing_signing_key_is_503(self) -> None:
        with patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "false"}):
            handler = Recorder()
            self.assertEqual(self.call(handler).status_code, 503)
            self.assertEqual(handler.requests, [])

    def test_endpoint_is_rate_limited(self) -> None:
        self.assertIn("/api/evidence/github", usage.AI_PATHS)
        with patch.dict(os.environ, {"BRIDGE_RATE_PER_MINUTE": "1"}):
            self.assertEqual(self.call(Recorder()).status_code, 200)
            self.assertEqual(self.call(Recorder()).status_code, 429)


if __name__ == "__main__":
    unittest.main()
