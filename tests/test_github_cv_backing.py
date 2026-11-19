"""readiness-v2: a github item counts only when it backs an approved CV/manual claim.

The rule reuses the missing-from-cv-v1 matcher, so the "missing from CV" screen and
/api/score must agree for the same evidence. Synthetic data only, no AI, no network.
Run from the repo root: python -m unittest discover -s tests -v
"""

import dataclasses
import os
import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from models.evidence import CriterionLink, EvidenceItem
from routes import analyze_readiness as app_module
from routes import day1
from services import store as store_module
from services import usage
from services.evidence_signing import sign_evidence, sign_link
from test_shares import Base as ShareBase, LEARNER, auth


ROLE_ID = "fixture-backend-intern"
ENV = {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123", "BRIDGE_DEV_FIXTURES": "true"}


def item(item_id, source, claim, quote=None, category="skill", approved=True) -> EvidenceItem:
    signed = sign_evidence(EvidenceItem(
        id=item_id, claim=claim, category=category, sourceType=source, sourceRef="ref",
        quote=quote or claim, trustLevel="claimed",
    ))
    return signed.model_copy(update={"userApproved": approved})


def gh_python(approved=True) -> EvidenceItem:
    return item("gh-py", "github", "Public GitHub repositories in Python (activity confirmed by BRIDGE)",
                "Python: 2 public repositories, latest push 2026-10-02", approved=approved)


def link(criterion_id, evidence_id, quote) -> CriterionLink:
    return sign_link(CriterionLink(criterionId=criterion_id, evidenceId=evidence_id, quote=quote), ROLE_ID, 1)


# Items are built inside tests: signing needs the test key from setUp.
def cv_api() -> EvidenceItem:
    return item("cv-api", "cv", "Built a REST API with FastAPI", category="project")


def cv_python() -> EvidenceItem:
    return item("cv-py", "cv", "Python scripting", "Skills: Python, Git")


def manual_python() -> EvidenceItem:
    return item("man-py", "manual", "Python for data cleaning", "Python for data cleaning")


class Base(unittest.TestCase):
    def setUp(self) -> None:
        patcher = patch.dict(os.environ, ENV, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        clock = patch.object(day1, "current_date", return_value=date(2026, 11, 17))
        clock.start()
        self.addCleanup(clock.stop)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def score(self, evidence, links) -> dict:
        response = self.client.post("/api/score", json={
            "roleId": ROLE_ID, "profile": {"targetRoleFamily": "backend"},
            "evidence": [e.model_dump() for e in evidence], "links": [l.model_dump() for l in links],
            "whatIf": [],
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["views"]

    def screen(self, evidence) -> dict:
        response = self.client.post("/api/evidence/missing-from-cv",
                                    json={"evidence": [e.model_dump() for e in evidence]})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    @staticmethod
    def criterion(views, criterion_id) -> dict:
        return next(c for c in views["criteria"] if c["criterionId"] == criterion_id)


class ScoreTests(Base):
    def test_unmatched_github_item_gives_no_credit(self) -> None:
        links = [link("python", "gh-py", "Python: 2 public repositories")]
        views = self.score([cv_api(), gh_python()], links)
        python = self.criterion(views, "python")
        self.assertEqual((python["credit"], python["bestTrustLevel"], python["evidenceIds"]), (0.0, None, []))
        self.assertEqual(python["status"], "missing")
        # Exactly as if the GitHub item were not there at all.
        self.assertEqual(views, self.score([cv_api()], []))

    def test_matched_github_item_gives_verified_credit_to_its_linked_criterion(self) -> None:
        links = [link("python", "gh-py", "Python: 2 public repositories")]
        for cv in (cv_python(), manual_python()):
            with self.subTest(source=cv.sourceType):
                views = self.score([cv, gh_python()], links)
                python = self.criterion(views, "python")
                self.assertEqual((python["credit"], python["bestTrustLevel"], python["evidenceIds"]),
                                 (0.75, "verified", ["gh-py"]))
                self.assertEqual(python["status"], "met")
                # Credit goes only where the GitHub item is linked; the CV item itself is not linked.
                others = [c for c in views["criteria"] if c["criterionId"] != "python"]
                self.assertTrue(all(c["credit"] == 0 for c in others))

    def test_unapproved_cv_claim_does_not_make_github_count(self) -> None:
        unapproved = cv_python().model_copy(update={"userApproved": False})
        links = [link("python", "gh-py", "Python: 2 public repositories")]
        self.assertEqual(self.criterion(self.score([unapproved, gh_python()], links), "python")["credit"], 0.0)

    def test_other_sources_are_unaffected(self) -> None:
        # recorded_answer and project_review still count on their own, with no CV claim.
        for source in ("recorded_answer", "project_review"):
            with self.subTest(source=source):
                demo = item("demo-1", source, "Explained a REST API design", "Explained a REST API design choice")
                views = self.score([demo], [link("rest-apis", "demo-1", "REST API design")])
                self.assertEqual(self.criterion(views, "rest-apis")["credit"], 1.0)


class ScreenAndScoreAgreeTests(Base):
    """For every approved github item: listed in some claim's backedBy on the screen
    if and only if its link earns credit in /api/score."""

    @staticmethod
    def cases() -> dict:
        return {
            "tag match": [cv_python(), gh_python()],
            "no cv claim": [cv_api(), gh_python()],
            "category mismatch": [item("cv-exp", "cv", "Python internship", "Python intern 2025", category="experience"),
                                  gh_python()],
            "text match": [item("cv-proj", "cv", "Clinic booking system", "Clinic booking system for an NGO",
                                category="project"),
                           item("gh-py", "github", "Repository someone/clinic-booking-system exists",
                                "clinic booking system public repository", category="project")],
            "years disagree": [item("cv-edu", "cv", "Computer engineering degree Cairo University",
                                    "Computer engineering Cairo University 2027", category="education"),
                               item("gh-py", "github", "Computer engineering Cairo University",
                                    "Computer engineering Cairo University 2026", category="education")],
            "unapproved github": [cv_python(), gh_python(approved=False)],
        }
    EXPECTED_COUNTS = {"tag match": True, "no cv claim": False, "category mismatch": False,
                       "text match": True, "years disagree": False, "unapproved github": False}

    def test_screen_and_score_agree(self) -> None:
        links = [link("python", "gh-py", "public repositories")]
        for name, evidence in self.cases().items():
            with self.subTest(case=name):
                screen = self.screen(evidence)
                backed = {b["evidenceId"] for claim in screen["claims"] for b in claim["backedBy"]}
                suggested = {s["evidenceId"] for s in screen["suggestions"]}
                credited = "gh-py" in self.criterion(self.score(evidence, links), "python")["evidenceIds"]
                approved = next(e for e in evidence if e.id == "gh-py").userApproved
                self.assertEqual(credited, approved and "gh-py" in backed)
                self.assertEqual(credited, self.EXPECTED_COUNTS[name])
                if not credited and approved:
                    # Either an "Add this to your CV." suggestion or a disagreement; never credit.
                    in_disagreement = any(d["otherEvidenceId"] == "gh-py" for d in screen["disagreements"])
                    self.assertTrue("gh-py" in suggested or in_disagreement)


class SavedPacketTests(ShareBase):
    def test_packet_keeps_the_cv_claim_a_github_item_backs(self) -> None:
        gh = gh_python()
        payload = {"roleId": ROLE_ID, "profile": {},
                   "evidence": [e.model_dump() for e in (cv_python(), gh)],
                   "links": [link("python", "gh-py", "Python: 2 public repositories").model_dump()]}
        response = self.client.post("/api/analyses", json=payload, headers=auth(LEARNER))
        self.assertEqual(response.status_code, 201, response.text)
        saved = response.json()
        self.assertEqual([e["id"] for e in saved["evidence"]], ["cv-py", "gh-py"])
        # Scored again from the packet alone, the GitHub credit is still there.
        replay = self.client.post("/api/score", json={"roleId": ROLE_ID, "profile": {},
                                                      "evidence": saved["evidence"], "links": saved["links"],
                                                      "whatIf": []})
        self.assertEqual(replay.json()["views"], saved["views"])
        python = next(c for c in saved["views"]["criteria"] if c["criterionId"] == "python")
        self.assertEqual(python["credit"], 0.75)

    def test_analysis_saved_under_v1_rules_still_reads_back(self) -> None:
        saved = self.save()
        self.assertEqual(saved["ruleVersions"], {"readiness": "readiness-v2", "fit": "fit-v2",
                                                 "eligibility": "eligibility-v2", "requirementSet": 1})
        v1 = {"readiness": "readiness-v1", "fit": "fit-v1", "eligibility": "eligibility-v1"}
        record = self.store._analyses[saved["id"]]
        old = dataclasses.replace(record[1], rule_versions=record[1].rule_versions | v1)
        self.store._analyses[saved["id"]] = (record[0], old)
        response = self.client.get(f"/api/analyses/{saved['id']}", headers=auth(LEARNER))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["ruleVersions"], v1 | {"requirementSet": 1})
        self.assertEqual(response.json()["views"], saved["views"])


if __name__ == "__main__":
    unittest.main()
