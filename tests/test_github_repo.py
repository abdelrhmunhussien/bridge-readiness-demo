"""POST /api/evidence/github-repo. httpx is mocked with MockTransport: no test reaches the network.

Made-up repository and account names only.
"""

import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from models.evidence import EvidenceItem
from routes import analyze_readiness as app_module
from services import github_evidence, usage
from services.evidence_signing import evidence_signature_valid

URL = "https://github.com/test-owner/demo-api"
BASE = "/repos/test-owner/demo-api"
REPO = {"full_name": "test-owner/demo-api", "private": False, "fork": False, "pushed_at": "2026-10-02T10:00:00Z"}
LANGUAGES = {"Python": 7200, "Shell": 2000, "Dockerfile": 800}
ROOT = [
    {"name": "README.md", "type": "file"}, {"name": "tests", "type": "dir"},
    {"name": ".github", "type": "dir"}, {"name": "app.py", "type": "file"},
]
WORKFLOWS = [{"name": "ci.yml", "type": "file"}, {"name": "lint.yaml", "type": "file"},
             {"name": "notes.txt", "type": "file"}]
CONTRIBUTORS = [{"login": "Test-Owner", "contributions": 42}, {"login": "helper-bot", "contributions": 3}]
FORBIDDEN = ("master", "expert", "proficien", "fluent", "advanced", "wrote", "built", "author", "skilled",
             "certified", "quality code", "well-written", "tests pass ")


def routes(**overrides):
    data = {BASE: REPO, f"{BASE}/languages": LANGUAGES, f"{BASE}/contents/": ROOT,
            f"{BASE}/contents/.github/workflows": WORKFLOWS, f"{BASE}/contributors": CONTRIBUTORS}
    data.update(overrides)
    return {path: value for path, value in data.items() if value is not None}


class Recorder:
    """A MockTransport handler that records every request it sees."""

    def __init__(self, routes_=None, status=200, headers=None, exc=None):
        self.requests: list[httpx.Request] = []
        self.routes = routes_ if routes_ is not None else routes()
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

    def call(self, handler, url=URL, **extra):
        payload = {"repoUrl": url, "username": "Test-Owner", **extra}
        payload = {k: v for k, v in payload.items() if v is not None}
        with patch.object(github_evidence, "TRANSPORT", httpx.MockTransport(handler)):
            return self.client.post("/api/evidence/github-repo", json=payload)


class LinkTests(Base):
    def test_bad_links_rejected_before_any_request(self) -> None:
        for bad in ("", "github.com/test-owner/demo-api", "http://github.com/test-owner/demo-api",
                    "https://www.github.com/test-owner/demo-api", "https://gist.github.com/test-owner/demo-api",
                    "https://github.com.evil.example/test-owner/demo-api", "https://github.com:443/test-owner/demo-api",
                    "https://user@github.com/test-owner/demo-api", "https://github.com/test-owner",
                    "https://github.com/test-owner/demo-api/tree/main", "https://github.com/test-owner/demo-api.git",
                    "https://github.com/test-owner/demo-api?tab=readme", "https://github.com/test-owner/demo-api#x",
                    "https://github.com/-owner/demo-api", "https://github.com/test-owner/..",
                    "https://github.com/test-owner/demo api", "https://github.com/test-owner/demo-api//",
                    "https://api.github.com/repos/test-owner/demo-api"):
            handler = Recorder()
            response = self.call(handler, bad)
            self.assertEqual(response.status_code, 422, bad)
            self.assertEqual(response.json(), {"detail": "Enter a public GitHub repository link like "
                                                         "https://github.com/owner/repo."})
            self.assertEqual(handler.requests, [], bad)

    def test_accepted_links(self) -> None:
        for good in (URL, URL + "/", "  " + URL + "  ", "https://github.com/a/b.c_d-e"):
            self.assertIsNotNone(github_evidence.parse_repo_url(good), good)

    def test_bad_username_rejected_before_any_request(self) -> None:
        handler = Recorder()
        response = self.call(handler, username="@someone")
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json(), {"detail": "Enter a valid GitHub username."})
        self.assertEqual(handler.requests, [])

    def test_missing_username_rejected_before_any_request(self) -> None:
        for extra in ({"username": None}, {"username": ""}, {"username": "   "}):
            handler = Recorder()
            response = self.call(handler, **extra)
            self.assertEqual((response.status_code, response.json()),
                             (422, {"detail": "Enter your GitHub username."}), extra)
            self.assertEqual(handler.requests, [])

    def test_no_fallback_to_the_owner(self) -> None:
        # The owner has commits, but the learner's account does not: nothing is issued.
        body = self.call(Recorder(), username="learner-account").json()
        self.assertEqual((body["account"], body["evidence"]), ("learner-account", []))

    def test_only_fixed_api_paths_on_api_github_com(self) -> None:
        handler = Recorder()
        self.assertEqual(self.call(handler).status_code, 200)
        self.assertEqual({r.url.host for r in handler.requests}, {"api.github.com"})
        self.assertEqual({r.url.scheme for r in handler.requests}, {"https"})
        self.assertEqual([r.url.path for r in handler.requests], [
            BASE, f"{BASE}/languages", f"{BASE}/contents/", f"{BASE}/contents/.github/workflows",
            f"{BASE}/contributors",
        ])
        self.assertNotIn("authorization", handler.requests[0].headers)

    def test_workflows_not_fetched_without_github_folder(self) -> None:
        handler = Recorder(routes(**{f"{BASE}/contents/": ROOT[:2]}))
        self.assertEqual(self.call(handler).status_code, 200)
        self.assertNotIn(f"{BASE}/contents/.github/workflows", [r.url.path for r in handler.requests])

    def test_token_is_sent_when_set_and_never_returned(self) -> None:
        handler = Recorder()
        with patch.dict(os.environ, {"GITHUB_TOKEN": "ghp_test"}):
            body = self.call(handler).text
        self.assertEqual(handler.requests[0].headers["authorization"], "Bearer ghp_test")
        self.assertNotIn("ghp_test", body)


