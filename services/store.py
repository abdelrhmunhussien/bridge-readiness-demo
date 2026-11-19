"""Storage for saved analyses, learner-controlled shares and mentor review requests.

PROJECT_BRIEF.md "Storage and sharing contract". Two implementations of ``Store``:

- ``InMemoryStore``: tests and local runs (``BRIDGE_MEMORY_STORE=true``). Mirrors the
  row-level security rules of ``supabase/migrations/`` in plain Python.
- ``SupabaseStore``: PostgREST over httpx. Every read, delete and share call carries
  the caller's own access token, so row-level security decides what they see. Only
  inserting a saved analysis uses the service-role key, after the server has verified
  signatures and recomputed the views (users have no insert grant on ``analyses``).

Privacy: nothing here logs. Errors raised to routes carry no response bodies, tokens,
keys or user content.
"""

import itertools
import os
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from functools import lru_cache
from typing import Protocol
from uuid import uuid4

import httpx
from fastapi import Depends, HTTPException, Request

from services.auth import NOT_ALLOWED, CurrentUser, Role, _bearer, require_role


NOT_CONFIGURED = "Saving is not configured."
UNAVAILABLE = "Saving is temporarily unavailable."
SHARE_VIEWER_ROLES: tuple[Role, ...] = ("mentor", "company")


# --------------------------------------------------------------------------- records

@dataclass(frozen=True)
class Caller:
    """A verified user plus their raw token (forwarded so row-level security applies)."""
    user_id: str
    role: Role
    token: str = field(repr=False)


@dataclass(frozen=True)
class NewAnalysis:
    role_id: str
    requirement_version: int
    role: dict
    views: dict
    rule_versions: dict
    evidence: list[dict]
    links: list[dict]


@dataclass(frozen=True)
class AnalysisRecord:
    id: str
    user_id: str
    created_at: str
    role: dict
    views: dict
    rule_versions: dict
    evidence: list[dict] = field(default_factory=list)
    links: list[dict] = field(default_factory=list)


@dataclass(frozen=True)
class ShareRecord:
    id: str
    learner_id: str
    viewer_id: str
    created_at: str
    revoked_at: str | None

    @property
    def active(self) -> bool:
        return self.revoked_at is None


class StoreError(RuntimeError):
    """Base class. Messages are fixed; never include response bodies."""


class StoreUnavailable(StoreError):
    pass


class StoreDenied(StoreError):
    pass


class ShareTargetRejected(StoreError):
    """The viewer is not a mentor or company account (or is the learner)."""


class Store(Protocol):
    async def save_analysis(self, caller: Caller, analysis: NewAnalysis) -> AnalysisRecord: ...
    async def list_analyses(self, caller: Caller) -> list[AnalysisRecord]: ...
    async def get_analysis(self, caller: Caller, analysis_id: str) -> AnalysisRecord | None: ...
    async def delete_analysis(self, caller: Caller, analysis_id: str) -> bool: ...
    async def create_share(self, caller: Caller, viewer_id: str) -> ShareRecord: ...
    async def list_shares(self, caller: Caller) -> list[ShareRecord]: ...
    async def revoke_share(self, caller: Caller, share_id: str) -> bool: ...
    async def incoming_shares(self, caller: Caller) -> list[ShareRecord]: ...
    async def shared_analyses(self, caller: Caller, share_id: str) -> tuple[str, list[AnalysisRecord]] | None:
        """(learnerId, analyses) through an active share to the caller; None otherwise."""
        ...


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# --------------------------------------------------------------------------- in memory

