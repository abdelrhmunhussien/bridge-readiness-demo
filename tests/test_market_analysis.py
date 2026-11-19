"""Market signals (PROJECT_BRIEF.md "Market signals contract", market-signals-v1).

Synthetic signals only; no AI, no network, no real contributor data. Supabase is a
mocked PostgREST (httpx.MockTransport); no test reaches a real project.
Run from the repo root: python -m unittest tests.test_market_analysis -v
"""

import json
import os
import re
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from data.opportunities import load_role_catalogue
from models.evidence import CriterionLink
from routes import analyze_readiness as app_module
from routes import badges as badges_route
from services import auth, badges as badges_service, market_analysis, market_store, usage
from services.evidence_signing import link_signature_valid, sign_link
from services.roles import today_in_cairo
from services.store import PostgrestClient
from tests import test_badges

ROOT = Path(__file__).resolve().parent.parent
KEY = "test-signing-key-0123456789abcdef-0123"
ADMIN = "test-admin-secret-0123456789abcdef-0123"
ROLE = "fixture-backend-intern"
HEADERS = {"X-Bridge-Admin-Secret": ADMIN}


class Base(unittest.TestCase):
    env = {
        "BRIDGE_DEV_FIXTURES": "true",
        "EVIDENCE_SIGNING_KEY": KEY,
        "BRIDGE_MEMORY_STORE": "true",
        "BRIDGE_ADMIN_SECRET": ADMIN,
    }

    def setUp(self):
        patcher = patch.dict(os.environ, self.env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        market_store.reset_memory_market_store()
        self.addCleanup(market_store.reset_memory_market_store)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def signal(self, signal_id="sig-1", **overrides):
        payload = {
            "id": signal_id,
            "role": ROLE,
            "region": "Cairo",
            "observation": "Candidates need Python and SQL.",
            "contributor": "Engineering manager, fintech",
            "observedOn": today_in_cairo().isoformat(),
            "source": "interview",
            "skills": ["Python", "SQL"],
            "criterionIds": ["python", "sql"],
        }
        payload.update(overrides)
        return payload

    def post_signal(self, signal_id="sig-1", **overrides):
        response = self.client.post("/api/market-signals", json=self.signal(signal_id, **overrides), headers=HEADERS)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def build(self, **overrides):
        payload = {"roleId": ROLE, "region": "Cairo"} | overrides
        return self.client.post("/api/requirement-proposals", json=payload, headers=HEADERS)

    def approve(self, proposal_id, reviewer="Reviewer", note="Two corroborating signals."):
        return self.client.post(f"/api/requirement-proposals/{proposal_id}/approve",
                                json={"reviewer": reviewer, "note": note}, headers=HEADERS)

    def add_two_signals(self):
        for signal_id in ("sig-1", "sig-2"):
            self.post_signal(signal_id, skills=["Python", "SQL", "Kubernetes"], criterionIds=["python", "sql"])

    def approved_v2(self):
        self.add_two_signals()
        proposal = self.build().json()
        response = self.approve(proposal["id"])
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def role_version(self):
        roles = self.client.get("/api/roles").json()["roles"]
        return next(item for item in roles if item["roleId"] == ROLE)["requirementVersion"]


class IngestionTests(Base):
    def test_signal_is_stored_and_listed(self):
        body = self.post_signal()
        self.assertEqual(body["id"], "sig-1")
        self.assertEqual(body["observedOn"], today_in_cairo().isoformat())
        self.assertEqual(body["criterionIds"], ["python", "sql"])
        listed = self.client.get("/api/market-signals", params={"roleId": ROLE}, headers=HEADERS)
        self.assertEqual(listed.status_code, 200, listed.text)
        self.assertEqual([signal["id"] for signal in listed.json()["signals"]], ["sig-1"])

    def test_invalid_signals_are_rejected(self):
        cases = [
            self.signal("sig-1", role="unknown-role"),
            self.signal("sig-1", criterionIds=["invented"]),
            self.signal("sig-1", skills=[], criterionIds=[]),
            self.signal("sig-1", observedOn=(today_in_cairo() + timedelta(days=1)).isoformat()),
            self.signal("sig-1", observation="x" * 1001),
        ]
        for payload in cases:
            with self.subTest(payload=payload):
                response = self.client.post("/api/market-signals", json=payload, headers=HEADERS)
                self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(self.client.get("/api/market-signals", headers=HEADERS).json()["signals"], [])

    def test_duplicate_signal_is_conflict(self):
        self.post_signal()
        response = self.client.post("/api/market-signals", json=self.signal(), headers=HEADERS)
        self.assertEqual(response.status_code, 409, response.text)

    def test_region_filter(self):
        self.post_signal("sig-cairo", region="Cairo")
        self.post_signal("sig-alex", region="Alexandria")
        response = self.client.get("/api/market-signals", params={"region": "alexandria"}, headers=HEADERS)
        self.assertEqual([signal["id"] for signal in response.json()["signals"]], ["sig-alex"])


class ProposalTests(Base):
    def test_proposal_reweights_adds_and_approves(self):
        self.add_two_signals()
        self.assertEqual(self.role_version(), 1)
        response = self.build()
        self.assertEqual(response.status_code, 200, response.text)
        proposal = response.json()
        self.assertEqual((proposal["baseVersion"], proposal["status"]), (1, "proposed"))
        changes = {change["criterionId"]: change for change in proposal["changes"]}
        self.assertEqual((changes["python"]["kind"], changes["python"]["oldWeight"], changes["python"]["newWeight"]),
                         ("reweight", 3, 4))
        self.assertEqual((changes["sql"]["oldWeight"], changes["sql"]["newWeight"]), (2, 3))
        self.assertEqual((changes["kubernetes"]["kind"], changes["kubernetes"]["oldWeight"],
                          changes["kubernetes"]["newWeight"]), ("add", None, 1))
        self.assertEqual(proposal["signalIds"], ["sig-1", "sig-2"])
        self.assertIn("New non-mandatory criteria", proposal["rationale"])
        self.assertIn("eligibility rules are unchanged", proposal["rationale"])
        by_id = {criterion["id"]: criterion for criterion in proposal["proposedCriteria"]}
        self.assertEqual((by_id["python"]["weight"], by_id["sql"]["weight"]), (4, 3))
        self.assertFalse(by_id["kubernetes"]["mandatory"])
        # A proposal is inert.
        self.assertEqual(self.role_version(), 1)

        approved = self.approve(proposal["id"])
        self.assertEqual(approved.status_code, 200, approved.text)
        payload = approved.json()
        self.assertEqual((payload["proposal"]["status"], payload["proposal"]["approvedVersion"],
                          payload["proposal"]["approvedBy"]), ("approved", 2, "Reviewer"))
        requirement_set = payload["requirementSet"]
        self.assertEqual((requirement_set["version"], requirement_set["changeNote"]),
                         (2, "Two corroborating signals."))
        criteria = {criterion["id"]: criterion for criterion in requirement_set["criteria"]}
        self.assertEqual(criteria["python"]["weight"], 4)
        self.assertFalse(criteria["kubernetes"]["mandatory"])
        # Mandatory criteria and their rules are carried over untouched.
        self.assertEqual(criteria["graduation-window"]["rule"], "graduationYear <= 2027")
        self.assertTrue(criteria["graduation-window"]["mandatory"])

        self.assertEqual(self.role_version(), 2)
        versions_response = self.client.get(f"/api/roles/{ROLE}/requirement-sets")
        self.assertEqual(versions_response.status_code, 200, versions_response.text)
        body = versions_response.json()
        self.assertEqual((body["appliesTo"], body["currentVersion"]), ("role", 2))
        versions = body["versions"]
        self.assertEqual([item["version"] for item in versions], [1, 2])
        self.assertEqual((versions[0]["changes"], versions[0]["origin"], versions[0]["supportingSignals"]),
                         ([], "posting", 0))
        self.assertEqual((versions[1]["origin"], versions[1]["supportingSignals"]), ("market_signals", 2))
        diff = {change["criterionId"]: change for change in versions[1]["changes"]}
        self.assertEqual(diff["kubernetes"]["kind"], "added")
        self.assertEqual((diff["python"]["kind"], diff["python"]["oldWeight"], diff["python"]["newWeight"]),
                         ("reweighted", 3, 4))
        self.assertNotIn("graduation-window", diff)

        scored = self.client.post("/api/score", json={"roleId": ROLE, "profile": {}, "evidence": [],
                                                      "links": [], "whatIf": []})
        self.assertEqual(scored.status_code, 200, scored.text)
        scored_criteria = {item["criterionId"]: item for item in scored.json()["views"]["criteria"]}
        self.assertGreater(scored_criteria["kubernetes"]["weight"], 0)
        self.assertEqual(scored_criteria["kubernetes"]["status"], "missing")

    def test_second_proposal_for_same_base_is_stale(self):
        self.add_two_signals()
        first = self.build().json()
        second = self.build().json()
        self.assertNotEqual(first["id"], second["id"])
        self.assertEqual(self.approve(first["id"]).status_code, 200)
        response = self.approve(second["id"])
        self.assertEqual(response.status_code, 409, response.text)
        stored = self.client.get(f"/api/requirement-proposals/{second['id']}", headers=HEADERS)
        self.assertEqual((stored.status_code, stored.json()["status"]), (200, "stale"))
        # Approving twice is refused too, and no extra version appears.
        self.assertEqual(self.approve(first["id"]).status_code, 409)
        self.assertEqual(self.role_version(), 2)

    def test_proposals_are_listed_newest_first(self):
        self.add_two_signals()
        first = self.build().json()
        second = self.build().json()
        listed = self.client.get("/api/requirement-proposals", params={"roleId": ROLE}, headers=HEADERS).json()
        self.assertEqual([p["id"] for p in listed["proposals"]], [second["id"], first["id"]])
        missing = self.client.get("/api/requirement-proposals/proposal-nope", headers=HEADERS)
        self.assertEqual(missing.status_code, 404)

    def test_no_signals_or_no_supported_change(self):
        response = self.build()
        self.assertEqual((response.status_code, response.json()["detail"]), (422, market_analysis.NO_SIGNALS))
        self.post_signal("sig-1")
        response = self.build()
        self.assertEqual((response.status_code, response.json()["detail"]), (422, market_analysis.NO_CHANGES))
        self.assertEqual(self.build(minMentions=1).status_code, 200)

    def test_mandatory_criteria_are_never_reweighted(self):
        self.post_signal("sig-1", skills=[], criterionIds=["enrolled-cs-related"])
        response = self.build(minMentions=1)
        self.assertEqual((response.status_code, response.json()["detail"]), (422, market_analysis.NO_CHANGES))

    def test_weight_is_capped_at_five(self):
        for round_ in (1, 2):
            for signal_id in ("a", "b"):
                self.post_signal(f"sig-{signal_id}-{round_}", skills=[], criterionIds=["python"])
            proposal = self.build().json()
            self.assertEqual(self.approve(proposal["id"]).status_code, 200)
        # python went 3 → 4 → 5; nothing is left to raise, so a third proposal has no change.
        self.post_signal("sig-c", skills=[], criterionIds=["python"])
        self.assertEqual(self.build().status_code, 422)
        versions = self.client.get(f"/api/roles/{ROLE}/requirement-sets").json()["versions"]
        self.assertEqual([v["version"] for v in versions], [1, 2, 3])
        self.assertEqual(next(c for c in versions[-1]["criteria"] if c["id"] == "python")["weight"], 5)

    def test_observation_text_is_not_parsed(self):
        self.post_signal("sig-1", observation="Python Python Python", skills=["Kubernetes"], criterionIds=[])
        proposal = self.build(minMentions=1).json()
        changes = {change["criterionId"] for change in proposal["changes"]}
        self.assertEqual(changes, {"kubernetes"})

    def test_arabic_skill_gets_a_stable_id_and_arabic_label(self):
        self.post_signal("sig-1", skills=["تحليل البيانات"], criterionIds=[])
        proposal = self.build(minMentions=1).json()
        [change] = proposal["changes"]
        self.assertTrue(change["criterionId"].startswith("market-"))
        self.assertEqual(change["label"], "تحليل البيانات")
        criterion = next(item for item in proposal["proposedCriteria"] if item["id"] == change["criterionId"])
        self.assertEqual(criterion["labelAr"], "تحليل البيانات")

    def test_region_filter_uses_only_matching_signals(self):
        self.post_signal("sig-cairo", region="Cairo")
        self.post_signal("sig-alex", region="Alexandria")
        proposal = self.build(region="Alexandria", minMentions=1).json()
        self.assertEqual((proposal["signalIds"], proposal["region"]), (["sig-alex"], "Alexandria"))

    def test_change_note_length_is_checked(self):
        self.add_two_signals()
        proposal = self.build().json()
        for note in ("short", "x" * 501):
            with self.subTest(length=len(note)):
                self.assertEqual(self.approve(proposal["id"], note=note).status_code, 422)
        self.assertEqual(self.role_version(), 1)


class CuratedCatalogueTests(Base):
    env = Base.env | {"BRIDGE_DEV_FIXTURES": "candidates"}

    def test_explicit_criterion_ids_do_not_spread_to_duplicates(self):
        role_id = "amazon-10597471"
        self.post_signal("sig-1", role=role_id, skills=["Business English"], criterionIds=["business-english"])
        proposal = self.build(roleId=role_id, minMentions=1).json()
        self.assertEqual({change["criterionId"] for change in proposal["changes"]}, {"business-english"})


class EffectTests(Base):
    """An approved version reaches every endpoint that reads the catalogue."""

    def test_links_signed_for_the_old_version_are_rejected(self):
        link = CriterionLink(criterionId="python", evidenceId="ev-1", quote="Built a REST API with Python")
        signed = sign_link(link, ROLE, 1)
        self.approved_v2()
        self.assertTrue(link_signature_valid(signed, ROLE, 1))
        self.assertFalse(link_signature_valid(signed, ROLE, 2))
        response = self.client.post("/api/score", json={"roleId": ROLE, "profile": {}, "evidence": [],
                                                        "links": [signed.model_dump()], "whatIf": []})
        self.assertEqual(response.status_code, 422, response.text)
        # Re-signed for the current version, the same link is accepted.
        fresh = sign_link(link, ROLE, 2)
        response = self.client.post("/api/score", json={"roleId": ROLE, "profile": {}, "evidence": [],
                                                        "links": [fresh.model_dump()], "whatIf": []})
        self.assertNotEqual(response.status_code, 422, response.text)

    def test_badge_for_the_old_version_reads_renewal_due(self):
        badge_store = badges_service.InMemoryBadgeStore()
        app_module.app.dependency_overrides[badges_route.get_badge_store] = lambda: badge_store
        self.addCleanup(app_module.app.dependency_overrides.clear)
        verify = patch.object(auth, "verify_token", side_effect=test_badges.fake_verify)
        verify.start()
        self.addCleanup(verify.stop)
        os.environ["SUPABASE_URL"] = "https://x.supabase.co"   # sign-in configured; auth itself is mocked
        token = {"Authorization": "Bearer tok-a"}
        reviewed = test_badges.item("review-1", "project_review")
        issued = self.client.post("/api/badges/issue", headers=token, json={
            "type": "skill_evidence", "roleId": ROLE, "criterionId": "rest-apis",
            "evidence": [reviewed.model_dump()], "links": [test_badges.link("review-1").model_dump()]})
        self.assertEqual(issued.status_code, 200, issued.text)
        badge = issued.json()["badge"]
        self.assertEqual(badge["status"], "active")

        self.approved_v2()
        page = self.client.get(f"/api/badges/{badge['id']}", headers=token).json()
        self.assertEqual(page["status"], "renewal_due")
        self.assertIn("version 1 to 2", page["statusReason"])

    def test_catalogue_overlay_ignores_gaps_and_unknown_roles(self):
        from data.requirement_sets import set_runtime_requirement_sets
        v1 = load_role_catalogue().latest_requirement_set(ROLE)
        set_runtime_requirement_sets([v1.model_copy(update={"version": 3}),
                                      v1.model_copy(update={"role_id": "no-such-role", "version": 2})])
        catalogue = load_role_catalogue()
        self.assertEqual(catalogue.latest_requirement_set(ROLE).version, 1)
        self.assertIsNone(catalogue.latest_requirement_set("no-such-role"))
        # A data-file version 2 wins over an approved 2, and the approved 3 built on it is not used.
        set_runtime_requirement_sets([v1.model_copy(update={"version": 2, "change_note": "approved two"}),
                                      v1.model_copy(update={"version": 3})])
        hand = v1.model_copy(update={"version": 2, "change_note": "hand-edited two"})
        from tests.fixtures import dev_roles
        with patch.object(dev_roles, "DEV_REQUIREMENT_SETS", dev_roles.DEV_REQUIREMENT_SETS + [hand]):
            latest = load_role_catalogue().latest_requirement_set(ROLE)
        self.assertEqual((latest.version, latest.change_note), (2, "hand-edited two"))


class PrivacyTests(Base):
    def test_public_list_never_contains_contributor_observation_or_reviewer(self):
        for signal_id in ("sig-private-1", "sig-private-2"):
            self.post_signal(signal_id, contributor="PRIVATE-CONTRIBUTOR Mona", observation="PRIVATE-OBSERVATION",
                             source="PRIVATE-SOURCE")
        proposal = self.build().json()
        self.assertEqual(self.approve(proposal["id"], reviewer="PRIVATE-REVIEWER").status_code, 200)
        response = self.client.get(f"/api/roles/{ROLE}/requirement-sets")
        self.assertEqual(response.status_code, 200)
        text = response.text
        for secret in ("PRIVATE", "Mona", "sig-private", "proposal-", "contributor", "observation",
                       "approvedBy", "marketSignalIds"):
            self.assertNotIn(secret, text)

    def test_public_list_needs_no_secret_and_rejects_unknown_roles(self):
        self.assertEqual(self.client.get(f"/api/roles/{ROLE}/requirement-sets").status_code, 200)
        self.assertEqual(self.client.get("/api/roles/no-such-role/requirement-sets").status_code, 422)


class AdminAuthTests(Base):
    ADMIN_CALLS = (
        ("POST", "/api/market-signals", {}),
        ("GET", "/api/market-signals", None),
        ("POST", "/api/requirement-proposals", {"roleId": ROLE}),
        ("GET", "/api/requirement-proposals", None),
        ("GET", "/api/requirement-proposals/proposal-x", None),
        ("POST", "/api/requirement-proposals/proposal-x/approve", {"reviewer": "R", "note": "A long enough note."}),
    )

    def call_all(self, client, headers=None):
        return [client.request(method, path, json=body, headers=headers or {}).status_code
                for method, path, body in self.ADMIN_CALLS]

    def test_loopback_without_the_secret_is_refused(self):
        # Behind the Next.js proxy every request arrives from 127.0.0.1: that proves nothing.
        os.environ["BRIDGE_ALLOW_LOCAL_ADMIN"] = "true"
        for host in ("127.0.0.1", "::1", "testclient"):
            with TestClient(app_module.app, client=(host, 50000)) as local:
                self.assertEqual(self.call_all(local), [403] * len(self.ADMIN_CALLS), host)
                self.assertEqual(self.call_all(local, {"X-Bridge-Admin-Secret": "wrong"}),
                                 [403] * len(self.ADMIN_CALLS), host)
        self.assertEqual(self.call_all(self.client, {"X-Admin-Token": ADMIN}), [403] * len(self.ADMIN_CALLS))

    def test_unset_or_short_secret_is_unavailable(self):
        for value in (None, "short", "x" * 31):
            with self.subTest(value=value):
                if value is None:
                    os.environ.pop("BRIDGE_ADMIN_SECRET", None)
                else:
                    os.environ["BRIDGE_ADMIN_SECRET"] = value
                statuses = self.call_all(self.client, {"X-Bridge-Admin-Secret": value or ""})
                self.assertEqual(statuses, [503] * len(self.ADMIN_CALLS))

    def test_correct_secret_is_accepted(self):
        self.assertEqual(self.client.post("/api/market-signals", json=self.signal(), headers=HEADERS).status_code, 200)

    def test_unconfigured_storage_is_503_after_the_admin_check(self):
        os.environ.pop("BRIDGE_MEMORY_STORE")
        self.assertEqual(self.call_all(self.client), [403] * len(self.ADMIN_CALLS))
        response = self.client.post("/api/market-signals", json=self.signal(), headers=HEADERS)
        self.assertEqual((response.status_code, response.json()["detail"]), (503, "Saving is not configured."))
        # The public list still works from the data file.
        self.assertEqual(self.client.get(f"/api/roles/{ROLE}/requirement-sets").json()["currentVersion"], 1)

    def test_admin_paths_are_not_in_the_proxy_allowlist(self):
        allowlist = (ROOT / "frontend" / "src" / "lib" / "server" / "allowlist.ts").read_text()
        patterns = re.findall(r"method: '(\w+)', pattern: '([^']+)'", allowlist)
        self.assertTrue(patterns)
        for _, pattern in patterns:
            self.assertNotIn("market-signals", pattern)
            self.assertNotIn("requirement-proposals", pattern)
        self.assertEqual([m for m, p in patterns if p == "roles/:id/requirement-sets"], ["GET"])


# --------------------------------------------------------------------------- Supabase

URL = "https://example-project.supabase.co"
ANON = "test-anon-key"
SERVICE = "test-service-role-key"


class FakeMarketPostgrest:
    """A tiny stand-in for PostgREST over the three market tables (insert, upsert, eq filters)."""

    KEYS = {"market_signals": ("id",), "requirement_proposals": ("id",),
            "requirement_set_versions": ("role_id", "version")}

    def __init__(self) -> None:
        self.tables: dict[str, dict[tuple, dict]] = {name: {} for name in self.KEYS}
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        table = request.url.path.removeprefix("/rest/v1/")
        rows = self.tables[table]
        if request.method == "GET":
            filters = {k: v.removeprefix("eq.") for k, v in request.url.params.items()
                       if k not in ("select", "order", "limit")}
            found = [row for row in rows.values() if all(str(row[k]) == v for k, v in filters.items())]
            return httpx.Response(200, json=found)
        if request.method == "POST":
            row = json.loads(request.content)
            key = tuple(row[k] for k in self.KEYS[table])
            upsert = request.url.params.get("on_conflict") == "id"
            if key in rows and not upsert:
                return httpx.Response(409, json={"code": "23505"})
            rows[key] = row
            return httpx.Response(201)
        return httpx.Response(405)

    def store(self) -> market_store.SupabaseMarketStore:
        """A fresh store instance (as after a restart) over the same tables."""
        return market_store.SupabaseMarketStore(
            PostgrestClient(URL, ANON, SERVICE, transport=httpx.MockTransport(self)))


class SupabaseMarketTests(Base):
    env = {k: v for k, v in Base.env.items() if k != "BRIDGE_MEMORY_STORE"} | {
        "SUPABASE_URL": URL, "SUPABASE_ANON_KEY": ANON, "SUPABASE_SERVICE_ROLE_KEY": SERVICE}

    def setUp(self):
        super().setUp()
        self.backend = FakeMarketPostgrest()
        self.current = self.backend.store()
        selector = patch.object(market_store, "configured_market_store", side_effect=lambda: self.current)
        selector.start()
        self.addCleanup(selector.stop)

    def test_restart_keeps_the_approved_version(self):
        self.approved_v2()
        self.assertEqual(self.role_version(), 2)
        # Restart: a new store instance on the same backend, and an empty overlay cache.
        market_store.reset_overlay()
        self.current = self.backend.store()
        self.assertEqual(self.role_version(), 2)
        versions = self.client.get(f"/api/roles/{ROLE}/requirement-sets").json()["versions"]
        self.assertEqual([v["version"] for v in versions], [1, 2])
        [row] = self.backend.tables["requirement_set_versions"].values()
        self.assertEqual((row["version"], row["signal_count"], row["market_signal_ids"], row["approved_by"]),
                         (2, 2, ["sig-1", "sig-2"], "Reviewer"))
        proposal = next(iter(self.backend.tables["requirement_proposals"].values()))
        self.assertEqual(proposal["status"], "approved")
        self.assertEqual(len(self.backend.tables["market_signals"]), 2)

    def test_every_request_uses_the_service_role(self):
        self.approved_v2()
        self.client.get(f"/api/roles/{ROLE}/requirement-sets")
        self.assertTrue(self.backend.requests)
        for request in self.backend.requests:
            self.assertEqual((request.headers["apikey"], request.headers["authorization"]),
                             (SERVICE, f"Bearer {SERVICE}"))

    def test_duplicate_signal_and_version_race_are_conflicts(self):
        self.post_signal("sig-1")
        response = self.client.post("/api/market-signals", json=self.signal("sig-1"), headers=HEADERS)
        self.assertEqual(response.status_code, 409)
        self.post_signal("sig-2")
        first = self.build().json()
        second = self.build().json()
        self.assertEqual(self.approve(first["id"]).status_code, 200)
        # Simulate another backend instance whose cache still says version 1.
        market_store.reset_overlay()
        with patch.object(market_store, "refresh_overlay", side_effect=lambda **_: _noop()), \
                patch.object(market_analysis, "refresh_overlay", side_effect=lambda **_: _noop()):
            response = self.approve(second["id"])
        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(len(self.backend.tables["requirement_set_versions"]), 1)

    def test_store_failure_is_503_and_keeps_the_last_versions(self):
        self.approved_v2()
        broken = market_store.SupabaseMarketStore(PostgrestClient(
            URL, ANON, SERVICE, transport=httpx.MockTransport(lambda request: httpx.Response(500))))
        self.current = broken
        # A different store that never loaded serves no overlay; the failure is not an error for students.
        self.assertEqual(self.role_version(), 1)
        response = self.client.get("/api/market-signals", headers=HEADERS)
        self.assertEqual((response.status_code, response.json()["detail"]),
                         (503, "Saving is temporarily unavailable."))


async def _noop():
    return None


class MigrationTests(unittest.TestCase):
    def test_market_migration_rls_and_grants(self):
        sql = (ROOT / "supabase" / "migrations" / "20261120000000_market_signals.sql").read_text()
        for table in ("market_signals", "requirement_proposals", "requirement_set_versions"):
            self.assertIn(f"alter table public.{table} enable row level security;", sql)
            self.assertIn(f"revoke all on public.{table} from anon, authenticated;", sql)
        grants = re.findall(r"^grant .*$", sql, flags=re.MULTILINE)
        self.assertEqual(grants, ["grant select (role_id, version, changed_on, change_note, criteria, signal_count)"])
        self.assertNotIn("contributor", sql.split("grant select", 1)[1])
        policies = re.findall(r"create policy \"([^\"]+)\"\s+on public\.(\w+) for (\w+)", sql)
        self.assertEqual(policies, [("requirement_set_versions: anyone reads approved versions",
                                     "requirement_set_versions", "select")])
        self.assertIn("change_note text not null check (char_length(change_note) between 10 and 500)", sql)


class CliTests(unittest.TestCase):
    """scripts/market_admin.py: sends the operator header, never prints the secret."""

    def run_cli(self, argv, env, handler):
        import io
        from scripts import market_admin
        out, err = io.StringIO(), io.StringIO()
        with patch.dict(os.environ, env, clear=True), patch("sys.stderr", err):
            code = market_admin.run(argv, transport=httpx.MockTransport(handler), out=out)
        return code, out.getvalue(), err.getvalue()

    def test_approve_sends_the_header_and_hides_the_secret(self):
        seen = []

        def handler(request):
            seen.append(request)
            return httpx.Response(200, json={"proposal": {"status": "approved"}, "requirementSet": {"version": 2}})

        env = {"BRIDGE_ADMIN_SECRET": ADMIN, "BRIDGE_API_URL": "http://127.0.0.1:8010"}
        code, out, err = self.run_cli(["approve", "proposal-x", "--reviewer", "R", "--note", "Two interviews."],
                                      env, handler)
        self.assertEqual(code, 0, err)
        [request] = seen
        self.assertEqual(request.headers["x-bridge-admin-secret"], ADMIN)
        self.assertEqual(request.url.path, "/api/requirement-proposals/proposal-x/approve")
        self.assertEqual(json.loads(request.content), {"reviewer": "R", "note": "Two interviews."})
        self.assertNotIn(ADMIN, out + err)
        self.assertIn("no private names", out)

    def test_refuses_without_secret_or_over_plain_remote_http(self):
        def handler(request):
            raise AssertionError("no request may be sent")

        for env in ({"BRIDGE_API_URL": "http://127.0.0.1:8010"},
                    {"BRIDGE_ADMIN_SECRET": "short", "BRIDGE_API_URL": "http://127.0.0.1:8010"},
                    {"BRIDGE_ADMIN_SECRET": ADMIN, "BRIDGE_API_URL": "http://backend.example.com"}):
            with self.subTest(env=env):
                code, out, err = self.run_cli(["list", "signals"], env, handler)
                self.assertEqual(code, 1)
                self.assertNotIn(ADMIN, out + err)

    def test_versions_is_public_and_errors_show_detail(self):
        def handler(request):
            self.assertNotIn("x-bridge-admin-secret", request.headers)
            return httpx.Response(422, json={"detail": "Unknown role. Choose a role from the role list."})

        code, _, err = self.run_cli(["versions", "--role", "nope"], {"BRIDGE_API_URL": "http://localhost:8010"},
                                    handler)
        self.assertEqual(code, 1)
        self.assertIn("422: Unknown role", err)


if __name__ == "__main__":
    unittest.main()
