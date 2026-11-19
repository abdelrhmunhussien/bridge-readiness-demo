"""Badge storage: SupabaseBadgeStore over a mocked PostgREST, store selection, and the align migration.

HTTP is mocked with httpx.MockTransport: no network, no real Supabase project, no real keys.
Run from the repo root: python -m unittest discover -s tests -v
"""

import json
import os
import re
import unittest
import uuid
from datetime import timedelta
from pathlib import Path
from typing import get_args
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from models.badges import BadgeType, Visibility
from routes import analyze_readiness as app_module
from routes import badges as badges_route
from services import badges as badges_service
from services.auth import CurrentUser
from services.store import PostgrestClient
from tests import test_badges
from tests.test_badges import ADMIN, TODAY, item, link

URL = "https://example-project.supabase.co"
ANON = "test-anon-key"
SERVICE = "test-service-role-key"
HOLDER = str(uuid.uuid4())
OTHER = str(uuid.uuid4())
MIGRATIONS = Path(__file__).resolve().parent.parent / "supabase" / "migrations"
ALIGN = "20261119020000_badges_align.sql"


class FakeBadgesTable:
    """A tiny stand-in for PostgREST over public.badges: GET by id, POST upsert on id."""

    COLUMNS = {"id", "holder_id", "type", "scope", "not_covered", "evidence", "evidence_ids", "reviewer",
               "rubric_version", "issued_on", "expires_on", "visibility", "revoked_on", "revoked_reason", "pilot"}

    def __init__(self) -> None:
        self.rows: dict[str, dict] = {}
        self.requests: list[httpx.Request] = []
        self.fail_with: int | None = None

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.fail_with:
            return httpx.Response(self.fail_with)
        assert request.url.path == "/rest/v1/badges"
        if request.method == "GET":
            badge_id = request.url.params["id"].removeprefix("eq.")
            row = self.rows.get(badge_id)
            return httpx.Response(200, json=[row] if row else [])
        if request.method == "POST":
            assert request.url.params["on_conflict"] == "id"
            assert "resolution=merge-duplicates" in request.headers["prefer"]
            row = json.loads(request.content)
            # The migration's shape: exactly these columns (no stored status), checked values.
            assert set(row) == self.COLUMNS, set(row) ^ self.COLUMNS
            assert row["visibility"] in get_args(Visibility) and row["type"] in get_args(BadgeType)
            assert isinstance(row["not_covered"], list) and isinstance(row["scope"], dict)
            assert len(row["evidence"]) == len(row["evidence_ids"]) >= 1
            assert (row["revoked_on"] is None) == (row["revoked_reason"] is None)
            self.rows[row["id"]] = row
            return httpx.Response(201)
        return httpx.Response(405)

    def store(self) -> badges_service.SupabaseBadgeStore:
        """A fresh store instance (as after a restart) over the same table."""
        return badges_service.SupabaseBadgeStore(
            PostgrestClient(URL, ANON, SERVICE, transport=httpx.MockTransport(self)))