class InMemoryStore:
    """Process-local store with the same access rules as the Supabase policies."""

    def __init__(self) -> None:
        self._analyses: dict[str, tuple[int, AnalysisRecord]] = {}
        self._shares: dict[str, tuple[int, ShareRecord]] = {}
        # Stands in for auth.users.raw_app_meta_data.bridge_role: learned from verified
        # callers (tokens) or registered by tests.
        self._roles: dict[str, Role] = {}
        self._seq = itertools.count()

    def register_user(self, user_id: str, role: Role) -> None:
        self._roles[user_id] = role

    def _see(self, caller: Caller) -> None:
        self._roles[caller.user_id] = caller.role

    @staticmethod
    def _newest_first(rows: dict) -> list:
        return [record for _, record in sorted(rows.values(), key=lambda pair: pair[0], reverse=True)]

    async def save_analysis(self, caller: Caller, analysis: NewAnalysis) -> AnalysisRecord:
        self._see(caller)
        record = AnalysisRecord(
            id=str(uuid4()), user_id=caller.user_id, created_at=_now(), role=analysis.role,
            views=analysis.views, rule_versions=analysis.rule_versions,
            evidence=analysis.evidence, links=analysis.links,
        )
        self._analyses[record.id] = (next(self._seq), record)
        return record

    async def list_analyses(self, caller: Caller) -> list[AnalysisRecord]:
        self._see(caller)
        return [r for r in self._newest_first(self._analyses) if r.user_id == caller.user_id]

    async def get_analysis(self, caller: Caller, analysis_id: str) -> AnalysisRecord | None:
        self._see(caller)
        pair = self._analyses.get(analysis_id)
        return pair[1] if pair and pair[1].user_id == caller.user_id else None

    async def delete_analysis(self, caller: Caller, analysis_id: str) -> bool:
        if await self.get_analysis(caller, analysis_id) is None:
            return False
        del self._analyses[analysis_id]
        return True

    async def create_share(self, caller: Caller, viewer_id: str) -> ShareRecord:
        self._see(caller)
        if viewer_id == caller.user_id or self._roles.get(viewer_id) not in SHARE_VIEWER_ROLES:
            raise ShareTargetRejected()
        for seq, share in self._shares.values():
            if share.learner_id == caller.user_id and share.viewer_id == viewer_id:
                if not share.active:
                    share = replace(share, revoked_at=None)
                    self._shares[share.id] = (seq, share)
                return share
        share = ShareRecord(id=str(uuid4()), learner_id=caller.user_id, viewer_id=viewer_id,
                            created_at=_now(), revoked_at=None)
        self._shares[share.id] = (next(self._seq), share)
        return share

    async def list_shares(self, caller: Caller) -> list[ShareRecord]:
        self._see(caller)
        return [s for s in self._newest_first(self._shares) if s.learner_id == caller.user_id]

    async def revoke_share(self, caller: Caller, share_id: str) -> bool:
        self._see(caller)
        pair = self._shares.get(share_id)
        if pair is None or pair[1].learner_id != caller.user_id:
            return False
        if pair[1].active:
            self._shares[share_id] = (pair[0], replace(pair[1], revoked_at=_now()))
        return True

    async def incoming_shares(self, caller: Caller) -> list[ShareRecord]:
        self._see(caller)
        return [s for s in self._newest_first(self._shares) if s.viewer_id == caller.user_id and s.active]

    async def shared_analyses(self, caller: Caller, share_id: str) -> tuple[str, list[AnalysisRecord]] | None:
        self._see(caller)
        pair = self._shares.get(share_id)
        if pair is None or pair[1].viewer_id != caller.user_id or not pair[1].active:
            return None
        learner = pair[1].learner_id
        return learner, [r for r in self._newest_first(self._analyses) if r.user_id == learner]


# --------------------------------------------------------------------------- Supabase

_ANALYSIS_COLUMNS = "id,user_id,created_at,role,views,rule_versions,evidence,links"
_ANALYSIS_SUMMARY_COLUMNS = "id,user_id,created_at,role,views,rule_versions"
_SHARE_COLUMNS = "id,learner_id,viewer_id,created_at,revoked_at"


class _Conflict(StoreError):
    pass


# Public name for other stores (a unique or primary key already exists).
StoreConflict = _Conflict


def _analysis(row: dict) -> AnalysisRecord:
    return AnalysisRecord(
        id=str(row["id"]), user_id=str(row["user_id"]), created_at=str(row["created_at"]),
        role=row.get("role") or {}, views=row.get("views") or {}, rule_versions=row.get("rule_versions") or {},
        evidence=row.get("evidence") or [], links=row.get("links") or [],
    )


