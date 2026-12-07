"""scripts/link_mentor.py: linking a listed mentor to their Supabase account.

Supabase Auth is a mocked httpx transport holding synthetic users; the real Supabase is
never called. The directory is a temporary copy of data/mentors_directory.json, so the
committed file is never touched. Run from the repo root: python -m unittest discover -s tests -v
"""

import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import link_mentor  # noqa: E402
from data import mentors as mentor_data  # noqa: E402
from routes import analyze_readiness as app_module  # noqa: E402
from services import usage  # noqa: E402


REAL_DIRECTORY = Path(mentor_data.__file__).with_name("mentors_directory.json")
SLUG = "bitroot-e62b4c00f6c1"
OTHER_SLUG = "bitroot-79df1adfbe44"
USER_A = "00000000-0000-0000-0000-0000000000a1"
USER_B = "00000000-0000-0000-0000-0000000000b2"
EMAIL_A = "Synthetic.Mentor@example.com"
EMAIL_B = "other.person@example.org"
KEY = "synthetic-service-role-key-never-real-0123456789"
ENV = {"SUPABASE_URL": "https://synthetic-project.supabase.co", "SUPABASE_SERVICE_ROLE_KEY": KEY}


class FakeAuth:
    """In-memory Supabase Auth admin API (list with pagination, get, update)."""

    def __init__(self, users: list[dict]) -> None:
        self.users = {u["id"]: u for u in users}
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        assert request.headers["apikey"] == KEY
        assert request.headers["authorization"] == f"Bearer {KEY}"
        path = request.url.path
        if request.method == "GET" and path == "/auth/v1/admin/users":
            page = int(request.url.params["page"])
            per_page = int(request.url.params["per_page"])
            users = list(self.users.values())[(page - 1) * per_page: page * per_page]
            return httpx.Response(200, json={"users": users, "aud": "authenticated"})
        if path.startswith("/auth/v1/admin/users/"):
            user = self.users.get(path.rsplit("/", 1)[1])
            if user is None:
                return httpx.Response(404, json={"msg": "User not found"})
            if request.method == "GET":
                return httpx.Response(200, json=user)
            if request.method == "PUT":
                user["app_metadata"] = json.loads(request.content)["app_metadata"]
                return httpx.Response(200, json=user)
        return httpx.Response(405)

    @property
    def writes(self) -> list[httpx.Request]:
        return [r for r in self.requests if r.method != "GET"]


def user(user_id: str, email: str, **app_metadata) -> dict:
    return {"id": user_id, "email": email, "aud": "authenticated",
            "app_metadata": {"provider": "email", "providers": ["email"], **app_metadata},
            "user_metadata": {"bridge_role": "company"}}


class Base(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, ENV, clear=True)
        env.start()
        self.addCleanup(env.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name) / "mentors_directory.json"
        shutil.copyfile(REAL_DIRECTORY, self.directory)
        self.original = self.directory.read_text(encoding="utf-8")
        self.auth = FakeAuth([user(USER_A, EMAIL_A), user(USER_B, EMAIL_B, bridge_role="learner")])

    def run_cli(self, *argv: str) -> tuple[int, str, str]:
        out, err = io.StringIO(), io.StringIO()
        code = link_mentor.run(list(argv), transport=httpx.MockTransport(self.auth),
                               directory=self.directory, out=out, err=err)
        return code, out.getvalue(), err.getvalue()

    def rows(self) -> dict[str, dict]:
        return {r["id"]: r for r in json.loads(self.directory.read_text(encoding="utf-8"))}

    def assert_private(self, *texts: str) -> None:
        for text in texts:
            for secret in (KEY, EMAIL_A, EMAIL_A.lower(), EMAIL_B, USER_A, USER_B, "Bearer"):
                self.assertNotIn(secret, text)


