"""Pilot badges (PROJECT_BRIEF.md "Trust layer contract", badge-rules-v2).

Synthetic fixtures only (tests/fixtures/dev_roles.py). Auth is mocked; no AI call exists.
"""

import json
from dataclasses import replace
import os
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient

from data.requirement_sets import Criterion
from models.evidence import CriterionLink, EvidenceItem
from routes import analyze_readiness as app_module
from routes import badges as badges_route
from services import auth, badges as badges_service, usage
from services.auth import CurrentUser, InvalidToken
from services.evidence_signing import SigningKeyError, sign_evidence, sign_link
from tests.fixtures import dev_roles

KEY = "test-signing-key-0123456789abcdef-0123"
ADMIN = "test-admin-secret-0123456789abcdef-0123"
ROLE = "fixture-backend-intern"
TODAY = date(2026, 11, 19)
USERS = {"tok-a": CurrentUser(user_id="learner-a", role="learner"),
         "tok-b": CurrentUser(user_id="learner-b", role="learner")}


def item(item_id, source, quote="Built a REST API with FastAPI", approved=True):
    category = "project" if source == "project_review" else "skill"
    signed = sign_evidence(EvidenceItem(id=item_id, claim=f"Synthetic {source} claim", category=category,
                                        sourceType=source, sourceRef="synthetic", quote=quote,
                                        trustLevel="claimed"))
    return signed.model_copy(update={"userApproved": approved})


def link(evidence_id, criterion="rest-apis", version=1):
    return sign_link(CriterionLink(criterionId=criterion, evidenceId=evidence_id, quote="REST API with FastAPI"),
                     ROLE, version)


def fake_verify(token):
    if token not in USERS:
        raise InvalidToken()
    return USERS[token]


class Base(unittest.TestCase):
    def setUp(self):
        env = {"EVIDENCE_SIGNING_KEY": KEY, "BRIDGE_DEV_FIXTURES": "true",
               "SUPABASE_URL": "https://x.supabase.co", "BRIDGE_ADMIN_SECRET": ADMIN}
        self.store = badges_service.InMemoryBadgeStore()
        self.today = TODAY
        for p in (patch.dict(os.environ, env, clear=True),
                  patch.object(auth, "verify_token", side_effect=fake_verify),
                  patch.object(badges_route, "current_date", side_effect=lambda: self.today)):
            p.start()
            self.addCleanup(p.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        app_module.app.dependency_overrides[badges_route.get_badge_store] = lambda: self.store
        self.addCleanup(app_module.app.dependency_overrides.clear)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def issue(self, evidence, links, token="tok-a", criterion="rest-apis", **extra):
        body = {"type": "skill_evidence", "roleId": ROLE, "criterionId": criterion,
                "evidence": [e.model_dump() for e in evidence], "links": [l.model_dump() for l in links]} | extra
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        return self.client.post("/api/badges/issue", json=body, headers=headers)

    def issued_badge(self):
        reviewed = item("review-1", "project_review")
        response = self.issue([reviewed], [link("review-1")])
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["issued"])
        return response.json()["badge"]

    def get(self, badge_id, token="tok-a"):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        return self.client.get(f"/api/badges/{badge_id}", headers=headers)


