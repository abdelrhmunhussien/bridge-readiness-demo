"""Storage layer: store selection, the Supabase (PostgREST) client and the migrations.

HTTP is mocked with httpx.MockTransport: no network, no real Supabase project, no real keys.
Run from the repo root: python -m unittest discover -s tests -v
"""

import asyncio
import json
import os
import re
import unittest
import uuid
from datetime import date
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from routes import analyze_readiness as app_module
from routes import day1
from services import store as store_module
from services import usage
from services.store import (
    Caller, InMemoryStore, NewAnalysis, ShareTargetRejected, StoreDenied, StoreUnavailable, SupabaseStore,
)
from tests.test_shares import BASE, LEARNER, MENTOR, ROLE_ID, SECRET, auth


URL = "https://example-project.supabase.co"
ANON = "test-anon-key"
SERVICE = "test-service-role-key"
USER_TOKEN = "user-access-token"
CALLER = Caller(user_id=LEARNER, role="learner", token=USER_TOKEN)
VIEWER = Caller(user_id=MENTOR, role="mentor", token="viewer-access-token")
MIGRATIONS = Path(__file__).resolve().parent.parent / "supabase" / "migrations"
NEW = NewAnalysis(role_id=ROLE_ID, requirement_version=1, role={"roleId": ROLE_ID}, views={"fit": {}},
                  rule_versions={"requirementSet": 1}, evidence=[], links=[])


def run(coro):
    return asyncio.run(coro)


class FakePostgrest:
    """Records requests and answers from a queue of (status, json) responses."""

    def __init__(self, *responses) -> None:
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        status, body = self.responses.pop(0)
        if isinstance(body, Exception):
            raise body
        return httpx.Response(status, json=body) if body is not None else httpx.Response(status)

    def store(self) -> SupabaseStore:
        return SupabaseStore(URL, ANON, SERVICE, transport=httpx.MockTransport(self))


def share_row(**overrides) -> dict:
    row = {"id": str(uuid.uuid4()), "learner_id": LEARNER, "viewer_id": MENTOR,
           "created_at": "2026-11-19T10:00:00+00:00", "revoked_at": None}
    return row | overrides


def analysis_row(**overrides) -> dict:
    row = {"id": str(uuid.uuid4()), "user_id": LEARNER, "created_at": "2026-11-19T10:00:00+00:00",
           "role": {}, "views": {}, "rule_versions": {}, "evidence": [], "links": []}
    return row | overrides


class SelectionTests(unittest.TestCase):
    def setUp(self) -> None:
        store_module._memory_store = None
        self.addCleanup(setattr, store_module, "_memory_store", None)

    def select(self, **env):
        with patch.dict(os.environ, env, clear=True):
            return store_module.configured_store()

    def test_supabase_needs_url_anon_and_service_keys(self) -> None:
        full = {"SUPABASE_URL": URL, "SUPABASE_ANON_KEY": ANON, "SUPABASE_SERVICE_ROLE_KEY": SERVICE}
        self.assertIsInstance(self.select(**full), SupabaseStore)
        for missing in full:
            self.assertIsNone(self.select(**{k: v for k, v in full.items() if k != missing}))
        self.assertIsNone(self.select(**full | {"SUPABASE_URL": "http://example.com"}))   # not https
        self.assertIsNone(self.select())

    def test_memory_store_only_with_exact_flag(self) -> None:
        self.assertIsInstance(self.select(BRIDGE_MEMORY_STORE="true"), InMemoryStore)
        for value in ("1", "TRUE", "yes", ""):
            self.assertIsNone(self.select(BRIDGE_MEMORY_STORE=value))