class LinkTests(Base):
    def test_link_sets_role_and_account_id(self) -> None:
        code, out, err = self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A.lower())
        self.assertEqual((code, err), (0, ""))
        self.assertEqual(self.auth.users[USER_A]["app_metadata"]["bridge_role"], "mentor")
        rows = self.rows()
        self.assertEqual(rows[SLUG]["account_id"], USER_A)
        self.assertEqual(list(rows[SLUG])[-1], "account_id")
        self.assertEqual(sum("account_id" in r for r in rows.values()), 1)
        self.assertIn(SLUG, out)
        self.assertIn("s***@example.com", out)
        self.assertIn("sign out", out)
        self.assert_private(out, err)

    def test_link_preserves_other_app_metadata_and_never_touches_user_metadata(self) -> None:
        self.auth.users[USER_A]["app_metadata"]["custom_flag"] = 7
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        [put] = self.auth.writes
        self.assertEqual(json.loads(put.content), {"app_metadata": {
            "provider": "email", "providers": ["email"], "custom_flag": 7, "bridge_role": "mentor"}})

    def test_file_format_is_unchanged_except_for_the_new_field(self) -> None:
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        written = self.directory.read_text(encoding="utf-8")
        rows = json.loads(written)
        self.assertEqual(written, json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
        for row in rows:
            row.pop("account_id", None)
        self.assertEqual(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", self.original)

    def test_email_is_never_written_to_the_directory(self) -> None:
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        text = self.directory.read_text(encoding="utf-8").lower()
        self.assertNotIn(EMAIL_A.lower(), text)
        self.assertNotIn("example.com", text)

    def test_relinking_the_same_account_is_idempotent(self) -> None:
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        code, _, _ = self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        self.assertEqual(code, 0)
        self.assertEqual(len(self.auth.writes), 1)   # role already mentor: no second PUT

    def test_paginates_to_find_the_user(self) -> None:
        filler = [user(f"00000000-0000-0000-0000-{i:012d}", f"filler{i}@example.net") for i in range(450)]
        self.auth = FakeAuth(filler + [user(USER_A, EMAIL_A)])
        code, _, err = self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        self.assertEqual((code, err), (0, ""))
        pages = [r.url.params["page"] for r in self.auth.requests if r.url.path == "/auth/v1/admin/users"]
        self.assertEqual(pages, ["1", "2", "3"])

    def test_dry_run_writes_nothing(self) -> None:
        code, out, err = self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A, "--dry-run")
        self.assertEqual((code, err), (0, ""))
        self.assertIn("dry run", out)
        self.assertIn("-> mentor", out)
        self.assertEqual(self.auth.writes, [])
        self.assertNotIn("bridge_role", self.auth.users[USER_A]["app_metadata"])
        self.assertEqual(self.directory.read_text(encoding="utf-8"), self.original)
        self.assert_private(out, err)


class RefusalTests(Base):
    def assert_refused(self, *argv: str, message: str) -> None:
        code, out, err = self.run_cli(*argv)
        self.assertEqual(code, 1)
        self.assertIn(message, err)
        self.assertEqual(self.auth.writes, [])
        self.assertEqual(self.directory.read_text(encoding="utf-8"), self.original)
        self.assert_private(out, err)

    def test_unknown_slug(self) -> None:
        self.assert_refused("link", "--mentor", "no-such-mentor", "--email", EMAIL_A, message="Unknown mentor slug")

    def test_no_matching_account(self) -> None:
        self.assert_refused("link", "--mentor", SLUG, "--email", "nobody@example.com", message="No account found")

    def test_multiple_matching_accounts(self) -> None:
        self.auth.users[USER_B]["email"] = EMAIL_A.upper()
        self.assert_refused("link", "--mentor", SLUG, "--email", EMAIL_A, message="More than one account")

    def test_account_already_linked_to_another_slug(self) -> None:
        rows = json.loads(self.original)
        next(r for r in rows if r["id"] == OTHER_SLUG)["account_id"] = USER_A
        self.directory.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.original = self.directory.read_text(encoding="utf-8")
        self.assert_refused("link", "--mentor", SLUG, "--email", EMAIL_A, message=f"already linked to mentor {OTHER_SLUG}")

    def test_slug_already_linked_to_a_different_account(self) -> None:
        rows = json.loads(self.original)
        next(r for r in rows if r["id"] == SLUG)["account_id"] = USER_B
        self.directory.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        self.original = self.directory.read_text(encoding="utf-8")
        self.assert_refused("link", "--mentor", SLUG, "--email", EMAIL_A, message="different account")

    def test_company_account_is_not_converted(self) -> None:
        self.auth.users[USER_A]["app_metadata"]["bridge_role"] = "company"
        self.assert_refused("link", "--mentor", SLUG, "--email", EMAIL_A, message="role 'company'")

    def test_non_https_url(self) -> None:
        for url in ("http://synthetic-project.supabase.co", "http://127.0.0.1:54321", "ftp://x", ""):
            with self.subTest(url=url), patch.dict(os.environ, {"SUPABASE_URL": url}):
                self.assert_refused("link", "--mentor", SLUG, "--email", EMAIL_A, message="https://")
        self.assertEqual(self.auth.requests, [])

    def test_missing_service_key(self) -> None:
        with patch.dict(os.environ, {"SUPABASE_SERVICE_ROLE_KEY": ""}):
            self.assert_refused("link", "--mentor", SLUG, "--email", EMAIL_A, message="SUPABASE_SERVICE_ROLE_KEY")

    def test_supabase_error_body_is_not_echoed(self) -> None:
        def failing(request: httpx.Request) -> httpx.Response:
            return httpx.Response(500, json={"msg": f"boom {EMAIL_A} {KEY}"})
        out, err = io.StringIO(), io.StringIO()
        code = link_mentor.run(["link", "--mentor", SLUG, "--email", EMAIL_A],
                               transport=httpx.MockTransport(failing), directory=self.directory, out=out, err=err)
        self.assertEqual(code, 1)
        self.assertIn("(500)", err.getvalue())
        self.assert_private(out.getvalue(), err.getvalue())

    def test_help_says_it_never_creates_accounts_or_sends_emails(self) -> None:
        out = io.StringIO()
        with patch("sys.stdout", out), self.assertRaises(SystemExit):
            link_mentor.run(["--help"])
        self.assertIn("never creates accounts and never sends emails", " ".join(out.getvalue().split()))


class UnlinkTests(Base):
    def setUp(self) -> None:
        super().setUp()
        self.auth.users[USER_A]["app_metadata"]["custom_flag"] = 7
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        self.linked = self.directory.read_text(encoding="utf-8")
        self.auth.requests.clear()

    def test_unlink_requires_yes(self) -> None:
        code, out, err = self.run_cli("unlink", "--mentor", SLUG)
        self.assertEqual((code, err), (0, ""))
        self.assertIn("--yes", out)
        self.assertEqual(self.auth.writes, [])
        self.assertEqual(self.directory.read_text(encoding="utf-8"), self.linked)
        self.assertEqual(self.auth.users[USER_A]["app_metadata"]["bridge_role"], "mentor")

    def test_unlink_with_yes_clears_account_and_restores_learner(self) -> None:
        code, out, err = self.run_cli("unlink", "--mentor", SLUG, "--yes")
        self.assertEqual((code, err), (0, ""))
        self.assertEqual(self.directory.read_text(encoding="utf-8"), self.original)
        self.assertEqual(self.auth.users[USER_A]["app_metadata"],
                         {"provider": "email", "providers": ["email"], "custom_flag": 7, "bridge_role": "learner"})
        self.assert_private(out, err)

    def test_unlink_when_the_account_is_gone(self) -> None:
        del self.auth.users[USER_A]
        code, out, _ = self.run_cli("unlink", "--mentor", SLUG, "--yes")
        self.assertEqual(code, 0)
        self.assertIn("no longer exists", out)
        self.assertEqual(self.directory.read_text(encoding="utf-8"), self.original)

    def test_unlink_an_unlinked_mentor_is_refused(self) -> None:
        code, _, err = self.run_cli("unlink", "--mentor", OTHER_SLUG, "--yes")
        self.assertEqual(code, 1)
        self.assertIn("not linked", err)


class StatusTests(Base):
    def test_status_reports_counts_and_drift(self) -> None:
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        self.run_cli("link", "--mentor", OTHER_SLUG, "--email", EMAIL_B)
        code, out, err = self.run_cli("status")
        self.assertEqual((code, err), (0, ""))
        self.assertIn("mentors: 36  linked: 2  unlinked: 34", out)
        self.assertIn(f"{SLUG}: ok", out)
        self.assertIn("drift: 0", out)

        self.auth.users[USER_A]["app_metadata"]["bridge_role"] = "learner"
        del self.auth.users[USER_B]
        self.auth.requests.clear()
        _, out, err = self.run_cli("status")
        self.assertIn(f"{SLUG}: DRIFT: bridge_role is learner", out)
        self.assertIn(f"{OTHER_SLUG}: DRIFT: account no longer exists", out)
        self.assertIn("drift: 2", out)
        self.assertEqual(self.auth.writes, [])   # status never changes anything
        self.assert_private(out, err)


class ApiAfterLinkTests(Base):
    def test_get_mentors_shows_can_receive_shares_and_never_account_id(self) -> None:
        self.run_cli("link", "--mentor", SLUG, "--email", EMAIL_A)
        with patch.object(mentor_data, "_DIRECTORY_PATH", self.directory):
            mentors = mentor_data._load_directory()
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        with patch.object(mentor_data, "MENTORS", mentors), TestClient(app_module.app) as client:
            response = client.get("/api/mentors")
        self.assertEqual(response.status_code, 200)
        cards = {c["id"]: c for c in response.json()["mentors"]}
        self.assertEqual(len(cards), 36)
        self.assertTrue(cards[SLUG]["canReceiveShares"])
        self.assertEqual([i for i, c in cards.items() if c["canReceiveShares"]], [SLUG])
        self.assertNotIn(USER_A, response.text)
        self.assertNotIn("account_id", response.text)
        self.assertNotIn("accountId", response.text)


if __name__ == "__main__":
    unittest.main()
