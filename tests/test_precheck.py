"""POST /api/plan/precheck. Synthetic tracks and made-up repositories; httpx is mocked."""

import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from data import tracks as tracks_data
from models.precheck import PrecheckResponse
from routes import analyze_readiness as app_module
from services import github_evidence, usage
from services.precheck import run_precheck

from test_github_repo import BASE, REPO, URL, Recorder, routes
from test_tracks import sub_skill, track

RUBRIC = [
    "README explains how to run the project.",
    "Has unit tests for the endpoints.",
    "Clean architecture with tests separated from handlers.",
    "Correct status codes.",
    "CI workflow runs on every push.",
]
STEPS = [
    sub_skill(id="basics", project={"briefEn": "Build it.", "briefAr": "ابنه.", "artifact": "repo",
                                    "rubric": RUBRIC, "estimatedHours": 6}),
    sub_skill(id="write-up", project={"briefEn": "Write it.", "briefAr": "اكتبه.", "artifact": "write-up",
                                      "rubric": ["a", "b", "c"], "estimatedHours": 2}),
]
BARE_ROOT = [{"name": "main.py", "type": "file"}]


class Base(unittest.TestCase):
    def setUp(self) -> None:
        for p in (patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "true"}),
                  patch.object(tracks_data, "TRACKS", [track("rest-apis", subSkills=STEPS)])):
            p.start(); self.addCleanup(p.stop)
        os.environ.pop("GITHUB_TOKEN", None)
        usage.reset_usage(); self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)

    def call(self, handler=None, **body):
        payload = {"skill": "rest-apis", "subSkillId": "basics", "repoUrl": URL, "username": "Test-Owner",
                   "note": "Please look at the handlers first."}
        payload.update(body)
        payload = {k: v for k, v in payload.items() if v is not None}
        with patch.object(github_evidence, "TRANSPORT", httpx.MockTransport(handler or Recorder())):
            return self.client.post("/api/plan/precheck", json=payload)

    @staticmethod
    def statuses(body):
        return {c["id"]: c["status"] for c in body["checks"]}