def _share(row: dict) -> ShareRecord:
    revoked = row.get("revoked_at")
    return ShareRecord(
        id=str(row["id"]), learner_id=str(row["learner_id"]), viewer_id=str(row["viewer_id"]),
        created_at=str(row["created_at"]), revoked_at=str(revoked) if revoked is not None else None,
    )


class PostgrestClient:
    """The one HTTP path to Supabase PostgREST, shared by every Supabase-backed store.

    ``token=None`` sends the service-role key; otherwise the anon key plus the user's
    own access token, so row-level security applies. Errors are fixed ``StoreError``s.
    """

    def __init__(self, url: str, anon_key: str, service_key: str, *,
                 transport: httpx.AsyncBaseTransport | None = None, timeout: float = 10.0) -> None:
        self._rest = f"{url.rstrip('/')}/rest/v1"
        self._anon_key = anon_key
        self._service_key = service_key
        self._transport = transport
        self._timeout = timeout

    async def request(self, method: str, table: str, *, token: str | None = None,
                      params: dict | None = None, body: object = None,
                      prefer: str | None = None) -> list[dict]:
        if token is None:   # service role
            key, bearer = self._service_key, self._service_key
        else:
            key, bearer = self._anon_key, token
        headers = {"apikey": key, "Authorization": f"Bearer {bearer}", "Accept": "application/json"}
        if prefer:
            headers["Prefer"] = prefer
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                response = await client.request(method, f"{self._rest}/{table}", params=params,
                                                json=body, headers=headers)
        except httpx.HTTPError:
            raise StoreUnavailable() from None
        if response.status_code in (401, 403):
            raise StoreDenied()
        if response.status_code == 409:
            raise _Conflict()
        if response.status_code >= 400:
            raise StoreUnavailable()
        if not response.content:
            return []
        try:
            data = response.json()
        except ValueError:
            raise StoreUnavailable() from None
        if isinstance(data, dict):
            data = [data]
        if not isinstance(data, list) or not all(isinstance(row, dict) for row in data):
            raise StoreUnavailable()
        return data


