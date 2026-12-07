"""Operator CLI for market signals (PROJECT_BRIEF.md "Market signals contract").

There is no admin panel this sprint (AGENTS.md section 9). This script calls the
FastAPI backend directly with the operator header ``X-Bridge-Admin-Secret``, read
from the environment variable ``BRIDGE_ADMIN_SECRET``. The secret is never printed.

    export BRIDGE_API_URL=http://127.0.0.1:8000        # FastAPI, not the Next.js site
    export BRIDGE_ADMIN_SECRET=...                      # at least 32 bytes, same as the backend

    python scripts/market_admin.py add-signal signals.json   # one signal object or a list
    python scripts/market_admin.py list signals --role amazon-10597471
    python scripts/market_admin.py propose --role amazon-10597471 [--region "Cairo, Egypt"] [--min-mentions 2]
    python scripts/market_admin.py list proposals --role amazon-10597471
    python scripts/market_admin.py approve <proposal-id> --reviewer "Your name" --note "Why, for students"
    python scripts/market_admin.py versions --role amazon-10597471   # the public list students see

The approval note becomes the public ``changeNote`` (10 to 500 characters). Students
read it: no private names and no confidential employer details. Contributor names
stay in the signal (operator only); write "Engineering manager, fintech", not a name,
unless the person consented.

The secret is sent only over https, or over http to localhost / 127.0.0.1.
"""

import argparse
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

import httpx

DEFAULT_URL = "http://127.0.0.1:8000"
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
NOTE_RULE = "The note is public (changeNote): no private names or confidential employer details."


class CliError(Exception):
    pass


def base_url() -> str:
    url = os.environ.get("BRIDGE_API_URL", DEFAULT_URL).strip().rstrip("/")
    parts = urlsplit(url)
    if parts.scheme == "https" or (parts.scheme == "http" and parts.hostname in LOCAL_HOSTS):
        return url
    raise CliError("BRIDGE_API_URL must be https://, or http:// to localhost / 127.0.0.1.")


def admin_headers() -> dict[str, str]:
    secret = os.environ.get("BRIDGE_ADMIN_SECRET", "")
    if len(secret.encode("utf-8")) < 32:
        raise CliError("Set BRIDGE_ADMIN_SECRET (at least 32 bytes, the same value as the backend).")
    return {"X-Bridge-Admin-Secret": secret, "Accept": "application/json"}


def call(method: str, path: str, *, admin: bool = True, body=None, params=None,
         transport: httpx.BaseTransport | None = None) -> dict:
    headers = admin_headers() if admin else {"Accept": "application/json"}
    try:
        with httpx.Client(base_url=base_url(), timeout=20.0, transport=transport) as client:
            response = client.request(method, path, headers=headers, json=body, params=params)
    except httpx.HTTPError:
        raise CliError("Could not reach the backend at BRIDGE_API_URL.") from None
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    if response.status_code >= 400:
        detail = payload.get("detail") if isinstance(payload, dict) else None
        if not isinstance(detail, str):
            detail = "Request was not accepted." if response.status_code == 422 else "Request failed."
        raise CliError(f"{response.status_code}: {detail}")
    return payload


def _load_signals(path: str) -> list[dict]:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise CliError("The signal file could not be read as JSON.") from None
    signals = data if isinstance(data, list) else [data]
    if not signals or not all(isinstance(item, dict) for item in signals):
        raise CliError("The signal file must hold one signal object or a list of them.")
    return signals


def run(argv: list[str], *, transport: httpx.BaseTransport | None = None, out=sys.stdout) -> int:
    parser = argparse.ArgumentParser(prog="market_admin.py", description="BRIDGE market-signal operator CLI.")
    sub = parser.add_subparsers(dest="command", required=True)

    add = sub.add_parser("add-signal", help="Record signals from a JSON file (object or list).")
    add.add_argument("file")

    lst = sub.add_parser("list", help="List signals or proposals.")
    lst.add_argument("what", choices=["signals", "proposals"])
    lst.add_argument("--role")
    lst.add_argument("--region")

    prop = sub.add_parser("propose", help="Build an inert proposal for a role.")
    prop.add_argument("--role", required=True)
    prop.add_argument("--region")
    prop.add_argument("--min-mentions", type=int, default=2)

    appr = sub.add_parser("approve", help="Approve a proposal; appends a new requirement-set version.")
    appr.add_argument("proposal_id")
    appr.add_argument("--reviewer", required=True)
    appr.add_argument("--note", required=True, help=NOTE_RULE)

    vers = sub.add_parser("versions", help="Show the public version list for a role.")
    vers.add_argument("--role", required=True)

    args = parser.parse_args(argv)

    def show(payload) -> None:
        out.write(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")

    try:
        if args.command == "add-signal":
            for signal in _load_signals(args.file):
                show(call("POST", "/api/market-signals", body=signal, transport=transport))
        elif args.command == "list":
            if args.what == "signals":
                params = {k: v for k, v in (("roleId", args.role), ("region", args.region)) if v}
                show(call("GET", "/api/market-signals", params=params, transport=transport))
            else:
                params = {"roleId": args.role} if args.role else None
                show(call("GET", "/api/requirement-proposals", params=params, transport=transport))
        elif args.command == "propose":
            body = {"roleId": args.role, "minMentions": args.min_mentions}
            if args.region:
                body["region"] = args.region
            show(call("POST", "/api/requirement-proposals", body=body, transport=transport))
        elif args.command == "approve":
            out.write(NOTE_RULE + "\n")
            show(call("POST", f"/api/requirement-proposals/{args.proposal_id}/approve",
                      body={"reviewer": args.reviewer, "note": args.note}, transport=transport))
        elif args.command == "versions":
            show(call("GET", f"/api/roles/{args.role}/requirement-sets", admin=False, transport=transport))
    except CliError as error:
        sys.stderr.write(f"error: {error}\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:]))