class SupabaseBadgeRouteTests(test_badges.Base):
    """The badge endpoints with the Supabase store; the in-memory route tests stay in test_badges."""

    def setUp(self):
        super().setUp()
        users = {"tok-a": CurrentUser(user_id=HOLDER, role="learner"),
                 "tok-b": CurrentUser(user_id=OTHER, role="learner")}
        users_patch = patch.dict(test_badges.USERS, users)
        users_patch.start()
        self.addCleanup(users_patch.stop)
        self.table = FakeBadgesTable()
        self.store = self.table.store()

    def restart(self):
        self.store = self.table.store()

    def test_issue_restart_read_round_trip(self):
        badge = self.issued_badge()
        self.restart()
        self.assertEqual(self.get(badge["id"]).json(), badge)
        row = self.table.rows[badge["id"]]
        self.assertEqual(row["holder_id"], HOLDER)
        self.assertEqual(row["visibility"], "private")
        self.assertNotIn("status", row)
        self.assertNotIn("quote", json.dumps(row["evidence"]))

    def test_every_request_uses_the_service_role_never_the_user_token(self):
        badge = self.issued_badge()
        self.get(badge["id"])
        self.get(badge["id"], token="tok-b")
        self.assertTrue(self.table.requests)
        for request in self.table.requests:
            self.assertEqual(request.headers["apikey"], SERVICE)
            self.assertEqual(request.headers["authorization"], f"Bearer {SERVICE}")

    def test_private_badge_is_not_readable_by_another_user(self):
        badge = self.issued_badge()
        self.restart()
        for token in ("tok-b", None):
            response = self.get(badge["id"], token=token)
            self.assertEqual((response.status_code, response.json()), (404, {"detail": "Badge not found."}))
        other = self.client.post(f"/api/badges/{badge['id']}/visibility", json={"visibility": "link"},
                                 headers={"Authorization": "Bearer tok-b"})
        self.assertEqual(other.status_code, 404)
        self.assertEqual(self.table.rows[badge["id"]]["visibility"], "private")

    def test_visibility_change_persists(self):
        badge = self.issued_badge()
        shared = self.client.post(f"/api/badges/{badge['id']}/visibility", json={"visibility": "link"},
                                  headers={"Authorization": "Bearer tok-a"})
        self.assertEqual(shared.status_code, 200, shared.text)
        self.restart()
        self.assertEqual(self.get(badge["id"], token=None).json()["visibility"], "link")
        self.client.post(f"/api/badges/{badge['id']}/visibility", json={"visibility": "private"},
                         headers={"Authorization": "Bearer tok-a"})
        self.restart()
        self.assertEqual(self.get(badge["id"], token=None).status_code, 404)

    def test_revoke_persists_across_restart(self):
        badge = self.issued_badge()
        reason = "The reviewed project was not the learner's own work."
        response = self.client.post(f"/api/badges/{badge['id']}/revoke", json={"reason": reason},
                                    headers={"X-Bridge-Admin-Secret": ADMIN})
        self.assertEqual(response.status_code, 200, response.text)
        row = self.table.rows[badge["id"]]
        self.assertEqual((row["revoked_on"], row["revoked_reason"]), ("2026-11-19", reason))
        self.restart()
        self.today = TODAY + timedelta(days=400)
        page = self.get(badge["id"]).json()
        self.assertEqual((page["status"], page["statusReason"], page["revokedOn"]), ("revoked", reason, "2026-11-19"))
        self.assertTrue(page["appeal"])

    def test_expiry_and_renewal_are_computed_not_stored(self):
        badge = self.issued_badge()
        self.today = TODAY + timedelta(days=366)
        self.restart()
        self.assertEqual(self.get(badge["id"]).json()["status"], "expired")
        self.assertIsNone(self.table.rows[badge["id"]]["revoked_on"])

    def test_non_uuid_ids_never_reach_postgrest(self):
        before = len(self.table.requests)
        self.assertEqual(self.get("missing").status_code, 404)
        self.assertEqual(self.get("x,or(visibility.eq.private)").status_code, 404)
        self.assertEqual(len(self.table.requests), before)

    def test_backend_failure_is_a_fixed_503(self):
        badge = self.issued_badge()
        self.table.fail_with = 500
        response = self.get(badge["id"])
        self.assertEqual((response.status_code, response.json()),
                         (503, {"detail": "Saving is temporarily unavailable."}))
        refused = self.issue([item("review-2", "project_review")], [link("review-2")])
        self.assertEqual(refused.status_code, 503)

    def test_a_malformed_row_is_never_served(self):
        badge = self.issued_badge()
        self.table.rows[badge["id"]]["visibility"] = "public"
        self.assertEqual(self.get(badge["id"], token=None).status_code, 503)