class SupabaseStoreTests(unittest.TestCase):
    def test_reads_use_the_users_token_and_anon_key_and_filter_by_owner(self) -> None:
        fake = FakePostgrest((200, [analysis_row()]))
        records = run(fake.store().list_analyses(CALLER))
        self.assertEqual(len(records), 1)
        request = fake.requests[0]
        self.assertEqual(request.method, "GET")
        self.assertEqual(request.url.path, "/rest/v1/analyses")
        self.assertEqual(request.headers["authorization"], f"Bearer {USER_TOKEN}")
        self.assertEqual(request.headers["apikey"], ANON)
        self.assertEqual(request.url.params["user_id"], f"eq.{LEARNER}")
        self.assertNotIn("evidence", request.url.params["select"])   # summaries only

    def test_get_and_delete_filter_by_owner_as_well_as_id(self) -> None:
        analysis_id = str(uuid.uuid4())
        fake = FakePostgrest((200, []), (200, []))
        self.assertIsNone(run(fake.store().get_analysis(CALLER, analysis_id)))
        self.assertFalse(run(fake.store().delete_analysis(CALLER, analysis_id)))
        for request in fake.requests:
            self.assertEqual(request.url.params["id"], f"eq.{analysis_id}")
            self.assertEqual(request.url.params["user_id"], f"eq.{LEARNER}")
            self.assertEqual(request.headers["authorization"], f"Bearer {USER_TOKEN}")
        self.assertEqual(fake.requests[1].method, "DELETE")

    def test_only_the_analysis_insert_uses_the_service_role(self) -> None:
        fake = FakePostgrest((201, [analysis_row()]))
        record = run(fake.store().save_analysis(CALLER, NEW))
        self.assertEqual(record.user_id, LEARNER)
        request = fake.requests[0]
        self.assertEqual((request.method, request.url.path), ("POST", "/rest/v1/analyses"))
        self.assertEqual(request.headers["authorization"], f"Bearer {SERVICE}")
        self.assertEqual(request.headers["apikey"], SERVICE)
        body = json.loads(request.content)
        self.assertEqual(body["user_id"], LEARNER)       # from the verified token, never the client
        self.assertEqual(set(body), {"user_id", "role_id", "requirement_version", "role", "views",
                                     "rule_versions", "evidence", "links"})

    def test_new_share_is_inserted_with_the_users_token(self) -> None:
        fake = FakePostgrest((200, []), (201, [share_row()]))
        share = run(fake.store().create_share(CALLER, MENTOR))
        self.assertTrue(share.active)
        insert = fake.requests[1]
        self.assertEqual(insert.method, "POST")
        self.assertEqual(insert.headers["authorization"], f"Bearer {USER_TOKEN}")
        self.assertEqual(json.loads(insert.content), {"learner_id": LEARNER, "viewer_id": MENTOR})

    def test_row_level_security_refusal_means_wrong_share_target(self) -> None:
        fake = FakePostgrest((200, []), (403, {"code": "42501", "message": "new row violates row-level security"}))
        with self.assertRaises(ShareTargetRejected):
            run(fake.store().create_share(CALLER, MENTOR))
        with self.assertRaises(ShareTargetRejected):
            run(FakePostgrest().store().create_share(CALLER, LEARNER))   # self-share: no request at all

    def test_revoked_share_is_reactivated_not_duplicated(self) -> None:
        row = share_row(revoked_at="2026-11-19T11:00:00+00:00")
        fake = FakePostgrest((200, [row]), (200, [row | {"revoked_at": None}]))
        share = run(fake.store().create_share(CALLER, MENTOR))
        self.assertTrue(share.active)
        patch_request = fake.requests[1]
        self.assertEqual(patch_request.method, "PATCH")
        self.assertEqual(json.loads(patch_request.content), {"revoked_at": None})
        self.assertEqual(patch_request.url.params["learner_id"], f"eq.{LEARNER}")

    def test_revoke_sets_revoked_at(self) -> None:
        row = share_row()
        fake = FakePostgrest((200, [row]), (204, None))
        self.assertTrue(run(fake.store().revoke_share(CALLER, row["id"])))
        self.assertEqual(fake.requests[1].method, "PATCH")
        self.assertIsNotNone(json.loads(fake.requests[1].content)["revoked_at"])
        self.assertFalse(run(FakePostgrest((200, [])).store().revoke_share(CALLER, row["id"])))

    def test_viewer_needs_an_active_share_before_any_analysis_query(self) -> None:
        fake = FakePostgrest((200, []))
        self.assertIsNone(run(fake.store().shared_analyses(VIEWER, str(uuid.uuid4()))))
        self.assertEqual(len(fake.requests), 1)
        params = fake.requests[0].url.params
        self.assertEqual((params["viewer_id"], params["revoked_at"]), (f"eq.{MENTOR}", "is.null"))

        row = share_row()
        fake = FakePostgrest((200, [row]), (200, [analysis_row()]))
        learner, records = run(fake.store().shared_analyses(VIEWER, row["id"]))
        self.assertEqual((learner, len(records)), (LEARNER, 1))
        self.assertEqual(fake.requests[1].headers["authorization"], "Bearer viewer-access-token")

    def test_failures_become_fixed_errors(self) -> None:
        for response in ((500, {"message": "secret detail"}), (200, "not a list"), (0, httpx.ConnectError("down"))):
            with self.subTest(response=response[0]):
                with self.assertRaises(StoreUnavailable):
                    run(FakePostgrest(response).store().list_analyses(CALLER))
        with self.assertRaises(StoreDenied):
            run(FakePostgrest((401, {})).store().list_analyses(CALLER))