class IssueTests(Base):
    def test_demonstrated_evidence_earns_a_pilot_badge(self):
        badge = self.issued_badge()
        self.assertEqual((badge["pilot"], badge["type"], badge["status"], badge["visibility"]),
                         (True, "skill_evidence", "active", "private"))
        self.assertEqual(badge["scope"], {"roleId": ROLE, "roleTitle": "DEMO FIXTURE — Backend engineering intern",
                                          "company": "Demo Company (fixture)", "criterionId": "rest-apis",
                                          "criterionLabel": "Building REST APIs", "requirementVersion": 1})
        self.assertEqual(badge["evidenceIds"], ["review-1"])
        self.assertEqual(badge["evidence"][0]["trustLevel"], "demonstrated")
        self.assertEqual(badge["reviewer"], "BRIDGE mentor, against the track rubric")
        self.assertEqual(badge["rubricVersion"], "badge-rules-v2")
        self.assertEqual((badge["issuedOn"], badge["expiresOn"]), ("2026-11-19", "2027-11-19"))
        self.assertIn("Python programming", badge["notCovered"])
        self.assertNotIn("Building REST APIs", badge["notCovered"])
        self.assertIn("A hiring decision or prediction", badge["notCovered"])
        self.assertIsNone(badge["appeal"])
        self.assertNotIn("certified", json.dumps(badge).lower())
        self.assertNotIn("quote", badge["evidence"][0])

    def test_verified_and_interview_evidence_also_qualify(self):
        response = self.issue([item("recorded_answer-1", "recorded_answer")], [link("recorded_answer-1")]).json()
        self.assertTrue(response["issued"])
        # badge-rules-v2: a GitHub item qualifies only when it backs an approved CV claim.
        evidence = [item("cv-1", "cv"), item("github-1", "github")]
        response = self.issue(evidence, [link("github-1")]).json()
        self.assertTrue(response["issued"])
        self.assertEqual(response["badge"]["evidenceIds"], ["github-1"])
        self.assertEqual(response["badge"]["rubricVersion"], "badge-rules-v2")

    def test_signed_link_to_uncountable_github_item_earns_no_badge(self):
        # A link signed for an unmatched GitHub item (for example before readiness-v2)
        # is not enough: the item must also be countable.
        for evidence in ([item("github-1", "github")],
                         [item("cv-1", "cv", quote="Plays chess at the club"), item("github-1", "github")],
                         [item("cv-1", "cv", approved=False), item("github-1", "github")]):
            response = self.issue(evidence, [link("github-1")])
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual((response.json()["issued"], response.json()["reasonCode"]),
                             (False, "not_backed_by_cv"))
        self.assertEqual(len(self.store._records), 0)

    def test_badge_issued_under_v1_rules_is_renewal_due(self):
        badge = self.issued_badge()
        record = self.store._records[badge["id"]]
        self.store._records[badge["id"]] = replace(record, rubric_version="badge-rules-v1")
        page = self.get(badge["id"]).json()
        self.assertEqual((page["status"], page["rubricVersion"]), ("renewal_due", "badge-rules-v1"))

    def test_claimed_or_supported_only_evidence_is_refused(self):
        evidence = [item("cv-1", "cv"), item("li-1", "linkedin_pdf")]
        response = self.issue(evidence, [link("cv-1"), link("li-1")])
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {
            "issued": False, "reasonCode": "insufficient_trust", "badge": None,
            "reason": "Only verified or demonstrated evidence can earn a badge. "
                      "The evidence linked to this criterion is claimed or supported.",
        })
        self.assertEqual(len(self.store._records), 0)

    def test_client_trust_level_and_payment_fields_are_ignored(self):
        cv = item("cv-1", "cv")
        raw = cv.model_dump() | {"trustLevel": "demonstrated"}
        body = {"type": "skill_evidence", "roleId": ROLE, "criterionId": "rest-apis", "evidence": [raw],
                "links": [link("cv-1").model_dump()], "paymentStatus": "paid", "paid": True}
        response = self.client.post("/api/badges/issue", json=body, headers={"Authorization": "Bearer tok-a"})
        self.assertEqual(response.json()["reasonCode"], "insufficient_trust")

    def test_unlinked_or_unapproved_evidence_is_refused(self):
        reviewed = item("review-1", "project_review")
        self.assertEqual(self.issue([reviewed], []).json()["reasonCode"], "no_linked_evidence")
        self.assertEqual(self.issue([reviewed], [link("review-1", criterion="python")]).json()["reasonCode"],
                         "no_linked_evidence")
        unapproved = item("review-2", "project_review", approved=False)
        self.assertEqual(self.issue([unapproved], [link("review-2")]).json()["reasonCode"], "no_linked_evidence")

    def test_only_strong_items_appear_on_the_badge(self):
        response = self.issue([item("cv-1", "cv"), item("review-1", "project_review")],
                              [link("cv-1"), link("review-1")]).json()
        self.assertEqual(response["badge"]["evidenceIds"], ["review-1"])

    def test_tampered_evidence_or_link_signature_is_rejected(self):
        reviewed = item("review-1", "project_review")
        forged = reviewed.model_copy(update={"claim": "Built a distributed database"})
        self.assertEqual(self.issue([forged], [link("review-1")]).status_code, 422)
        # A cv item relabelled as a mentor review keeps the cv signature: rejected.
        relabelled = item("cv-1", "cv").model_copy(update={"sourceType": "project_review"})
        self.assertEqual(self.issue([relabelled], [link("cv-1")]).status_code, 422)
        bad_link = link("review-1").model_copy(update={"signature": "0" * 64})
        self.assertEqual(self.issue([reviewed], [bad_link]).status_code, 422)
        stale_link = link("review-1", version=2)
        self.assertEqual(self.issue([reviewed], [stale_link]).status_code, 422)
        self.assertEqual(len(self.store._records), 0)

    def test_bad_requests(self):
        reviewed = item("review-1", "project_review")
        self.assertEqual(self.issue([reviewed], [link("review-1")], token=None).status_code, 401)
        self.assertEqual(self.issue([reviewed], [link("review-1")], criterion="nope").status_code, 422)
        response = self.issue([reviewed], [link("review-1")], roleId="no-such-role")
        self.assertEqual(response.status_code, 422)
        with patch.object(badges_route, "ensure_signing_key", side_effect=SigningKeyError("no key")):
            self.assertEqual(self.issue([reviewed], [link("review-1")]).status_code, 503)