class ItemTests(Base):
    def test_items_are_verified_signed_unapproved_and_honestly_worded(self) -> None:
        response = self.call(Recorder())
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual((body["repo"], body["account"], body["notes"]), ("test-owner/demo-api", "Test-Owner", []))
        items = body["evidence"]
        for raw in items:
            self.assertEqual((raw["sourceType"], raw["trustLevel"], raw["userApproved"]), ("github", "verified", False))
            self.assertEqual(raw["sourceRef"], "https://github.com/test-owner/demo-api")
            self.assertTrue(evidence_signature_valid(EvidenceItem(**raw)))
            self.assertIn("confirmed by BRIDGE", raw["claim"])
            text = (raw["claim"] + " " + raw["quote"]).lower()
            for word in FORBIDDEN:
                self.assertNotIn(word, text)
        self.assertEqual({(i["category"], i["claim"], i["quote"]) for i in items}, {
            ("project", "Public GitHub repository test-owner/demo-api exists and is not a fork (confirmed by BRIDGE)",
             "test-owner/demo-api is public and not a fork; last push 2026-10-02"),
            ("skill", "Repository test-owner/demo-api uses Python (language data confirmed by BRIDGE)",
             "Python: 72% of the repository's code by size"),
            ("skill", "Repository test-owner/demo-api uses Shell (language data confirmed by BRIDGE)",
             "Shell: 20% of the repository's code by size"),
            ("project", "Repository test-owner/demo-api contains tests (presence confirmed by BRIDGE, "
                        "not that tests pass)", "tests folder at the repository root"),
            ("project", "Repository test-owner/demo-api has CI workflow files (presence confirmed by BRIDGE, "
                        "not that they run or pass)", "2 workflow files in .github/workflows"),
            ("project", "Repository test-owner/demo-api has a README (presence confirmed by BRIDGE, not its quality)",
             "README.md at the repository root"),
            ("project", "GitHub attributes commits in test-owner/demo-api to account Test-Owner "
                        "(count confirmed by BRIDGE)", "Test-Owner: 42 commits in GitHub's contributor list"),
        })

    def test_missing_facts_produce_no_items(self) -> None:
        bare = routes(**{f"{BASE}/contents/": [{"name": "main.go", "type": "file"}], f"{BASE}/languages": {}})
        claims = " ".join(i["claim"] for i in self.call(Recorder(bare)).json()["evidence"])
        for absent in ("tests", "CI", "README", "uses"):
            self.assertNotIn(absent, claims)

    def test_root_test_files_count(self) -> None:
        root = [{"name": "test_app.py", "type": "file"}, {"name": "util.test.ts", "type": "file"},
                {"name": "testing.md", "type": "file"}]
        items = self.call(Recorder(routes(**{f"{BASE}/contents/": root}))).json()["evidence"]
        self.assertIn("2 test files at the repository root", [i["quote"] for i in items])

    def test_fork_gives_only_a_note(self) -> None:
        body = self.call(Recorder(routes(**{BASE: {**REPO, "fork": True}}))).json()
        self.assertEqual(body["evidence"], [])
        self.assertEqual(body["notes"], [{"code": "fork", "message": "This repository is a fork, so it is not "
                                                                     "counted as this account's own work."}])

    def test_username_not_among_contributors_is_flagged_with_no_items(self) -> None:
        body = self.call(Recorder(), username="someone-else").json()
        self.assertEqual(body["evidence"], [])
        self.assertEqual(body["notes"], [{"code": "no_commits_by_account",
                                          "message": "This account has no commits in this repository."}])

    def test_username_among_contributors_is_matched_case_insensitively(self) -> None:
        body = self.call(Recorder(), username="HELPER-BOT").json()
        self.assertEqual(body["account"], "helper-bot")
        self.assertIn("helper-bot: 3 commits in GitHub's contributor list", [i["quote"] for i in body["evidence"]])

    def test_empty_repository(self) -> None:
        handler = Recorder(routes(**{f"{BASE}/contents/": None}))
        body = self.call(handler).json()
        self.assertEqual(body["evidence"], [])
        self.assertEqual([n["code"] for n in body["notes"]], ["empty_repository"])

    def test_items_count_through_existing_pipeline(self) -> None:
        item = EvidenceItem(**self.call(Recorder()).json()["evidence"][2])
        from services.missing_from_cv import skill_tags
        from services.readiness_v1 import countable_evidence
        approved = item.model_copy(update={"userApproved": True})
        # readiness-v2: alone it is a suggestion, not credit; backing a CV claim it counts.
        self.assertEqual(countable_evidence([approved]), [])
        tag = sorted(skill_tags(approved))[0]
        cv = EvidenceItem(id="cv-1", claim=f"Uses {tag}", category="skill", sourceType="cv",
                          sourceRef="cv.pdf", quote=f"Experience with {tag}",
                          trustLevel="claimed", userApproved=True)
        self.assertEqual(countable_evidence([cv, approved]), [cv, approved])