class SupabaseStore:
    """PostgREST client. Callers' tokens are forwarded so row-level security applies.

    Ids reaching filters are UUIDs (validated by the routes) or a verified token's
    subject, so no user text is ever placed in a filter expression.
    """

    def __init__(self, url: str, anon_key: str, service_key: str, *,
                 transport: httpx.AsyncBaseTransport | None = None, timeout: float = 10.0) -> None:
        self._client = PostgrestClient(url, anon_key, service_key, transport=transport, timeout=timeout)

    async def _request(self, method: str, table: str, *, caller: Caller | None = None,
                       params: dict | None = None, body: object = None,
                       prefer: str | None = None) -> list[dict]:
        # caller None = service role: only for inserting a recomputed analysis.
        return await self._client.request(method, table, token=caller.token if caller else None,
                                          params=params, body=body, prefer=prefer)

    async def save_analysis(self, caller: Caller, analysis: NewAnalysis) -> AnalysisRecord:
        rows = await self._request(
            "POST", "analyses", prefer="return=representation", params={"select": _ANALYSIS_COLUMNS},
            body={
                "user_id": caller.user_id, "role_id": analysis.role_id,
                "requirement_version": analysis.requirement_version, "role": analysis.role,
                "views": analysis.views, "rule_versions": analysis.rule_versions,
                "evidence": analysis.evidence, "links": analysis.links,
            },
        )
        if len(rows) != 1:
            raise StoreUnavailable()
        return _analysis(rows[0])

    async def list_analyses(self, caller: Caller) -> list[AnalysisRecord]:
        rows = await self._request("GET", "analyses", caller=caller, params={
            "select": _ANALYSIS_SUMMARY_COLUMNS, "user_id": f"eq.{caller.user_id}",
            "order": "created_at.desc", "limit": "200",
        })
        return [_analysis(row) for row in rows]

    async def get_analysis(self, caller: Caller, analysis_id: str) -> AnalysisRecord | None:
        # The explicit owner filter matters: row-level security would also let a
        # viewer with an active share read this row, but this is the owner endpoint.
        rows = await self._request("GET", "analyses", caller=caller, params={
            "select": _ANALYSIS_COLUMNS, "id": f"eq.{analysis_id}", "user_id": f"eq.{caller.user_id}",
        })
        return _analysis(rows[0]) if rows else None

    async def delete_analysis(self, caller: Caller, analysis_id: str) -> bool:
        rows = await self._request("DELETE", "analyses", caller=caller, prefer="return=representation", params={
            "select": "id", "id": f"eq.{analysis_id}", "user_id": f"eq.{caller.user_id}",
        })
        return bool(rows)

    async def _own_share(self, caller: Caller, **filters: str) -> ShareRecord | None:
        params = {"select": _SHARE_COLUMNS, "learner_id": f"eq.{caller.user_id}"}
        params.update({name: f"eq.{value}" for name, value in filters.items()})
        rows = await self._request("GET", "shares", caller=caller, params=params)
        return _share(rows[0]) if rows else None

    async def create_share(self, caller: Caller, viewer_id: str) -> ShareRecord:
        if viewer_id == caller.user_id:
            raise ShareTargetRejected()
        existing = await self._own_share(caller, viewer_id=viewer_id)
        try:
            if existing is None:
                try:
                    rows = await self._request(
                        "POST", "shares", caller=caller, prefer="return=representation",
                        params={"select": _SHARE_COLUMNS},
                        body={"learner_id": caller.user_id, "viewer_id": viewer_id},
                    )
                except _Conflict:   # created concurrently: use that row
                    existing = await self._own_share(caller, viewer_id=viewer_id)
                    if existing is None:
                        raise StoreUnavailable() from None
                else:
                    if len(rows) != 1:
                        raise StoreUnavailable()
                    return _share(rows[0])
            if existing.active:
                return existing
            # Re-activate. The restrictive update policy re-checks the viewer's role.
            rows = await self._request(
                "PATCH", "shares", caller=caller, prefer="return=representation",
                params={"select": _SHARE_COLUMNS, "id": f"eq.{existing.id}", "learner_id": f"eq.{caller.user_id}"},
                body={"revoked_at": None},
            )
        except StoreDenied:
            # Row-level security refused: the viewer is not a mentor or company account.
            raise ShareTargetRejected() from None
        if len(rows) != 1:
            raise StoreUnavailable()
        return _share(rows[0])

    async def list_shares(self, caller: Caller) -> list[ShareRecord]:
        rows = await self._request("GET", "shares", caller=caller, params={
            "select": _SHARE_COLUMNS, "learner_id": f"eq.{caller.user_id}", "order": "created_at.desc",
        })
        return [_share(row) for row in rows]

    async def revoke_share(self, caller: Caller, share_id: str) -> bool:
        share = await self._own_share(caller, id=share_id)
        if share is None:
            return False
        if share.active:
            await self._request(
                "PATCH", "shares", caller=caller,
                params={"id": f"eq.{share_id}", "learner_id": f"eq.{caller.user_id}"},
                body={"revoked_at": _now()},
            )
        return True

    async def incoming_shares(self, caller: Caller) -> list[ShareRecord]:
        rows = await self._request("GET", "shares", caller=caller, params={
            "select": _SHARE_COLUMNS, "viewer_id": f"eq.{caller.user_id}", "revoked_at": "is.null",
            "order": "created_at.desc",
        })
        return [_share(row) for row in rows]

    async def shared_analyses(self, caller: Caller, share_id: str) -> tuple[str, list[AnalysisRecord]] | None:
        rows = await self._request("GET", "shares", caller=caller, params={
            "select": _SHARE_COLUMNS, "id": f"eq.{share_id}", "viewer_id": f"eq.{caller.user_id}",
            "revoked_at": "is.null",
        })
        if not rows:
            return None
        learner = _share(rows[0]).learner_id
        # Row-level security re-checks the share on this query too, so a revoke that
        # lands between the two calls still returns nothing.
        analyses = await self._request("GET", "analyses", caller=caller, params={
            "select": _ANALYSIS_COLUMNS, "user_id": f"eq.{learner}", "order": "created_at.desc", "limit": "200",
        })
        return learner, [_analysis(row) for row in analyses]


