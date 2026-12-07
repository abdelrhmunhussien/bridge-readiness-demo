#!/usr/bin/env python3
"""Link a listed mentor to their BRIDGE (Supabase) account. Operator only.

There is no admin panel this sprint (AGENTS.md section 9). The mentor signs up at
/sign-up themselves (they start as a learner), tells the founder the email they
used, and the founder runs this script from their own machine:

    export SUPABASE_URL=https://<project>.supabase.co     # https only
    export SUPABASE_SERVICE_ROLE_KEY=...                  # never printed

    python scripts/link_mentor.py link --mentor <slug> --email <email> [--dry-run]
    python scripts/link_mentor.py unlink --mentor <slug> [--yes]
    python scripts/link_mentor.py status

``link`` finds the auth user by email through the Supabase Auth admin API, sets
``app_metadata.bridge_role = "mentor"`` (other app_metadata keys are kept) and
writes the user id as ``account_id`` for that slug in data/mentors_directory.json.
Commit that file and redeploy. ``unlink`` clears ``account_id`` and sets the role
back to ``learner``. ``status`` reports linked mentors whose account is gone or no
longer has the mentor role.

This script never creates accounts and never sends emails (no invite endpoint).
The email is used only for the lookup: it is never written to a file or a log,
and output shows it masked. Keys, tokens and user objects are never printed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Callable, TextIO
from urllib.parse import urlsplit

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.mentors import Mentor  # noqa: E402

DIRECTORY = Path(__file__).resolve().parent.parent / "data" / "mentors_directory.json"
PER_PAGE = 200
MAX_PAGES = 500
RELOGIN = ("The mentor must sign out of BRIDGE and sign in again so the new role "
           "appears in their token.")
NEVER = "This tool never creates accounts and never sends emails (no invite endpoint)."


class CliError(Exception):
    pass


# --- environment and HTTP ---------------------------------------------------------

def supabase_url() -> str:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname:
        raise CliError("SUPABASE_URL must be set to an https:// URL.")
    return url


def service_key() -> str:
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not key:
        raise CliError("Set SUPABASE_SERVICE_ROLE_KEY in the environment.")
    return key


class Admin:
    """Minimal Supabase Auth admin client. Errors never echo response bodies."""

    def __init__(self, transport: httpx.BaseTransport | None = None) -> None:
        base = supabase_url()
        key = service_key()
        self._client = httpx.Client(
            base_url=f"{base}/auth/v1", timeout=20.0, transport=transport,
            headers={"apikey": key, "Authorization": f"Bearer {key}", "Accept": "application/json"},
        )

    def close(self) -> None:
        self._client.close()

    def _request(self, method: str, path: str, **kwargs) -> httpx.Response:
        try:
            return self._client.request(method, path, **kwargs)
        except httpx.HTTPError:
            raise CliError("Could not reach Supabase Auth at SUPABASE_URL.") from None

    @staticmethod
    def _json(response: httpx.Response) -> dict:
        try:
            payload = response.json()
        except ValueError:
            payload = None
        if not isinstance(payload, dict):
            raise CliError(f"Supabase Auth returned an unexpected response ({response.status_code}).")
        return payload

    def find_by_email(self, email: str) -> list[dict]:
        wanted = email.strip().lower()
        found: list[dict] = []
        for page in range(1, MAX_PAGES + 1):
            response = self._request("GET", "/admin/users", params={"page": page, "per_page": PER_PAGE})
            if response.status_code != 200:
                raise CliError(f"Listing users failed ({response.status_code}).")
            users = self._json(response).get("users")
            if not isinstance(users, list):
                raise CliError("Supabase Auth returned an unexpected user list.")
            found.extend(u for u in users
                         if isinstance(u, dict) and str(u.get("email") or "").strip().lower() == wanted)
            if len(users) < PER_PAGE:
                return found
        raise CliError("Too many users to search; stopped after the page limit.")

    def get(self, user_id: str) -> dict | None:
        response = self._request("GET", f"/admin/users/{user_id}")
        if response.status_code == 404:
            return None
        if response.status_code != 200:
            raise CliError(f"Reading the account failed ({response.status_code}).")
        return self._json(response)

    def set_role(self, user: dict, role: str) -> None:
        metadata = dict(user.get("app_metadata") or {})
        metadata["bridge_role"] = role
        response = self._request("PUT", f"/admin/users/{user['id']}", json={"app_metadata": metadata})
        if response.status_code != 200:
            raise CliError(f"Updating the role failed ({response.status_code}).")


# --- directory --------------------------------------------------------------------

def load_directory(path: Path) -> list[dict]:
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise CliError(f"Could not read {path.name}.") from None
    if not isinstance(rows, list):
        raise CliError(f"{path.name} must hold a list of mentors.")
    return rows


def save_directory(path: Path, rows: list[dict]) -> None:
    for row in rows:   # validate every row before writing anything
        Mentor.model_validate({k: v for k, v in row.items() if k != "photo_url"})
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def find_row(rows: list[dict], slug: str) -> dict:
    for row in rows:
        if row.get("id") == slug:
            return row
    raise CliError(f"Unknown mentor slug: {slug}")


def mask_email(email: str) -> str:
    local, _, domain = email.strip().partition("@")
    return f"{local[:1]}***@{domain}" if local and domain else "***"


def role_of(user: dict) -> str | None:
    metadata = user.get("app_metadata")
    return metadata.get("bridge_role") if isinstance(metadata, dict) else None


# --- commands ---------------------------------------------------------------------

def cmd_link(args, admin: Admin, path: Path, say: Callable[[str], None]) -> None:
    rows = load_directory(path)
    row = find_row(rows, args.mentor)
    if "@" not in args.email:
        raise CliError("--email does not look like an email address.")
    masked = mask_email(args.email)

    matches = admin.find_by_email(args.email)
    if not matches:
        raise CliError(f"No account found for {masked}. The mentor must sign up at /sign-up first.")
    if len(matches) > 1:
        raise CliError(f"More than one account matches {masked}; refusing to guess.")
    user = matches[0]
    user_id = str(user.get("id") or "")
    if not user_id:
        raise CliError("The matching account has no id.")

    for other in rows:
        if other.get("id") != args.mentor and str(other.get("account_id") or "") == user_id:
            raise CliError(f"That account is already linked to mentor {other['id']}. Unlink it first.")
    current = row.get("account_id")
    if current and str(current) != user_id:
        raise CliError(f"{args.mentor} is already linked to a different account. Unlink it first.")
    role = role_of(user)
    if role not in (None, "learner", "mentor"):
        raise CliError(f"That account has role '{role}'; only learner accounts can be linked as mentors.")

    say(f"mentor: {args.mentor}")
    say(f"email:  {masked}")
    if args.dry_run:
        changes = []
        if role != "mentor":
            changes.append(f"set bridge_role {role or 'learner (default)'} -> mentor")
        if str(current or "") != user_id:
            changes.append("write account_id in data/mentors_directory.json")
        say("dry run, nothing written. Would: " + ("; ".join(changes) if changes else "nothing (already linked)."))
        return

    if role != "mentor":
        admin.set_role(user, "mentor")
    row["account_id"] = user_id
    save_directory(path, rows)
    say("outcome: linked (bridge_role = mentor, account_id written).")
    say("Next: commit data/mentors_directory.json and redeploy.")
    say(RELOGIN)


def cmd_unlink(args, admin: Admin, path: Path, say: Callable[[str], None]) -> None:
    rows = load_directory(path)
    row = find_row(rows, args.mentor)
    account = str(row.get("account_id") or "")
    if not account:
        raise CliError(f"{args.mentor} is not linked.")
    say(f"mentor: {args.mentor}")
    if not args.yes:
        say("Would: clear account_id in data/mentors_directory.json and set bridge_role back to learner.")
        say("Nothing changed. Re-run with --yes to confirm.")
        return
    user = admin.get(account)
    if user is None:
        say("The account no longer exists; only the directory entry is cleared.")
    elif role_of(user) == "mentor":
        admin.set_role(user, "learner")
    row.pop("account_id", None)
    save_directory(path, rows)
    say("outcome: unlinked (account_id cleared, bridge_role = learner).")
    say("Next: commit data/mentors_directory.json and redeploy.")


def cmd_status(args, admin: Admin, path: Path, say: Callable[[str], None]) -> None:
    rows = load_directory(path)
    linked = [r for r in rows if r.get("account_id")]
    say(f"mentors: {len(rows)}  linked: {len(linked)}  unlinked: {len(rows) - len(linked)}")
    seen: dict[str, str] = {}
    drift = 0
    for row in linked:
        account = str(row["account_id"])
        user = admin.get(account)
        if user is None:
            state = "DRIFT: account no longer exists"
        elif role_of(user) != "mentor":
            state = f"DRIFT: bridge_role is {role_of(user) or 'unset (learner)'}, not mentor"
        else:
            state = "ok"
        if account in seen:
            state = f"DRIFT: same account as {seen[account]}"
        seen.setdefault(account, row["id"])
        drift += state != "ok"
        say(f"  {row['id']}: {state}")
    say(f"drift: {drift}")


def run(argv: list[str], *, transport: httpx.BaseTransport | None = None,
        directory: Path = DIRECTORY, out: TextIO = sys.stdout, err: TextIO = sys.stderr) -> int:
    parser = argparse.ArgumentParser(
        prog="link_mentor.py",
        description="Link a listed BRIDGE mentor to their own Supabase account. " + NEVER,
        epilog="Needs SUPABASE_URL (https) and SUPABASE_SERVICE_ROLE_KEY in the environment. "
               "The email is used only for lookup and is never stored or logged.",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    link = sub.add_parser("link", help="Set bridge_role=mentor and write account_id. " + NEVER)
    link.add_argument("--mentor", required=True, help="Mentor slug from data/mentors_directory.json")
    link.add_argument("--email", required=True, help="Email the mentor signed up with (lookup only, never stored)")
    link.add_argument("--dry-run", action="store_true", help="Show what would change; write nothing")
    unlink = sub.add_parser("unlink", help="Clear account_id and set bridge_role back to learner.")
    unlink.add_argument("--mentor", required=True)
    unlink.add_argument("--yes", action="store_true", help="Confirm; without it only the plan is printed")
    sub.add_parser("status", help="Linked/unlinked counts and role drift for linked mentors.")
    args = parser.parse_args(argv)

    def say(line: str) -> None:
        out.write(line + "\n")

    commands = {"link": cmd_link, "unlink": cmd_unlink, "status": cmd_status}
    admin = None
    try:
        admin = Admin(transport)
        commands[args.command](args, admin, directory, say)
    except CliError as error:
        err.write(f"error: {error}\n")
        return 1
    finally:
        if admin is not None:
            admin.close()
    return 0


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:]))
