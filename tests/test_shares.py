"""Saved analyses and sharing endpoints (PROJECT_BRIEF.md "Storage and sharing contract").

Uses the in-memory store (BRIDGE_MEMORY_STORE=true) and HS256 test tokens. No network,
no real Supabase project, no real keys. Synthetic fixtures only.
Run from the repo root: python -m unittest discover -s tests -v
"""

import json
import os
import time
import unittest
import uuid
from datetime import date
from unittest.mock import patch

import jwt
from fastapi.testclient import TestClient

from models.evidence import CriterionLink, EvidenceItem
from routes import analyze_readiness as app_module
from data import mentors as mentor_data
from routes import day1
from services import store as store_module
from services import usage
from services.evidence_signing import evidence_signature_valid, sign_evidence, sign_link


BASE = "https://example-project.supabase.co"
SECRET = "test-jwt-secret-" + "x" * 32
ROLE_ID = "fixture-backend-intern"
LEARNER = str(uuid.UUID(int=1))
OTHER_LEARNER = str(uuid.UUID(int=2))
MENTOR = str(uuid.UUID(int=3))
COMPANY = str(uuid.UUID(int=4))
OTHER_MENTOR = str(uuid.UUID(int=5))
PRETENDER = str(uuid.UUID(int=6))
PROFILE = {"targetRoleFamily": "backend", "graduationYear": 2027, "major": "Synthetic major for tests",
           "location": "Synthetic city"}


def token(sub: str, role: str | None = None, **extra) -> str:
    now = int(time.time())
    claims = {"sub": sub, "aud": "authenticated", "iss": f"{BASE}/auth/v1", "exp": now + 600, "iat": now}
    if role:
        claims["app_metadata"] = {"bridge_role": role}
    claims.update(extra)
    return jwt.encode(claims, SECRET, algorithm="HS256")


def auth(sub: str, role: str | None = None, **extra) -> dict:
    return {"Authorization": f"Bearer {token(sub, role, **extra)}"}


def fixture_mentor(slug: str, account_id: str | None) -> mentor_data.Mentor:
    """A synthetic mentor for tests only; never added to data/mentors.py."""
    return mentor_data.Mentor(
        id=slug, display_name=f"Synthetic Mentor {slug}", label="expert", roles=["Synthetic backend role"],
        based_in_egypt=True, languages=["en"], styles=["direct"], booking_url="https://example.com/book",
        expertise=[mentor_data.MentorExpertise(skill="rest-apis", evidence_summary="Synthetic summary",
                                               trust_level="supported")],
        consent_to_list=True, account_id=account_id,
    )


def item(item_id: str, claim: str, quote: str, source="cv", ref="Synthetic_Person_CV.pdf", approved=True,
         matches=None) -> EvidenceItem:
    signed = sign_evidence(EvidenceItem(id=item_id, claim=claim, category="project", sourceType=source,
                                        sourceRef=ref, quote=quote, trustLevel="claimed",
                                        matchesEvidenceIds=matches or []))
    return signed.model_copy(update={"userApproved": approved})