class PageTests(Base):
    def test_private_by_default_and_holder_can_share(self):
        badge = self.issued_badge()
        self.assertEqual(self.get(badge["id"]).json(), badge)
        self.assertEqual(self.get(badge["id"], token=None).status_code, 404)
        self.assertEqual(self.get(badge["id"], token="tok-b").status_code, 404)
        self.assertEqual(self.get("missing").status_code, 404)
        self.assertEqual(self.get(badge["id"], token="bad").status_code, 401)

        other = self.client.post(f"/api/badges/{badge['id']}/visibility", json={"visibility": "link"},
                                 headers={"Authorization": "Bearer tok-b"})
        self.assertEqual(other.status_code, 404)
        shared = self.client.post(f"/api/badges/{badge['id']}/visibility", json={"visibility": "link"},
                                  headers={"Authorization": "Bearer tok-a"})
        self.assertEqual(shared.json()["visibility"], "link")
        self.assertEqual(self.get(badge["id"], token=None).status_code, 200)

    def test_is_holder_only_for_the_signed_in_holder(self):
        badge = self.issued_badge()
        self.assertTrue(badge["isHolder"])
        self.assertTrue(self.get(badge["id"]).json()["isHolder"])
        shared = self.client.post(f"/api/badges/{badge['id']}/visibility", json={"visibility": "link"},
                                  headers={"Authorization": "Bearer tok-a"})
        self.assertTrue(shared.json()["isHolder"])
        self.assertTrue(self.get(badge["id"]).json()["isHolder"])
        # Link viewers: anonymous, another user, or a stale token all read isHolder false.
        for token in (None, "tok-b", "bad"):
            with self.subTest(token=token):
                page = self.get(badge["id"], token=token)
                self.assertEqual(page.status_code, 200)
                self.assertFalse(page.json()["isHolder"])
        revoked = self.client.post(f"/api/badges/{badge['id']}/revoke", json={"reason": "Test revocation reason."},
                                   headers={"X-Bridge-Admin-Secret": ADMIN})
        self.assertFalse(revoked.json()["isHolder"])

    def test_expiry(self):
        badge = self.issued_badge()
        self.today = TODAY + timedelta(days=365)
        self.assertEqual(self.get(badge["id"]).json()["status"], "active")
        self.today = TODAY + timedelta(days=366)
        page = self.get(badge["id"]).json()
        self.assertEqual(page["status"], "expired")
        self.assertIn("2027-11-19", page["statusReason"])

    def test_renewal_due_when_requirement_set_version_changes(self):
        badge = self.issued_badge()
        current = dev_roles.DEV_REQUIREMENT_SETS
        v1 = next(rs for rs in current if rs.role_id == ROLE)
        v2 = v1.model_copy(update={"version": 2, "criteria": v1.criteria + [
            Criterion(id="docker", label="Containers with Docker", weight=1)]})
        with patch.object(dev_roles, "DEV_REQUIREMENT_SETS", current + [v2]):
            page = self.get(badge["id"]).json()
        self.assertEqual(page["status"], "renewal_due")
        self.assertIn("version 1 to 2", page["statusReason"])
        self.assertEqual(self.get(badge["id"]).json()["status"], "active")

    def test_renewal_due_when_badge_rules_change(self):
        badge = self.issued_badge()
        with patch.object(badges_service, "BADGE_RULES_VERSION", "badge-rules-v3"):
            self.assertEqual(self.get(badge["id"]).json()["status"], "renewal_due")

    def test_revocation_with_reason(self):
        badge = self.issued_badge()
        url = f"/api/badges/{badge['id']}/revoke"
        body = {"reason": "The reviewed project was not the learner's own work."}
        self.assertEqual(self.client.post(url, json=body).status_code, 403)
        self.assertEqual(self.client.post(url, json=body, headers={"X-Bridge-Admin-Secret": "wrong"}).status_code, 403)
        # A learner token is not an operator.
        self.assertEqual(self.client.post(url, json=body, headers={"Authorization": "Bearer tok-a"}).status_code, 403)
        with patch.dict(os.environ, {"BRIDGE_ADMIN_SECRET": "short"}):
            self.assertEqual(self.client.post(url, json=body, headers={"X-Bridge-Admin-Secret": "short"}).status_code, 503)
        headers = {"X-Bridge-Admin-Secret": ADMIN}
        self.assertEqual(self.client.post(url, json={"reason": ""}, headers=headers).status_code, 422)
        self.assertEqual(self.client.post("/api/badges/missing/revoke", json=body, headers=headers).status_code, 404)

        page = self.client.post(url, json=body, headers=headers).json()
        self.assertEqual((page["status"], page["statusReason"], page["revokedOn"]),
                         ("revoked", body["reason"], "2026-11-19"))
        self.assertTrue(page["appeal"])
        # Revoked wins over expiry, and stays revoked.
        self.today = TODAY + timedelta(days=400)
        self.assertEqual(self.get(badge["id"]).json()["status"], "revoked")


if __name__ == "__main__":
    unittest.main()