# --------------------------------------------------------------------------- review requests
# PROJECT_BRIEF.md "Mentor review queue contract". Same pattern as ``Store``: an
# in-memory version that mirrors the row-level security of
# 20261119030000_review_requests.sql, and a PostgREST version that forwards the
# caller's own token. The precheck is stored as-is and never read for decisions.

@dataclass(frozen=True)
class NewReviewRequest:
    mentor_id: str
    skill: str
    sub_skill_id: str
    repo_url: str
    note: str
    precheck: dict | None


@dataclass(frozen=True)
class ReviewRequestRecord:
    id: str
    learner_id: str
    mentor_id: str
    skill: str
    sub_skill_id: str
    repo_url: str
    note: str
    precheck: dict | None
    status: str
    created_at: str
    claimed_at: str | None = None
    reviewed_at: str | None = None
    declined_at: str | None = None
    withdrawn_at: str | None = None
    decline_reason: str | None = None
    passed: bool | None = None
    evidence_id: str | None = None
    evidence: dict | None = None


class ReviewTargetRejected(StoreError):
    """The addressed account is not a mentor account (or is the learner)."""


class ReviewRequestNotPending(StoreError):
    """The request exists for the caller but is no longer pending."""


class ReviewRequestStillPending(StoreError):
    """A purge was asked for a request that is still pending (withdraw first)."""


class ReviewRequestDuplicate(StoreError):
    """The learner already has a pending request to this mentor for this step."""


class ReviewRequestLimit(StoreError):
    """The learner already has MAX_PENDING_REVIEW_REQUESTS pending requests."""


MAX_PENDING_REVIEW_REQUESTS = 5


def _check_open_requests(pending: list[tuple[str, str, str]], new: "NewReviewRequest") -> None:
    """``pending``: (mentor_id, skill, sub_skill_id) of the learner's pending requests."""
    if (new.mentor_id, new.skill, new.sub_skill_id) in pending:
        raise ReviewRequestDuplicate()
    if len(pending) >= MAX_PENDING_REVIEW_REQUESTS:
        raise ReviewRequestLimit()


class ReviewRequestStore(Protocol):
    async def create_review_request(self, caller: Caller, new: NewReviewRequest) -> ReviewRequestRecord: ...
    async def own_review_requests(self, caller: Caller) -> list[ReviewRequestRecord]: ...
    async def withdraw_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None: ...
    async def purge_review_request(self, caller: Caller, request_id: str) -> bool:
        """Delete an own closed request. False when not the caller's; ReviewRequestStillPending when pending."""
        ...
    async def mentor_queue(self, caller: Caller) -> list[ReviewRequestRecord]: ...
    async def addressed_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None: ...
    async def claim_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None: ...
    async def decline_review_request(self, caller: Caller, request_id: str, reason: str) -> ReviewRequestRecord | None: ...
    async def complete_review_request(self, caller: Caller, request_id: str, passed: bool,
                                      evidence: dict | None) -> ReviewRequestRecord | None:
        """Mark reviewed (service role in Supabase). None when not addressed to the caller;
        ReviewRequestNotPending when closed. Routes call it only after their own checks."""
        ...