class ErrorTests(Base):
    NOT_FOUND = {"detail": "No public GitHub repository was found at that link."}

    def test_unknown_repo_404(self) -> None:
        response = self.call(Recorder({}))
        self.assertEqual((response.status_code, response.json()), (404, self.NOT_FOUND))

    def test_private_repo_is_not_found_even_with_token(self) -> None:
        handler = Recorder(routes(**{BASE: {**REPO, "private": True}}))
        with patch.dict(os.environ, {"GITHUB_TOKEN": "ghp_test"}):
            response = self.call(handler)
        self.assertEqual((response.status_code, response.json()), (404, self.NOT_FOUND))
        self.assertEqual(len(handler.requests), 1)

    def test_redirect_is_not_followed(self) -> None:
        handler = Recorder(status=301, headers={"location": "https://evil.example/x"})
        self.assertEqual(self.call(handler).status_code, 404)
        self.assertEqual(len(handler.requests), 1)

    def test_rate_limits_timeouts_and_failures(self) -> None:
        cases = [
            (Recorder(status=403, headers={"retry-after": "30"}), 503),
            (Recorder(exc=httpx.ReadTimeout("slow")), 504),
            (Recorder(exc=httpx.ConnectError("down")), 502),
            (Recorder(status=500), 502),
            (Recorder(routes(**{BASE: ["not", "a", "dict"]})), 502),
            (Recorder(routes(**{BASE: {**REPO, "full_name": "../../x"}})), 502),
        ]
        for handler, status in cases:
            response = self.call(handler)
            self.assertEqual(response.status_code, status)
            self.assertNotIn("demo-api", response.text)

    def test_missing_signing_key_is_503_without_requests(self) -> None:
        with patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "false"}):
            handler = Recorder()
            self.assertEqual(self.call(handler).status_code, 503)
            self.assertEqual(handler.requests, [])

    def test_endpoint_is_rate_limited(self) -> None:
        self.assertIn("/api/evidence/github-repo", usage.AI_PATHS)
        with patch.dict(os.environ, {"BRIDGE_RATE_PER_MINUTE": "1"}):
            self.assertEqual(self.call(Recorder()).status_code, 200)
            self.assertEqual(self.call(Recorder()).status_code, 429)


if __name__ == "__main__":
    unittest.main()