class Base(unittest.TestCase):
    env = {
        "EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123",
        "BRIDGE_DEV_FIXTURES": "true",
        "SUPABASE_URL": BASE,
        "SUPABASE_JWT_SECRET": SECRET,
        "BRIDGE_MEMORY_STORE": "true",
    }

    def setUp(self) -> None:
        patcher = patch.dict(os.environ, self.env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        store_module._memory_store = None
        self.addCleanup(setattr, store_module, "_memory_store", None)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        clock = patch.object(day1, "current_date", return_value=date(2026, 11, 17))
        clock.start()
        self.addCleanup(clock.stop)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    @property
    def store(self) -> store_module.InMemoryStore:
        return store_module.configured_store()

    def payload(self) -> dict:
        api = item("cv-1", "Built a REST API with FastAPI", "Built a REST API with FastAPI and PostgreSQL")
        sql = item("cv-2", "Knows SQL", "SQL and PostgreSQL", approved=False)
        unused = item("cv-3", "Plays chess", "Chess club member")
        links = [
            sign_link(CriterionLink(criterionId="rest-apis", evidenceId="cv-1", quote="REST API with FastAPI"), ROLE_ID, 1),
            sign_link(CriterionLink(criterionId="python", evidenceId="cv-1", quote="Built a REST API"), ROLE_ID, 1),
            sign_link(CriterionLink(criterionId="sql", evidenceId="cv-2", quote="SQL and PostgreSQL"), ROLE_ID, 1),
        ]
        return {"roleId": ROLE_ID, "profile": PROFILE,
                "evidence": [e.model_dump() for e in (api, sql, unused)],
                "links": [link.model_dump() for link in links]}

    def save(self, sub: str = LEARNER) -> dict:
        response = self.client.post("/api/analyses", json=self.payload(), headers=auth(sub))
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def share(self, viewer: str, sub: str = LEARNER):
        return self.client.post("/api/shares", json={"viewerId": viewer}, headers=auth(sub))

    def register_viewers(self) -> None:
        self.store.register_user(MENTOR, "mentor")
        self.store.register_user(COMPANY, "company")
        self.store.register_user(OTHER_MENTOR, "mentor")


class NotConfiguredTests(unittest.TestCase):
    """Without store env vars, save endpoints return 503 and nothing else breaks."""

    def setUp(self) -> None:
        env = {k: v for k, v in Base.env.items() if k != "BRIDGE_MEMORY_STORE"}
        env["SUPABASE_ANON_KEY"] = "anon-key-only"   # service-role key missing: still not configured
        patcher = patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def test_every_storage_endpoint_returns_503(self) -> None:
        some_id = str(uuid.uuid4())
        calls = [
            ("post", "/api/analyses", {"roleId": ROLE_ID, "profile": {}, "evidence": [], "links": []}),
            ("get", "/api/analyses", None), ("get", f"/api/analyses/{some_id}", None),
            ("delete", f"/api/analyses/{some_id}", None),
            ("post", "/api/shares", {"viewerId": MENTOR}), ("get", "/api/shares", None),
            ("delete", f"/api/shares/{some_id}", None),
            ("get", "/api/shared-with-me", None), ("get", f"/api/shared-with-me/{some_id}/analyses", None),
        ]
        for method, path, body in calls:
            for headers in ({}, auth(LEARNER)):
                with self.subTest(method=method, path=path, signed_in=bool(headers)):
                    kwargs = {"headers": headers} | ({"json": body} if body is not None else {})
                    response = self.client.request(method.upper(), path, **kwargs)
                    self.assertEqual(response.status_code, 503)
                    self.assertEqual(response.json(), {"detail": "Saving is not configured."})

    def test_anonymous_flow_and_sign_in_still_work(self) -> None:
        self.assertEqual(self.client.get("/api/roles").status_code, 200)
        score = self.client.post("/api/score", json={"roleId": ROLE_ID, "profile": {}, "evidence": [],
                                                     "links": [], "whatIf": []})
        self.assertEqual(score.status_code, 200, score.text)
        me = self.client.get("/api/me", headers=auth(LEARNER))
        self.assertEqual(me.json(), {"userId": LEARNER, "role": "learner"})


class SaveAnalysisTests(Base):
    def test_sign_in_required(self) -> None:
        response = self.client.post("/api/analyses", json=self.payload())
        self.assertEqual(response.status_code, 401)
        self.assertEqual(self.client.get("/api/analyses").status_code, 401)

    def test_saved_views_equal_score_and_ignore_client_views(self) -> None:
        payload = self.payload()
        forged = payload | {"views": {"readiness": {"score": 100}}}
        response = self.client.post("/api/analyses", json=forged, headers=auth(LEARNER))
        self.assertEqual(response.status_code, 201, response.text)
        saved = response.json()
        self.assertEqual(set(saved), {"id", "createdAt", "role", "views", "ruleVersions", "evidence", "links"})
        score = self.client.post("/api/score", json=payload | {"whatIf": []})
        self.assertEqual(saved["views"], score.json()["views"])
        self.assertEqual(saved["ruleVersions"], {"readiness": "readiness-v2", "fit": "fit-v2",
                                                 "eligibility": "eligibility-v2", "requirementSet": 1})
        # The saved packet alone reproduces the same numbers through /api/score.
        replay = self.client.post("/api/score", json={"roleId": ROLE_ID, "profile": PROFILE,
                                                      "evidence": saved["evidence"], "links": saved["links"],
                                                      "whatIf": []})
        self.assertEqual(replay.status_code, 200, replay.text)
        self.assertEqual(replay.json()["views"], saved["views"])

    def test_packet_holds_only_used_approved_evidence_without_file_names_or_profile(self) -> None:
        saved = self.save()
        self.assertEqual([e["id"] for e in saved["evidence"]], ["cv-1"])     # unapproved and unused dropped
        self.assertEqual({l["evidenceId"] for l in saved["links"]}, {"cv-1"})
        stored = saved["evidence"][0]
        self.assertEqual(stored["sourceRef"], "")
        self.assertTrue(stored["userApproved"])
        self.assertTrue(evidence_signature_valid(EvidenceItem.model_validate(stored)))
        record = self.store._analyses[saved["id"]][1]
        dumped = json.dumps(record.__dict__)
        for private in ("Synthetic_Person_CV.pdf", "Synthetic major for tests", "Synthetic city",
                        "Chess club member", "SQL and PostgreSQL"):
            self.assertNotIn(private, dumped)

    def test_track_references_are_kept(self) -> None:
        review = item("review-1", "Completed a reviewed project", "Project met every rubric check: REST API built",
                      source="project_review", ref="track:rest-apis/first-endpoint")
        link = sign_link(CriterionLink(criterionId="rest-apis", evidenceId="review-1", quote="REST API built"), ROLE_ID, 1)
        response = self.client.post("/api/analyses", headers=auth(LEARNER), json={
            "roleId": ROLE_ID, "profile": {}, "evidence": [review.model_dump()], "links": [link.model_dump()]})
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["evidence"][0]["sourceRef"], "track:rest-apis/first-endpoint")

    def test_forged_evidence_or_links_are_rejected(self) -> None:
        payload = self.payload()
        payload["evidence"][0]["sourceType"] = "github"          # tries to raise trust to verified
        self.assertEqual(self.client.post("/api/analyses", json=payload, headers=auth(LEARNER)).status_code, 422)
        payload = self.payload()
        payload["links"][0] = sign_link(CriterionLink(criterionId="rest-apis", evidenceId="cv-1",
                                                      quote="REST API with FastAPI"), ROLE_ID, 0).model_dump()
        response = self.client.post("/api/analyses", json=payload, headers=auth(LEARNER))
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.store._analyses, {})

    def test_unknown_role_is_422(self) -> None:
        payload = self.payload() | {"roleId": "no-such-role", "links": []}
        self.assertEqual(self.client.post("/api/analyses", json=payload, headers=auth(LEARNER)).status_code, 422)

    def test_owner_only_access(self) -> None:
        saved = self.save(LEARNER)
        path = f"/api/analyses/{saved['id']}"
        self.assertEqual(self.client.get(path, headers=auth(LEARNER)).json()["id"], saved["id"])
        listed = self.client.get("/api/analyses", headers=auth(LEARNER)).json()["analyses"]
        self.assertEqual([a["id"] for a in listed], [saved["id"]])
        self.assertEqual(set(listed[0]), {"id", "createdAt", "role", "fit", "readiness"})
        self.assertEqual(listed[0]["readiness"], saved["views"]["readiness"])
        # Another learner sees nothing and cannot delete it.
        self.assertEqual(self.client.get("/api/analyses", headers=auth(OTHER_LEARNER)).json(), {"analyses": []})
        self.assertEqual(self.client.get(path, headers=auth(OTHER_LEARNER)).status_code, 404)
        self.assertEqual(self.client.delete(path, headers=auth(OTHER_LEARNER)).status_code, 404)
        # Mentors and companies never use the owner endpoints, even with a share.
        self.register_viewers()
        self.share(MENTOR)
        for role, sub in (("mentor", MENTOR), ("company", COMPANY)):
            self.assertEqual(self.client.get(path, headers=auth(sub, role)).status_code, 403)
            self.assertEqual(self.client.get("/api/analyses", headers=auth(sub, role)).status_code, 403)
        # The owner deletes it.
        self.assertEqual(self.client.delete(path, headers=auth(LEARNER)).status_code, 204)
        self.assertEqual(self.client.get(path, headers=auth(LEARNER)).status_code, 404)
        self.assertEqual(self.client.delete(path, headers=auth(LEARNER)).status_code, 404)

    def test_ids_in_paths_must_be_uuids(self) -> None:
        self.assertEqual(self.client.get("/api/analyses/not-a-uuid", headers=auth(LEARNER)).status_code, 422)
        self.assertEqual(self.client.delete("/api/shares/1%20or%201=1", headers=auth(LEARNER)).status_code, 422)

    def test_anonymous_day1_flow_does_not_touch_the_store(self) -> None:
        response = self.client.post("/api/score", json=self.payload() | {"whatIf": []})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.store._analyses, {})
        self.assertEqual(self.store._shares, {})