class InMemoryReviewRequestStore:
    """Process-local review requests with the same access rules as the Supabase policies."""

    def __init__(self) -> None:
        self._rows: dict[str, tuple[int, ReviewRequestRecord]] = {}
        self._roles: dict[str, Role] = {}   # stands in for raw_app_meta_data.bridge_role
        self._seq = itertools.count()

    def register_user(self, user_id: str, role: Role) -> None:
        self._roles[user_id] = role

    def _see(self, caller: Caller) -> None:
        self._roles[caller.user_id] = caller.role

    def _ordered(self, oldest_first: bool) -> list[ReviewRequestRecord]:
        return [r for _, r in sorted(self._rows.values(), key=lambda pair: pair[0], reverse=not oldest_first)]

    def _transition(self, record: ReviewRequestRecord, **changes) -> ReviewRequestRecord:
        if record.status != "pending":
            raise ReviewRequestNotPending()
        seq = self._rows[record.id][0]
        updated = replace(record, **changes)
        self._rows[record.id] = (seq, updated)
        return updated

    async def create_review_request(self, caller: Caller, new: NewReviewRequest) -> ReviewRequestRecord:
        self._see(caller)
        if new.mentor_id == caller.user_id or self._roles.get(new.mentor_id) != "mentor":
            raise ReviewTargetRejected()
        _check_open_requests([(r.mentor_id, r.skill, r.sub_skill_id) for _, r in self._rows.values()
                              if r.learner_id == caller.user_id and r.status == "pending"], new)
        record = ReviewRequestRecord(
            id=str(uuid4()), learner_id=caller.user_id, mentor_id=new.mentor_id, skill=new.skill,
            sub_skill_id=new.sub_skill_id, repo_url=new.repo_url, note=new.note, precheck=new.precheck,
            status="pending", created_at=_now(),
        )
        self._rows[record.id] = (next(self._seq), record)
        return record

    async def own_review_requests(self, caller: Caller) -> list[ReviewRequestRecord]:
        self._see(caller)
        return [r for r in self._ordered(oldest_first=False) if r.learner_id == caller.user_id]

    async def withdraw_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None:
        self._see(caller)
        pair = self._rows.get(request_id)
        if pair is None or pair[1].learner_id != caller.user_id:
            return None
        return self._transition(pair[1], status="withdrawn", withdrawn_at=_now())

    async def purge_review_request(self, caller: Caller, request_id: str) -> bool:
        self._see(caller)
        pair = self._rows.get(request_id)
        if pair is None or pair[1].learner_id != caller.user_id:
            return False
        if pair[1].status == "pending":
            raise ReviewRequestStillPending()
        del self._rows[request_id]
        return True

    async def mentor_queue(self, caller: Caller) -> list[ReviewRequestRecord]:
        self._see(caller)
        return [r for r in self._ordered(oldest_first=True)
                if r.mentor_id == caller.user_id and r.status == "pending"]

    async def addressed_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None:
        self._see(caller)
        pair = self._rows.get(request_id)
        return pair[1] if pair and pair[1].mentor_id == caller.user_id else None

    async def claim_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None:
        record = await self.addressed_review_request(caller, request_id)
        if record is None:
            return None
        return self._transition(record, claimed_at=record.claimed_at or _now())

    async def decline_review_request(self, caller: Caller, request_id: str, reason: str) -> ReviewRequestRecord | None:
        record = await self.addressed_review_request(caller, request_id)
        if record is None:
            return None
        return self._transition(record, status="declined", declined_at=_now(), decline_reason=reason)

    async def complete_review_request(self, caller: Caller, request_id: str, passed: bool,
                                      evidence: dict | None) -> ReviewRequestRecord | None:
        record = await self.addressed_review_request(caller, request_id)
        if record is None:
            return None
        return self._transition(record, status="reviewed", reviewed_at=_now(), passed=passed,
                                evidence_id=evidence["id"] if evidence else None, evidence=evidence)


_REVIEW_COLUMNS = ("id,learner_id,mentor_id,skill,sub_skill_id,repo_url,note,precheck,status,created_at,"
                   "claimed_at,reviewed_at,declined_at,withdrawn_at,decline_reason,passed,evidence_id,evidence")


def _opt_str(value) -> str | None:
    return str(value) if value is not None else None


def _review_request(row: dict) -> ReviewRequestRecord:
    try:
        precheck, evidence, passed = row.get("precheck"), row.get("evidence"), row.get("passed")
        return ReviewRequestRecord(
            id=str(row["id"]), learner_id=str(row["learner_id"]), mentor_id=str(row["mentor_id"]),
            skill=str(row["skill"]), sub_skill_id=str(row["sub_skill_id"]), repo_url=str(row["repo_url"]),
            note=str(row.get("note") or ""), precheck=precheck if isinstance(precheck, dict) else None,
            status=str(row["status"]), created_at=str(row["created_at"]),
            claimed_at=_opt_str(row.get("claimed_at")), reviewed_at=_opt_str(row.get("reviewed_at")),
            declined_at=_opt_str(row.get("declined_at")), withdrawn_at=_opt_str(row.get("withdrawn_at")),
            decline_reason=_opt_str(row.get("decline_reason")),
            passed=passed if isinstance(passed, bool) else None,
            evidence_id=_opt_str(row.get("evidence_id")), evidence=evidence if isinstance(evidence, dict) else None,
        )
    except KeyError:
        raise StoreUnavailable() from None


