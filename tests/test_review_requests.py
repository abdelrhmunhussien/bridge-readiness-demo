"""Mentor review queue (PROJECT_BRIEF.md "Mentor review queue contract").

In-memory store (BRIDGE_MEMORY_STORE=true), HS256 test tokens and a mocked PostgREST
transport. No network, no real Supabase project, no real keys, no real mentors.
Run from the repo root: python -m unittest discover -s tests -v
"""

import asyncio
import json
import os
import unittest
import uuid
from dataclasses import replace
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from data import mentors as mentor_data
from data import tracks as tracks_data
from models.evidence import EvidenceItem
from routes import analyze_readiness as app_module
from services import store as store_module
from services import usage
from services.evidence_signing import evidence_signature_valid

from test_shares import BASE, COMPANY, LEARNER, MENTOR, OTHER_LEARNER, OTHER_MENTOR, PRETENDER, SECRET, auth, fixture_mentor
from test_tracks import sub_skill, track

REPO = "https://example.org/synthetic-repo"
PRECHECK = {"tool": "synthetic-precheck", "verdict": "pass", "trustLevel": "verified", "score": 100, "passed": True}
ENV = {
    "EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123",
    "SUPABASE_URL": BASE,
    "SUPABASE_JWT_SECRET": SECRET,
    "BRIDGE_MEMORY_STORE": "true",
}


class Base(unittest.TestCase):
    env = ENV

    def setUp(self) -> None:
        mentors = [fixture_mentor("mentor-a", MENTOR), fixture_mentor("mentor-b", OTHER_MENTOR),
                   fixture_mentor("pretender", PRETENDER), fixture_mentor("unlinked", None)]
        for p in (patch.dict(os.environ, self.env, clear=True),
                  patch.object(mentor_data, "MENTORS", mentors),
                  patch.object(tracks_data, "TRACKS", [track("rest-apis", subSkills=[sub_skill(id="basics")])])):
            p.start()
            self.addCleanup(p.stop)
        store_module._memory_review_store = None
        self.addCleanup(setattr, store_module, "_memory_review_store", None)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)
        store = store_module.configured_review_request_store()
        if store is not None:
            store.register_user(MENTOR, "mentor")
            store.register_user(OTHER_MENTOR, "mentor")
            store.register_user(PRETENDER, "learner")

    @property
    def store(self) -> store_module.InMemoryReviewRequestStore:
        return store_module.configured_review_request_store()

    def ask(self, sub: str = LEARNER, **body):
        payload = {"mentorId": "mentor-a", "skill": "rest-apis", "subSkillId": "basics", "repoUrl": REPO,
                   "note": "Please check the status codes."}
        payload.update(body)
        return self.client.post("/api/review-requests", json=payload, headers=auth(sub))

    def asked(self, sub: str = LEARNER, **body) -> dict:
        response = self.ask(sub, **body)
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def review(self, sub: str = MENTOR, role: str = "mentor", rubric=(True, True, True), **body):
        payload = {"skill": "rest-apis", "subSkillId": "basics", "artifactUrl": REPO, "rubric": list(rubric)}
        payload.update(body)
        return self.client.post("/api/mentor-review", json=payload, headers=auth(sub, role))

    def queue(self, sub: str = MENTOR, role: str = "mentor"):
        return self.client.get("/api/mentor/queue", headers=auth(sub, role))

    def mine(self, sub: str = LEARNER) -> list[dict]:
        response = self.client.get("/api/review-requests", headers=auth(sub))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["requests"]