class SelectionTests(unittest.TestCase):
    """get_badge_store picks the store the same way services/store.py does."""

    def setUp(self):
        badges_route._supabase_badge_store.cache_clear()
        self.addCleanup(badges_route._supabase_badge_store.cache_clear)
        app_module.app.dependency_overrides.clear()
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def select(self, **env):
        with patch.dict(os.environ, env, clear=True):
            return badges_route.configured_badge_store()

    def test_memory_supabase_or_none(self):
        full = {"SUPABASE_URL": URL, "SUPABASE_ANON_KEY": ANON, "SUPABASE_SERVICE_ROLE_KEY": SERVICE}
        self.assertIsInstance(self.select(**full), badges_service.SupabaseBadgeStore)
        self.assertIsInstance(self.select(**full, BRIDGE_MEMORY_STORE="true"), badges_service.InMemoryBadgeStore)
        self.assertIsInstance(self.select(BRIDGE_MEMORY_STORE="true"), badges_service.InMemoryBadgeStore)
        for missing in full:
            self.assertIsNone(self.select(**{k: v for k, v in full.items() if k != missing}))
        self.assertIsNone(self.select(**full | {"SUPABASE_URL": "http://example.com"}))
        self.assertIsNone(self.select(BRIDGE_MEMORY_STORE="1"))

    def test_unconfigured_endpoints_return_503_before_sign_in(self):
        badge_id = str(uuid.uuid4())
        with patch.dict(os.environ, {}, clear=True):
            for method, path, body in (
                ("POST", "/api/badges/issue", {"roleId": "r", "criterionId": "c", "evidence": []}),
                ("GET", f"/api/badges/{badge_id}", None),
                ("POST", f"/api/badges/{badge_id}/visibility", {"visibility": "link"}),
                ("POST", f"/api/badges/{badge_id}/revoke", {"reason": "A real reason"}),
            ):
                with self.subTest(path=path):
                    response = self.client.request(method, path, json=body)
                    self.assertEqual((response.status_code, response.json()),
                                     (503, {"detail": "Saving is not configured."}))


class AlignMigrationTests(unittest.TestCase):
    """Static checks on the align migration: model values, column types, RLS, no edited history."""

    def setUp(self):
        self.files = sorted(path.name for path in MIGRATIONS.glob("*.sql"))
        raw = (MIGRATIONS / ALIGN).read_text()
        self.sql = "\n".join(line.split("--")[0] for line in raw.splitlines())

    def test_is_a_new_file_after_the_badges_migration(self):
        self.assertIn(ALIGN, self.files)
        self.assertGreater(ALIGN, "20261119000100_badges.sql")

    def test_check_constraints_match_the_python_model(self):
        types = ", ".join(f"'{value}'" for value in get_args(BadgeType))
        visibilities = ", ".join(f"'{value}'" for value in get_args(Visibility))
        self.assertIn(f"check (type in ({types}))", self.sql)
        self.assertIn(f"check (visibility in ({visibilities}))", self.sql)
        self.assertNotIn("'public'", self.sql)
        self.assertRegex(self.sql, r"alter column not_covered type text\[\]")
        self.assertRegex(self.sql, r"alter column scope type jsonb")
        self.assertRegex(self.sql, r"add column evidence jsonb not null")
        self.assertRegex(self.sql, r"add column revoked_on date")
        self.assertIn("check ((revoked_on is null) = (revoked_reason is null))", self.sql)

    def test_status_is_not_stored(self):
        self.assertIn("drop column status", self.sql)
        self.assertNotRegex(self.sql, r"add column status")

    def test_rls_policies_and_write_lock(self):
        policies = re.findall(r"create policy .*?;", self.sql, flags=re.S)
        self.assertEqual(len(policies), 2)
        for policy in policies:
            self.assertIn("for select", policy)
        self.assertIn("using ((select auth.uid()) = holder_id)", self.sql)
        self.assertNotRegex(self.sql, r"(?<!select )auth\.uid\(\)")
        link_policy = next(p for p in policies if "visibility = 'link'" in p)
        # Readable only with the id in hand, so link badges cannot be listed with the anon key.
        self.assertIn("x-bridge-badge-id", link_policy)
        self.assertNotRegex(self.sql, r"for (insert|update|delete|all)")
        self.assertIn("revoke insert, update, delete, truncate on public.badges from anon, authenticated", self.sql)
        self.assertNotIn("disable row level security", self.sql)
        self.assertNotIn("create table", self.sql)


if __name__ == "__main__":
    unittest.main()