class SupabaseReviewRequestStore:
    """``review_requests`` over PostgREST with the caller's own token. One exception:
    ``complete_review_request`` uses the service role (users cannot set ``reviewed``),
    filtered on the request id, the caller as mentor and ``status = pending``.

    Ids in filters are UUIDs validated by the routes or a verified token's subject.
    Status timestamps are set by the table's trigger with ``now()``; only ``claimed_at``
    is sent (as a marker), and the trigger replaces its value too.
    """

    def __init__(self, client: PostgrestClient) -> None:
        self._client = client

    async def _get(self, caller: Caller, **filters: str) -> list[ReviewRequestRecord]:
        params = {"select": _REVIEW_COLUMNS}
        params.update(filters)
        rows = await self._client.request("GET", "review_requests", token=caller.token, params=params)
        return [_review_request(row) for row in rows]

    async def _transition(self, caller: Caller, request_id: str, owner_column: str,
                          body: dict, *, service_role: bool = False) -> ReviewRequestRecord | None:
        # service_role bypasses RLS, so the owner and pending filters below are the guard.
        owner = {owner_column: f"eq.{caller.user_id}"}
        rows = await self._client.request(
            "PATCH", "review_requests", token=None if service_role else caller.token,
            prefer="return=representation",
            params={"select": _REVIEW_COLUMNS, "id": f"eq.{request_id}", "status": "eq.pending", **owner},
            body=body,
        )
        if rows:
            return _review_request(rows[0])
        if await self._get(caller, id=f"eq.{request_id}", **owner):
            raise ReviewRequestNotPending()
        return None

    async def create_review_request(self, caller: Caller, new: NewReviewRequest) -> ReviewRequestRecord:
        if new.mentor_id == caller.user_id:
            raise ReviewTargetRejected()
        pending = await self._get(caller, learner_id=f"eq.{caller.user_id}", status="eq.pending", limit="200")
        _check_open_requests([(r.mentor_id, r.skill, r.sub_skill_id) for r in pending], new)
        try:
            rows = await self._client.request(
                "POST", "review_requests", token=caller.token, prefer="return=representation",
                params={"select": _REVIEW_COLUMNS},
                body={"learner_id": caller.user_id, "mentor_id": new.mentor_id, "skill": new.skill,
                      "sub_skill_id": new.sub_skill_id, "repo_url": new.repo_url, "note": new.note,
                      "precheck": new.precheck},
            )
        except StoreDenied:
            # The restrictive insert policy refused: the target is not a mentor account.
            raise ReviewTargetRejected() from None
        except _Conflict:
            # The partial unique index: a pending request for this step was created concurrently.
            raise ReviewRequestDuplicate() from None
        if len(rows) != 1:
            raise StoreUnavailable()
        return _review_request(rows[0])

    async def own_review_requests(self, caller: Caller) -> list[ReviewRequestRecord]:
        return await self._get(caller, learner_id=f"eq.{caller.user_id}", order="created_at.desc", limit="200")

    async def withdraw_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None:
        return await self._transition(caller, request_id, "learner_id", {"status": "withdrawn"})

    async def purge_review_request(self, caller: Caller, request_id: str) -> bool:
        rows = await self._client.request(
            "DELETE", "review_requests", token=caller.token, prefer="return=representation",
            params={"select": "id", "id": f"eq.{request_id}", "learner_id": f"eq.{caller.user_id}",
                    "status": "neq.pending"},
        )
        if rows:
            return True
        if await self._get(caller, id=f"eq.{request_id}", learner_id=f"eq.{caller.user_id}"):
            raise ReviewRequestStillPending()
        return False

    async def mentor_queue(self, caller: Caller) -> list[ReviewRequestRecord]:
        return await self._get(caller, mentor_id=f"eq.{caller.user_id}", status="eq.pending",
                               order="created_at.asc", limit="200")

    async def addressed_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None:
        rows = await self._get(caller, id=f"eq.{request_id}", mentor_id=f"eq.{caller.user_id}")
        return rows[0] if rows else None

    async def claim_review_request(self, caller: Caller, request_id: str) -> ReviewRequestRecord | None:
        return await self._transition(caller, request_id, "mentor_id", {"claimed_at": _now()})

    async def decline_review_request(self, caller: Caller, request_id: str, reason: str) -> ReviewRequestRecord | None:
        return await self._transition(caller, request_id, "mentor_id",
                                      {"status": "declined", "decline_reason": reason})

    async def complete_review_request(self, caller: Caller, request_id: str, passed: bool,
                                      evidence: dict | None) -> ReviewRequestRecord | None:
        return await self._transition(caller, request_id, "mentor_id", {
            "status": "reviewed", "passed": passed,
            "evidence_id": evidence["id"] if evidence else None, "evidence": evidence,
        }, service_role=True)


