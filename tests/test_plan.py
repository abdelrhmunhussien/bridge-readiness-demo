"""Adaptive plan, mentor-only reviews and review links. Synthetic data only."""

import os
import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from data import tracks as tracks_data
from data.requirement_sets import Criterion, RequirementSet
from routes import analyze_readiness as app_module
from services import auth, plan as plan_service
from services.auth import CurrentUser
from services.evidence_signing import evidence_signature_valid, sign_evidence

from test_tracks import sub_skill, track

STEPS = [sub_skill(id="basics", level="beginner"), sub_skill(id="practice", level="intermediate"),
         sub_skill(id="capstone", level="advanced")]


class Base(unittest.TestCase):
    def setUp(self) -> None:
        for p in (patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "true", "SUPABASE_URL": "https://x.supabase.co"}),
                  patch.object(tracks_data, "TRACKS", [track("rest-apis", subSkills=STEPS)])):
            p.start(); self.addCleanup(p.stop)
        os.environ.pop("EVIDENCE_SIGNING_KEY", None)
        self.client = TestClient(app_module.app)

    def review(self, role="mentor", **body):
        payload = {"skill": "rest-apis", "subSkillId": "basics", "artifactUrl": "https://example.org/repo",
                   "rubric": [True, True, True]}
        payload.update(body)
        with patch.object(auth, "verify_token", return_value=CurrentUser(user_id="m1", role=role)):
            return self.client.post("/api/mentor-review", json=payload, headers={"Authorization": "Bearer t"})


class MentorReviewTests(Base):
    def test_mentor_pass_returns_signed_demonstrated_item(self) -> None:
        body = self.review().json()
        self.assertTrue(body["passed"])
        item = body["item"]
        self.assertEqual((item["sourceType"], item["trustLevel"], item["sourceRef"], item["userApproved"]),
                         ("project_review", "demonstrated", "track:rest-apis/basics", False))
        from models.evidence import EvidenceItem
        self.assertTrue(evidence_signature_valid(EvidenceItem(**item)))

    def test_any_failed_rubric_line_means_no_evidence(self) -> None:
        self.assertEqual(self.review(rubric=[True, False, True]).json(), {"passed": False, "item": None})

    def test_only_mentors_can_review(self) -> None:
        for role in ("learner", "company"):
            self.assertEqual(self.review(role=role).status_code, 403)
        self.assertEqual(self.client.post("/api/mentor-review", json={}).status_code, 401)

    def test_bad_requests(self) -> None:
        self.assertEqual(self.review(subSkillId="nope").status_code, 404)
        self.assertEqual(self.review(rubric=[True]).status_code, 422)
        self.assertEqual(self.review(artifactUrl="http://example.org/repo").status_code, 422)


def reviewed(sub_id: str, approved: bool = True):
    from models.evidence import EvidenceItem
    return sign_evidence(EvidenceItem(
        id=f"review-{sub_id}", claim="Completed", category="project", sourceType="project_review",
        sourceRef=f"track:rest-apis/{sub_id}", quote="Project met every rubric check", trustLevel="demonstrated",
    )).model_copy(update={"userApproved": approved})


class PlanTests(Base):
    def plan(self, best=None, evidence=()):
        payload = {"criteria": [{"criterionId": "c1", "skills": ["rest-apis"], "bestTrustLevel": best}],
                   "evidence": [item.model_dump() for item in evidence]}
        return self.client.post("/api/plan", json=payload)

    def statuses(self, response):
        return [step["status"] for step in response.json()["plans"][0]["steps"]]

    def test_new_learner_starts_at_the_first_step(self) -> None:
        self.assertEqual(self.statuses(self.plan()), ["next", "later", "later"])

    def test_verified_skill_skips_the_beginner_step(self) -> None:
        self.assertEqual(self.statuses(self.plan(best="verified")), ["skipped", "next", "later"])

    def test_reviewed_steps_are_done_and_the_next_one_unlocks(self) -> None:
        self.assertEqual(self.statuses(self.plan(evidence=[reviewed("basics")])), ["done", "next", "later"])
        response = self.plan(evidence=[reviewed("basics"), reviewed("practice"), reviewed("capstone")])
        self.assertEqual(self.statuses(response), ["done", "done", "done"])
        self.assertTrue(response.json()["plans"][0]["complete"])

    def test_unapproved_or_forged_reviews_do_not_count(self) -> None:
        self.assertEqual(self.statuses(self.plan(evidence=[reviewed("basics", approved=False)])), ["next", "later", "later"])
        forged = reviewed("basics").model_copy(update={"signature": "0" * 64})
        self.assertEqual(self.plan(evidence=[forged]).status_code, 422)

    def test_criterion_without_a_track_has_no_plan(self) -> None:
        payload = {"criteria": [{"criterionId": "c2", "skills": ["unknown"], "bestTrustLevel": None}], "evidence": []}
        self.assertEqual(self.client.post("/api/plan", json=payload).json(), {"plans": []})


class ReviewLinkTests(Base):
    def test_reviews_link_to_criteria_with_the_skill(self) -> None:
        rs = RequirementSet(role_id="r", version=1, changed_on=date(2026, 11, 1), change_note="t", criteria=[
            Criterion(id="apis", label="APIs", weight=1, skills=["rest-apis"]),
            Criterion(id="git", label="Git", weight=1, skills=["git"]),
            Criterion(id="na", label="N/A", weight=1, skills=["rest-apis"], not_applicable=True),
        ])
        links = plan_service.review_links(rs, [reviewed("basics"), reviewed("practice", approved=False)])
        self.assertEqual([(link.criterionId, link.evidenceId) for link in links], [("apis", "review-basics")])
        self.assertTrue(all(link.signature for link in links))


if __name__ == "__main__":
    unittest.main()