class PrecheckTests(Base):
    def test_full_repository(self) -> None:
        response = self.call()
        self.assertEqual(response.status_code, 200)
        body = response.json()
        PrecheckResponse(**body)  # stable model round-trips
        self.assertEqual((body["repo"], body["skill"], body["subSkillId"], body["ruleVersion"]),
                         ("test-owner/demo-api", "rest-apis", "basics", "precheck-v1"))
        self.assertEqual(self.statuses(body), {
            "repo-not-fork": "pass", "repo-not-empty": "pass", "repo-account-commits": "pass",
            "rubric-1": "needs_human", "rubric-2": "needs_human", "rubric-3": "needs_human",
            "rubric-4": "needs_human", "rubric-5": "needs_human",
        })
        self.assertTrue(body["readyForMentor"])
        self.assertEqual([c["label"] for c in body["checks"] if c["kind"] == "rubric"], RUBRIC)

    def test_code_never_passes_a_rubric_line(self) -> None:
        for handler in (Recorder(), Recorder(routes(**{f"{BASE}/contents/": BARE_ROOT}))):
            body = self.call(handler).json()
            self.assertNotIn("pass", [c["status"] for c in body["checks"] if c["kind"] == "rubric"])

    def test_missing_facts_fail_their_lines_but_judgement_stays_human(self) -> None:
        body = self.call(Recorder(routes(**{f"{BASE}/contents/": BARE_ROOT}))).json()
        statuses = self.statuses(body)
        self.assertEqual((statuses["rubric-1"], statuses["rubric-2"], statuses["rubric-5"]), ("fail",) * 3)
        self.assertEqual(statuses["rubric-3"], "needs_human")  # judgement line, even with no tests
        reason = next(c["reason"] for c in body["checks"] if c["id"] == "rubric-3")
        self.assertIn("No tests folder or test files", reason)
        self.assertEqual(statuses["rubric-4"], "needs_human")
        self.assertFalse(body["readyForMentor"])

    def test_presence_reasons_never_claim_tests_pass(self) -> None:
        reasons = " ".join(c["reason"] for c in self.call().json()["checks"]).lower()
        self.assertIn("does not run them", reasons)
        for word in ("tests pass", "passing tests", "high quality", "wrote", "built", "author"):
            self.assertNotIn(word, reasons)

    def test_account_without_commits_fails_and_blocks(self) -> None:
        body = self.call(username="someone-else").json()
        check = next(c for c in body["checks"] if c["id"] == "repo-account-commits")
        self.assertEqual((check["status"], check["reason"]),
                         ("fail", "This account has no commits in this repository."))
        self.assertFalse(body["readyForMentor"])

    def test_account_commits_is_pass_or_fail_only(self) -> None:
        for username, status in (("Test-Owner", "pass"), ("someone-else", "fail")):
            self.assertEqual(self.statuses(self.call(username=username).json())["repo-account-commits"], status)

    def test_fork_and_empty_fail(self) -> None:
        body = self.call(Recorder(routes(**{BASE: {**REPO, "fork": True}}))).json()
        self.assertEqual(self.statuses(body)["repo-not-fork"], "fail")
        body = self.call(Recorder(routes(**{f"{BASE}/contents/": None}))).json()
        self.assertEqual(self.statuses(body)["repo-not-empty"], "fail")
        self.assertFalse(body["readyForMentor"])

    def test_creates_no_evidence_and_never_echoes_the_note(self) -> None:
        response = self.call()
        for key in ("evidence", "item", "trustLevel", "signature", "score"):
            self.assertNotIn(f'"{key}"', response.text)
        self.assertNotIn("handlers first", response.text)

    def test_service_is_deterministic(self) -> None:
        facts = github_evidence.facts_from_api(REPO, {}, BARE_ROOT, None, [], "test-owner")
        self.assertEqual(run_precheck(facts, RUBRIC), run_precheck(facts, RUBRIC))


class PrecheckErrorTests(Base):
    def test_unknown_step_and_non_repo_projects_make_no_request(self) -> None:
        for body, status, detail in (
            ({"skill": "missing"}, 404, "Unknown track step."),
            ({"subSkillId": "nope"}, 404, "Unknown track step."),
            ({"subSkillId": "write-up"}, 422, "This project does not take a repository link."),
            ({"repoUrl": "https://gitlab.com/test-owner/demo-api"}, 422,
             "Enter a public GitHub repository link like https://github.com/owner/repo."),
            ({"username": "bad name"}, 422, "Enter a valid GitHub username."),
            ({"username": None}, 422, "Enter your GitHub username."),
            ({"username": " "}, 422, "Enter your GitHub username."),
        ):
            handler = Recorder()
            response = self.call(handler, **body)
            self.assertEqual((response.status_code, response.json()), (status, {"detail": detail}), body)
            self.assertEqual(handler.requests, [])

    def test_github_errors_use_repo_messages(self) -> None:
        response = self.call(Recorder({}))
        self.assertEqual((response.status_code, response.json()),
                         (404, {"detail": "No public GitHub repository was found at that link."}))
        self.assertEqual(self.call(Recorder(exc=httpx.ReadTimeout("slow"))).status_code, 504)

    def test_note_is_bounded(self) -> None:
        self.assertEqual(self.call(note="x" * 1001).status_code, 422)

    def test_endpoint_is_rate_limited(self) -> None:
        self.assertIn("/api/plan/precheck", usage.AI_PATHS)
        with patch.dict(os.environ, {"BRIDGE_RATE_PER_MINUTE": "1"}):
            self.assertEqual(self.call().status_code, 200)
            self.assertEqual(self.call().status_code, 429)


if __name__ == "__main__":
    unittest.main()