# --------------------------------------------------------------------------- selection

_memory_store: InMemoryStore | None = None
_memory_review_store: InMemoryReviewRequestStore | None = None


def _supabase_url() -> str | None:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    local = url.startswith(("http://127.0.0.1", "http://localhost"))
    return url if url.startswith("https://") or local else None


@lru_cache(maxsize=4)
def _supabase_store(url: str, anon_key: str, service_key: str) -> SupabaseStore:
    return SupabaseStore(url, anon_key, service_key)


@lru_cache(maxsize=4)
def _supabase_review_store(url: str, anon_key: str, service_key: str) -> SupabaseReviewRequestStore:
    return SupabaseReviewRequestStore(PostgrestClient(url, anon_key, service_key))


def memory_store_enabled() -> bool:
    """Local development and tests: exactly ``BRIDGE_MEMORY_STORE=true``."""
    return os.environ.get("BRIDGE_MEMORY_STORE") == "true"


def supabase_settings() -> tuple[str, str, str] | None:
    """(url, anon key, service-role key) when all three are set and the URL is acceptable."""
    url = _supabase_url()
    anon_key = os.environ.get("SUPABASE_ANON_KEY", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    return (url, anon_key, service_key) if url and anon_key and service_key else None


def configured_store() -> Store | None:
    """The store selected by environment variables, or None when saving is not configured."""
    global _memory_store
    if memory_store_enabled():
        if _memory_store is None:
            _memory_store = InMemoryStore()
        return _memory_store
    settings = supabase_settings()
    return _supabase_store(*settings) if settings else None


def configured_review_request_store() -> ReviewRequestStore | None:
    """Chosen like ``configured_store``: memory flag first, then Supabase, else None."""
    global _memory_review_store
    if memory_store_enabled():
        if _memory_review_store is None:
            _memory_review_store = InMemoryReviewRequestStore()
        return _memory_review_store
    settings = supabase_settings()
    return _supabase_review_store(*settings) if settings else None


async def require_review_store() -> ReviewRequestStore:
    """FastAPI dependency: the configured review-request store, or 503."""
    store = configured_review_request_store()
    if store is None:
        raise HTTPException(status_code=503, detail=NOT_CONFIGURED)
    return store


async def require_store() -> Store:
    """FastAPI dependency: the configured store, or 503."""
    store = configured_store()
    if store is None:
        raise HTTPException(status_code=503, detail=NOT_CONFIGURED)
    return store


def require_caller(*roles: Role):
    """FastAPI dependency factory: a verified caller with one of ``roles`` (401/403/503 otherwise)."""
    role_dependency = require_role(*roles)

    async def dependency(request: Request, user: CurrentUser = Depends(role_dependency)) -> Caller:
        return Caller(user_id=user.user_id, role=user.role, token=_bearer(request) or "")

    return dependency


async def run(awaitable):
    """Await a store call and map store failures to fixed HTTP errors."""
    try:
        return await awaitable
    except StoreDenied:
        raise HTTPException(status_code=403, detail=NOT_ALLOWED) from None
    except (StoreUnavailable, _Conflict):
        raise HTTPException(status_code=503, detail=UNAVAILABLE) from None