class ShareTests(Base):
    def test_mentor_reads_only_through_an_active_share(self) -> None:
        self.register_viewers()
        saved = self.save()
        # No share yet: nothing to see.
        self.assertEqual(self.client.get("/api/shared-with-me", headers=auth(MENTOR, "mentor")).json(), {"shares": []})
        created = self.share(MENTOR)
        self.assertEqual(created.status_code, 201, created.text)
        share = created.json()
        self.assertEqual(set(share), {"id", "viewerId", "mentorId", "createdAt", "revokedAt", "active"})
        self.assertEqual((share["viewerId"], share["active"], share["revokedAt"]), (MENTOR, True, None))

        incoming = self.client.get("/api/shared-with-me", headers=auth(MENTOR, "mentor")).json()["shares"]
        self.assertEqual(incoming, [{"shareId": share["id"], "learnerId": LEARNER, "createdAt": share["createdAt"]}])
        response = self.client.get(f"/api/shared-with-me/{share['id']}/analyses", headers=auth(MENTOR, "mentor"))
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["learnerId"], LEARNER)
        [packet] = body["analyses"]
        self.assertEqual(set(packet), {"id", "createdAt", "role", "views", "ruleVersions", "evidence"})
        self.assertEqual(packet["views"], saved["views"])
        self.assertEqual(packet["evidence"], [{"id": "cv-1", "claim": "Built a REST API with FastAPI",
                                               "category": "project", "sourceType": "cv", "trustLevel": "claimed",
                                               "quote": "Built a REST API with FastAPI and PostgreSQL"}])
        # Another mentor, a company without a share, and the learner role all get nothing.
        for headers in (auth(OTHER_MENTOR, "mentor"), auth(COMPANY, "company")):
            self.assertEqual(self.client.get(f"/api/shared-with-me/{share['id']}/analyses",
                                             headers=headers).status_code, 404)
            self.assertEqual(self.client.get("/api/shared-with-me", headers=headers).json(), {"shares": []})
        self.assertEqual(self.client.get(f"/api/shared-with-me/{share['id']}/analyses",
                                         headers=auth(LEARNER)).status_code, 403)

    def test_company_can_receive_a_share(self) -> None:
        self.register_viewers()
        self.save()
        share = self.share(COMPANY).json()
        response = self.client.get(f"/api/shared-with-me/{share['id']}/analyses", headers=auth(COMPANY, "company"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["analyses"]), 1)

    def test_revoke_cuts_access_at_once_and_resharing_reactivates(self) -> None:
        self.register_viewers()
        self.save()
        share = self.share(MENTOR).json()
        path = f"/api/shared-with-me/{share['id']}/analyses"
        self.assertEqual(self.client.get(path, headers=auth(MENTOR, "mentor")).status_code, 200)

        # Someone else cannot revoke it.
        self.assertEqual(self.client.delete(f"/api/shares/{share['id']}", headers=auth(OTHER_LEARNER)).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/shares/{share['id']}", headers=auth(LEARNER)).status_code, 204)
        self.assertEqual(self.client.get(path, headers=auth(MENTOR, "mentor")).status_code, 404)
        self.assertEqual(self.client.get("/api/shared-with-me", headers=auth(MENTOR, "mentor")).json(), {"shares": []})
        mine = self.client.get("/api/shares", headers=auth(LEARNER)).json()["shares"]
        self.assertEqual(len(mine), 1)
        self.assertFalse(mine[0]["active"])
        self.assertIsNotNone(mine[0]["revokedAt"])
        # Revoking twice is harmless; an unknown share is 404.
        self.assertEqual(self.client.delete(f"/api/shares/{share['id']}", headers=auth(LEARNER)).status_code, 204)
        self.assertEqual(self.client.delete(f"/api/shares/{uuid.uuid4()}", headers=auth(LEARNER)).status_code, 404)

        again = self.share(MENTOR).json()
        self.assertEqual((again["id"], again["active"]), (share["id"], True))
        self.assertEqual(self.client.get(path, headers=auth(MENTOR, "mentor")).status_code, 200)

    def test_shares_go_only_to_mentor_or_company_accounts(self) -> None:
        self.register_viewers()
        self.store.register_user(OTHER_LEARNER, "learner")
        for viewer in (OTHER_LEARNER, LEARNER, str(uuid.uuid4())):
            response = self.share(viewer)
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json(), {"detail": "Shares can go only to a mentor or company account."})
        self.assertEqual(self.client.post("/api/shares", json={"viewerId": "not-a-uuid"},
                                          headers=auth(LEARNER)).status_code, 422)
        # Only learners create shares.
        self.assertEqual(self.client.post("/api/shares", json={"viewerId": COMPANY},
                                          headers=auth(MENTOR, "mentor")).status_code, 403)

    def test_self_chosen_role_in_user_metadata_is_ignored(self) -> None:
        self.save()
        # The pretender claims "mentor" in user_metadata (user-editable): still a learner.
        pretender = auth(PRETENDER, user_metadata={"bridge_role": "mentor"})
        self.assertEqual(self.client.get("/api/shared-with-me", headers=pretender).status_code, 403)
        # Their next call registers them as what the token really says: a learner.
        self.assertEqual(self.client.get("/api/shares", headers=pretender).status_code, 200)
        response = self.share(PRETENDER)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.store._shares, {})

    def test_viewers_cannot_use_learner_endpoints(self) -> None:
        for headers in (auth(MENTOR, "mentor"), auth(COMPANY, "company")):
            self.assertEqual(self.client.get("/api/shares", headers=headers).status_code, 403)
            self.assertEqual(self.client.post("/api/analyses", json=self.payload(), headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/shared-with-me", headers=auth(LEARNER)).status_code, 403)


class ShareByMentorIdTests(Base):
    """POST /api/shares with { mentorId }: resolved from a patched, synthetic MENTORS list."""

    def setUp(self) -> None:
        super().setUp()
        mentors = [fixture_mentor("linked-mentor", MENTOR), fixture_mentor("unlinked-mentor", None),
                   fixture_mentor("pretend-mentor", PRETENDER), fixture_mentor("other-mentor", OTHER_MENTOR)]
        patcher = patch.object(mentor_data, "MENTORS", mentors)
        patcher.start()
        self.addCleanup(patcher.stop)

    def share_mentor(self, slug: str, sub: str = LEARNER):
        return self.client.post("/api/shares", json={"mentorId": slug}, headers=auth(sub))

    def test_sharing_by_mentor_id_reaches_the_linked_account(self) -> None:
        self.register_viewers()
        analysis = self.save()
        response = self.share_mentor("linked-mentor")
        self.assertEqual(response.status_code, 201, response.text)
        share = response.json()
        self.assertEqual(set(share), {"id", "viewerId", "mentorId", "createdAt", "revokedAt", "active"})
        self.assertEqual((share["viewerId"], share["mentorId"], share["active"]), (MENTOR, "linked-mentor", True))
        # Same share whether the learner used the slug or the id.
        self.assertEqual(self.share(MENTOR).json()["id"], share["id"])
        listed = self.client.get("/api/shares", headers=auth(LEARNER)).json()["shares"]
        self.assertEqual([(s["id"], s["mentorId"]) for s in listed], [(share["id"], "linked-mentor")])
        # The mentor reads it through the normal viewer endpoints; no other mentor does.
        packet = self.client.get(f"/api/shared-with-me/{share['id']}/analyses", headers=auth(MENTOR, "mentor"))
        self.assertEqual(packet.status_code, 200)
        self.assertEqual([a["id"] for a in packet.json()["analyses"]], [analysis["id"]])
        self.assertEqual(self.client.get(f"/api/shared-with-me/{share['id']}/analyses",
                                         headers=auth(OTHER_MENTOR, "mentor")).status_code, 404)

    def test_share_response_never_names_other_mentors_accounts(self) -> None:
        self.register_viewers()
        body = self.share_mentor("linked-mentor").text + self.client.get("/api/shares", headers=auth(LEARNER)).text
        self.assertNotIn(OTHER_MENTOR, body)
        self.assertNotIn(PRETENDER, body)
        # A company share has no mentorId.
        self.assertIsNone(self.share(COMPANY).json()["mentorId"])

    def test_unknown_or_unlinked_mentor_is_422_with_one_message(self) -> None:
        self.register_viewers()
        for slug in ("no-such-mentor", "unlinked-mentor"):
            response = self.share_mentor(slug)
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json(), {"detail": "This mentor cannot receive shares yet."})
        self.assertEqual(self.store._shares, {})

    def test_exactly_one_of_mentor_id_or_viewer_id(self) -> None:
        self.register_viewers()
        for body in ({}, {"mentorId": "linked-mentor", "viewerId": MENTOR}, {"mentorId": None, "viewerId": None},
                     {"mentorId": ""}, {"mentorId": "x" * 101}):
            response = self.client.post("/api/shares", json=body, headers=auth(LEARNER))
            self.assertEqual(response.status_code, 422, body)
            self.assertNotIn(MENTOR, response.text)
        self.assertEqual(self.store._shares, {})

    def test_role_check_still_applies_to_a_linked_account(self) -> None:
        # The data file links a slug to an account whose token role is really "learner".
        self.store.register_user(PRETENDER, "learner")
        response = self.share_mentor("pretend-mentor")
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json(), {"detail": "Shares can go only to a mentor or company account."})
        # A linked account the database has never seen is rejected too.
        self.assertEqual(self.share_mentor("other-mentor").status_code, 422)
        self.assertEqual(self.store._shares, {})

    def test_only_learners_share_by_mentor_id(self) -> None:
        self.register_viewers()
        response = self.client.post("/api/shares", json={"mentorId": "linked-mentor"}, headers=auth(COMPANY, "company"))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.client.post("/api/shares", json={"mentorId": "linked-mentor"}).status_code, 401)


if __name__ == "__main__":
    unittest.main()