class SupabaseRouteTests(unittest.TestCase):
    """The endpoints on top of a mocked PostgREST: errors are fixed strings."""

    def setUp(self) -> None:
        env = {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123", "BRIDGE_DEV_FIXTURES": "true",
               "SUPABASE_URL": BASE, "SUPABASE_JWT_SECRET": SECRET}
        patcher = patch.dict(os.environ, env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        clock = patch.object(day1, "current_date", return_value=date(2026, 11, 17))
        clock.start()
        self.addCleanup(clock.stop)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def use(self, fake: FakePostgrest) -> None:
        patcher = patch.object(store_module, "configured_store", return_value=fake.store())
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_supabase_failure_is_503_without_details(self) -> None:
        self.use(FakePostgrest((500, {"message": "relation analyses: secret detail"})))
        response = self.client.get("/api/analyses", headers=auth(LEARNER))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Saving is temporarily unavailable."})

    def test_rls_refused_share_is_422(self) -> None:
        self.use(FakePostgrest((200, []), (403, {"code": "42501"})))
        response = self.client.post("/api/shares", json={"viewerId": MENTOR}, headers=auth(LEARNER))
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json(), {"detail": "Shares can go only to a mentor or company account."})

    def test_viewer_without_active_share_gets_404(self) -> None:
        self.use(FakePostgrest((200, [])))
        response = self.client.get(f"/api/shared-with-me/{uuid.uuid4()}/analyses", headers=auth(MENTOR, "mentor"))
        self.assertEqual(response.status_code, 404)


class InMemoryRuleTests(unittest.TestCase):
    def test_rules_match_the_policies(self) -> None:
        store = InMemoryStore()
        record = run(store.save_analysis(CALLER, NEW))
        stranger = Caller(user_id=str(uuid.uuid4()), role="learner", token="t")
        self.assertIsNone(run(store.get_analysis(stranger, record.id)))
        with self.assertRaises(ShareTargetRejected):
            run(store.create_share(CALLER, MENTOR))                       # role unknown yet
        self.assertIsNone(run(store.get_analysis(VIEWER, record.id)))   # owner endpoint, even for a viewer
        # VIEWER's verified token has now told the store its role is mentor.
        share = run(store.create_share(CALLER, MENTOR))
        self.assertEqual(run(store.shared_analyses(VIEWER, share.id))[1], [record])
        self.assertIsNone(run(store.shared_analyses(stranger, share.id)))
        self.assertTrue(run(store.revoke_share(CALLER, share.id)))
        self.assertIsNone(run(store.shared_analyses(VIEWER, share.id)))
        self.assertEqual(run(store.incoming_shares(VIEWER)), [])


class MigrationTests(unittest.TestCase):
    """Static checks on the SQL: RLS everywhere, (select auth.uid()), cascades, no user_metadata."""

    def setUp(self) -> None:
        self.files = sorted(MIGRATIONS.glob("*.sql"))
        self.sql = {path.name: path.read_text() for path in self.files}

    def test_every_created_table_enables_rls_and_cascades_from_auth_users(self) -> None:
        for name, sql in self.sql.items():
            for table in re.findall(r"create table public\.(\w+)", sql):
                with self.subTest(migration=name, table=table):
                    self.assertIn(f"alter table public.{table} enable row level security", sql)
            for reference in re.findall(r"references auth\.users \(id\)[^,\n]*", sql):
                self.assertIn("on delete cascade", reference)

    def test_policies_use_select_auth_uid_and_never_user_metadata(self) -> None:
        for name, sql in self.sql.items():
            with self.subTest(migration=name):
                code = "\n".join(line.split("--")[0] for line in sql.splitlines())
                self.assertNotRegex(code, r"(?<!select )auth\.uid\(\)\s*(=|<>)")
                self.assertNotIn("user_meta", code)

    def test_badges_table_shape_and_write_lock(self) -> None:
        sql = self.sql["20261119000100_badges.sql"]
        for column in ("holder_id", "type", "scope", "not_covered", "evidence_ids", "reviewer", "rubric_version",
                       "issued_on", "expires_on", "status", "revoked_reason", "visibility", "pilot"):
            self.assertRegex(sql, rf"\n  {column} ")
        self.assertIn("check (status in ('active', 'renewal_due', 'revoked'))", sql)
        self.assertIn("visibility text not null default 'private'", sql)
        self.assertIn("revoke insert, update, delete, truncate on public.badges from anon, authenticated", sql)
        self.assertNotRegex(sql, r"for (insert|update|delete|all)")

    def test_existing_migration_is_unchanged_by_new_files(self) -> None:
        self.assertEqual(self.files[0].name, "20261117000000_auth_roles_and_sharing.sql")
        self.assertTrue(all(path.name > self.files[0].name for path in self.files[1:]))


if __name__ == "__main__":
    unittest.main()