class LearnerTests(Base):
    def test_create_carries_only_the_packet_and_labels_the_precheck(self) -> None:
        body = self.asked(precheck=PRECHECK)
        self.assertEqual((body["status"], body["mentorId"], body["skill"], body["subSkillId"]),
                         ("pending", "mentor-a", "rest-apis", "basics"))
        self.assertEqual(body["precheck"], {"label": "automated pre-check, not a review", "data": PRECHECK})
        self.assertIsNone(body["item"])
        self.assertNotIn(MENTOR, json.dumps(body))   # the mentor's account id is never returned
        self.assertEqual([r["id"] for r in self.mine()], [body["id"]])
        self.assertEqual(self.mine(OTHER_LEARNER), [])

    def test_mentor_must_be_reachable_like_shares(self) -> None:
        self.assertEqual(self.ask(mentorId="nobody").json()["detail"], "This mentor cannot take review requests yet.")
        self.assertEqual(self.ask(mentorId="unlinked").status_code, 422)
        rejected = self.ask(mentorId="pretender")   # linked account whose role is not mentor
        self.assertEqual((rejected.status_code, rejected.json()["detail"]),
                         (422, "Review requests can go only to a mentor account."))

    def test_bad_requests(self) -> None:
        self.assertEqual(self.ask(subSkillId="nope").status_code, 404)
        self.assertEqual(self.ask(repoUrl="http://example.org/repo").status_code, 422)
        self.assertEqual(self.ask(note="x" * 1001).status_code, 422)
        self.assertEqual(self.ask(precheck={"blob": "x" * 17000}).status_code, 422)
        self.assertEqual(self.ask(precheck=["not", "an", "object"]).status_code, 422)

    def test_only_learners_create_and_list(self) -> None:
        for role in ("mentor", "company"):
            self.assertEqual(self.client.post("/api/review-requests", json={}, headers=auth(MENTOR, role)).status_code, 403)
            self.assertEqual(self.client.get("/api/review-requests", headers=auth(MENTOR, role)).status_code, 403)
        self.assertEqual(self.client.get("/api/review-requests").status_code, 401)

    def test_withdraw_only_while_pending(self) -> None:
        first = self.asked()["id"]
        self.assertEqual(self.client.delete(f"/api/review-requests/{first}", headers=auth(OTHER_LEARNER)).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/review-requests/{first}", headers=auth(LEARNER)).status_code, 204)
        again = self.client.delete(f"/api/review-requests/{first}", headers=auth(LEARNER))
        self.assertEqual((again.status_code, again.json()["detail"]), (409, "This request is no longer pending."))
        withdrawn = self.mine()[0]
        self.assertEqual(withdrawn["status"], "withdrawn")
        self.assertIsNotNone(withdrawn["withdrawnAt"])
        self.assertEqual(self.queue().json()["requests"], [])
        self.assertEqual(self.review(requestId=first).status_code, 409)

        second = self.asked()["id"]
        self.assertEqual(self.review(requestId=second).status_code, 200)
        self.assertEqual(self.client.delete(f"/api/review-requests/{second}", headers=auth(LEARNER)).status_code, 409)
        self.assertEqual(self.client.delete("/api/review-requests/not-a-uuid", headers=auth(LEARNER)).status_code, 422)


class QueueTests(Base):
    def test_only_the_addressed_mentor_sees_a_request(self) -> None:
        request_id = self.asked(precheck=PRECHECK)["id"]
        self.asked(OTHER_LEARNER, mentorId="mentor-b")
        items = self.queue().json()["requests"]
        self.assertEqual([i["id"] for i in items], [request_id])
        item = items[0]
        self.assertEqual(item["rubric"], ["Names follow REST.", "Correct status codes.", "README explains running."])
        self.assertEqual(item["precheck"]["label"], "automated pre-check, not a review")
        self.assertNotIn(LEARNER, json.dumps(item))   # the mentor never sees the learner's id
        self.assertEqual([i["id"] for i in self.queue(OTHER_MENTOR).json()["requests"]],
                         [r["id"] for r in self.mine(OTHER_LEARNER)])
        claim = self.client.post(f"/api/mentor/queue/{request_id}/claim", headers=auth(OTHER_MENTOR, "mentor"))
        self.assertEqual(claim.status_code, 404)
        declined = self.client.post(f"/api/mentor/queue/{request_id}/decline", json={"reason": "Busy"},
                                    headers=auth(OTHER_MENTOR, "mentor"))
        self.assertEqual(declined.status_code, 404)
        self.assertEqual(self.review(OTHER_MENTOR, requestId=request_id).status_code, 404)
        self.assertEqual(self.mine()[0]["status"], "pending")

    def test_queue_is_oldest_first(self) -> None:
        ids = [self.asked(repoUrl=f"{REPO}-{n}")["id"] for n in range(3)]
        self.assertEqual([i["id"] for i in self.queue().json()["requests"]], ids)

    def test_a_learner_cannot_open_the_queue(self) -> None:
        request_id = self.asked()["id"]
        for role in (None, "company"):
            self.assertEqual(self.queue(LEARNER, role).status_code, 403)
            self.assertEqual(self.client.post(f"/api/mentor/queue/{request_id}/claim",
                                              headers=auth(LEARNER, role)).status_code, 403)
        self.assertEqual(self.client.get("/api/mentor/queue").status_code, 401)
        # A reviewer name in the body or user_metadata does not make anyone a mentor.
        self.assertEqual(self.client.get("/api/mentor/queue", headers=auth(
            LEARNER, user_metadata={"bridge_role": "mentor"})).status_code, 403)

    def test_claim_keeps_the_first_time(self) -> None:
        request_id = self.asked()["id"]
        first = self.client.post(f"/api/mentor/queue/{request_id}/claim", headers=auth(MENTOR, "mentor"))
        self.assertEqual(first.status_code, 200)
        claimed_at = first.json()["claimedAt"]
        self.assertIsNotNone(claimed_at)
        again = self.client.post(f"/api/mentor/queue/{request_id}/claim", headers=auth(MENTOR, "mentor"))
        self.assertEqual(again.json()["claimedAt"], claimed_at)
        self.assertEqual(self.mine()[0]["status"], "pending")

    def test_decline_with_reason(self) -> None:
        request_id = self.asked()["id"]
        path = f"/api/mentor/queue/{request_id}/decline"
        self.assertEqual(self.client.post(path, json={"reason": "   "}, headers=auth(MENTOR, "mentor")).status_code, 422)
        self.assertEqual(self.client.post(path, json={"reason": "x" * 301}, headers=auth(MENTOR, "mentor")).status_code, 422)
        self.assertEqual(self.client.post(path, json={"reason": "Outside my area"}, headers=auth(MENTOR, "mentor")).status_code, 204)
        mine = self.mine()[0]
        self.assertEqual((mine["status"], mine["declineReason"]), ("declined", "Outside my area"))
        self.assertIsNotNone(mine["declinedAt"])
        self.assertEqual(self.client.post(path, json={"reason": "Again"}, headers=auth(MENTOR, "mentor")).status_code, 409)
        self.assertEqual(self.review(requestId=request_id).status_code, 409)


class CompletionTests(Base):
    def test_review_with_request_id_marks_it_reviewed_and_links_the_evidence(self) -> None:
        request_id = self.asked()["id"]
        response = self.review(requestId=request_id)
        self.assertEqual(response.status_code, 200, response.text)
        item = response.json()["item"]
        mine = self.mine()[0]
        self.assertEqual((mine["status"], mine["passed"], mine["evidenceId"]), ("reviewed", True, item["id"]))
        self.assertIsNotNone(mine["reviewedAt"])
        self.assertEqual(mine["item"], item)
        self.assertFalse(mine["item"]["userApproved"])
        self.assertTrue(evidence_signature_valid(EvidenceItem(**mine["item"])))
        self.assertEqual(self.queue().json()["requests"], [])
        self.assertEqual(self.review(requestId=request_id).status_code, 409)

    def test_a_learner_can_never_complete_their_own_request(self) -> None:
        request_id = self.asked()["id"]
        for role in (None, "company"):
            self.assertEqual(self.review(LEARNER, role, requestId=request_id).status_code, 403)
        self.assertEqual(self.mine()[0]["status"], "pending")

    def test_learner_equal_to_mentor_is_refused(self) -> None:
        # Cannot happen through the API (the store rejects it); guarded again at completion.
        request_id = self.asked()["id"]
        seq, record = self.store._rows[request_id]
        self.store._rows[request_id] = (seq, replace(record, learner_id=MENTOR))
        self.assertEqual(self.review(requestId=request_id).status_code, 403)
        self.assertEqual(self.store._rows[request_id][1].status, "pending")

    def test_review_must_match_the_request(self) -> None:
        request_id = self.asked()["id"]
        mismatch = self.review(requestId=request_id, artifactUrl="https://example.org/other")
        self.assertEqual((mismatch.status_code, mismatch.json()["detail"]), (422, "The review does not match the request."))
        self.assertEqual(self.review(requestId=str(uuid.uuid4())).status_code, 404)
        self.assertEqual(self.mine()[0]["status"], "pending")

    def test_precheck_is_stored_but_never_changes_trust_or_result(self) -> None:
        with_precheck = self.asked(precheck=PRECHECK)["id"]
        failed = self.review(rubric=(True, False, True), requestId=with_precheck).json()
        self.assertEqual(failed, {"passed": False, "item": None})
        mine = self.mine()[0]
        self.assertEqual((mine["status"], mine["passed"], mine["item"]), ("reviewed", False, None))
        self.assertEqual(mine["precheck"]["data"], PRECHECK)

        passing_with = self.asked(precheck=PRECHECK)["id"]
        item_with = self.review(requestId=passing_with).json()["item"]
        item_without = self.review().json()["item"]   # same project, no request, no precheck
        self.assertEqual(item_with, item_without)
        self.assertEqual(item_with["trustLevel"], "demonstrated")
        self.assertNotIn("synthetic-precheck", json.dumps(item_with))


class BackwardCompatibleReviewTests(Base):
    env = {k: v for k, v in ENV.items() if k != "BRIDGE_MEMORY_STORE"}

    def test_review_without_request_id_needs_no_storage(self) -> None:
        body = self.review().json()
        self.assertTrue(body["passed"])
        self.assertEqual(body["item"]["sourceRef"], "track:rest-apis/basics")
        self.assertEqual(self.review(rubric=(True, False, True)).json(), {"passed": False, "item": None})

    def test_not_configured_returns_503(self) -> None:
        request_id = str(uuid.uuid4())
        calls = [
            self.client.post("/api/review-requests", json={}, headers=auth(LEARNER)),
            self.client.get("/api/review-requests", headers=auth(LEARNER)),
            self.client.delete(f"/api/review-requests/{request_id}", headers=auth(LEARNER)),
            self.client.get("/api/mentor/queue", headers=auth(MENTOR, "mentor")),
            self.client.post(f"/api/mentor/queue/{request_id}/claim", headers=auth(MENTOR, "mentor")),
            self.client.post(f"/api/mentor/queue/{request_id}/decline", json={"reason": "x"}, headers=auth(MENTOR, "mentor")),
            self.review(requestId=request_id),
        ]
        for response in calls:
            self.assertEqual((response.status_code, response.json()["detail"]), (503, "Saving is not configured."))


class SupabaseReviewStoreTests(unittest.TestCase):
    """PostgREST calls carry the caller's own token; RLS refusals map to fixed errors."""

    def setUp(self) -> None:
        self.calls: list[httpx.Request] = []
        self.responses: list[httpx.Response] = []

        def handler(request: httpx.Request) -> httpx.Response:
            self.calls.append(request)
            return self.responses.pop(0)

        client = store_module.PostgrestClient(BASE, "anon-key", "service-key", transport=httpx.MockTransport(handler))
        self.store = store_module.SupabaseReviewRequestStore(client)
        self.learner = store_module.Caller(LEARNER, "learner", "learner-token")
        self.mentor = store_module.Caller(MENTOR, "mentor", "mentor-token")

    def row(self, **overrides) -> dict:
        row = {"id": str(uuid.uuid4()), "learner_id": LEARNER, "mentor_id": MENTOR, "skill": "rest-apis",
               "sub_skill_id": "basics", "repo_url": REPO, "note": "", "precheck": PRECHECK, "status": "pending",
               "created_at": "2026-11-19T10:00:00+00:00"}
        row.update(overrides)
        return row

    def test_create_uses_the_learners_token_and_maps_rls_refusal(self) -> None:
        new = store_module.NewReviewRequest(MENTOR, "rest-apis", "basics", REPO, "", PRECHECK)
        self.responses.append(httpx.Response(201, json=[self.row()]))
        record = asyncio.run(self.store.create_review_request(self.learner, new))
        self.assertEqual((record.status, record.precheck), ("pending", PRECHECK))
        sent = self.calls[0]
        self.assertEqual((sent.method, sent.url.path), ("POST", "/rest/v1/review_requests"))
        self.assertEqual(sent.headers["authorization"], "Bearer learner-token")
        self.assertEqual(sent.headers["apikey"], "anon-key")
        self.assertNotIn("status", json.loads(sent.content))
        self.responses.append(httpx.Response(403, json={"message": "row-level security"}))
        with self.assertRaises(store_module.ReviewTargetRejected):
            asyncio.run(self.store.create_review_request(self.learner, new))
        with self.assertRaises(store_module.ReviewTargetRejected):
            asyncio.run(self.store.create_review_request(self.learner, replace(new, mentor_id=LEARNER)))

    def test_transitions_filter_on_pending_and_owner(self) -> None:
        request_id = str(uuid.uuid4())
        self.responses += [httpx.Response(200, json=[]), httpx.Response(200, json=[self.row(id=request_id, status="reviewed")])]
        with self.assertRaises(store_module.ReviewRequestNotPending):
            asyncio.run(self.store.withdraw_review_request(self.learner, request_id))
        params = self.calls[0].url.params
        self.assertEqual((params["status"], params["learner_id"], params["id"]),
                         ("eq.pending", f"eq.{LEARNER}", f"eq.{request_id}"))
        self.assertEqual(json.loads(self.calls[0].content), {"status": "withdrawn"})   # trigger sets the time
        self.responses += [httpx.Response(200, json=[]), httpx.Response(200, json=[])]
        self.assertIsNone(asyncio.run(self.store.complete_review_request(self.mentor, request_id, True, None)))
        self.assertEqual(self.calls[2].url.params["mentor_id"], f"eq.{MENTOR}")
        self.assertEqual(self.calls[2].headers["authorization"], "Bearer mentor-token")

    def test_queue_is_pending_oldest_first_for_the_caller(self) -> None:
        self.responses.append(httpx.Response(200, json=[self.row()]))
        records = asyncio.run(self.store.mentor_queue(self.mentor))
        self.assertEqual(len(records), 1)
        params = self.calls[0].url.params
        self.assertEqual((params["mentor_id"], params["status"], params["order"]),
                         (f"eq.{MENTOR}", "eq.pending", "created_at.asc"))


if __name__ == "__main__":
    unittest.main()
