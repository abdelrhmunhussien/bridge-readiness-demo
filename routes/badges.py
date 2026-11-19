"""Pilot badge endpoints (PROJECT_BRIEF.md "Trust layer contract").

POST /api/badges/issue, GET /api/badges/{id}, POST /api/badges/{id}/visibility,
POST /api/badges/{id}/revoke. No AI call. Errors are fixed strings.
"""

import hmac
import os
from dataclasses import replace
from datetime import date
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException, Request

from data.opportunities import load_role_catalogue
from models.badges import BadgePage, IssueBadgeRequest, IssueBadgeResponse, RevokeRequest, VisibilityRequest
from services import auth
from services.auth import CurrentUser, current_user
from services import store as storage
from services.badges import (
    REFUSALS, BadgeRecord, BadgeStore, InMemoryBadgeStore, SupabaseBadgeStore, issue_badge, revoke, to_page,
)
from services.evidence_signing import SignatureError, SigningKeyError, ensure_signing_key
from services.roles import today_in_cairo

router = APIRouter()

NOT_FOUND = "Badge not found."
UNVERIFIED_EVIDENCE = "Evidence could not be verified. Re-add the source and try again."
_MIN_ADMIN_SECRET_BYTES = 32

_MEMORY_STORE = InMemoryBadgeStore()


@lru_cache(maxsize=4)
def _supabase_badge_store(url: str, anon_key: str, service_key: str) -> SupabaseBadgeStore:
    return SupabaseBadgeStore(storage.PostgrestClient(url, anon_key, service_key))


def configured_badge_store() -> BadgeStore | None:
    """Chosen like services/store.py: memory flag first, then Supabase, else None."""
    if storage.memory_store_enabled():
        return _MEMORY_STORE
    settings = storage.supabase_settings()
    return _supabase_badge_store(*settings) if settings else None


def get_badge_store() -> BadgeStore:
    """Dependency (tests override it): the configured store, or 503 before sign-in."""
    store = configured_badge_store()
    if store is None:
        raise HTTPException(503, storage.NOT_CONFIGURED)
    return store


async def _load(store: BadgeStore, badge_id: str) -> BadgeRecord | None:
    try:
        return await store.get(badge_id)
    except storage.StoreError:
        raise HTTPException(503, storage.UNAVAILABLE) from None


async def _save(store: BadgeStore, record: BadgeRecord) -> None:
    try:
        await store.save(record)
    except storage.StoreError:
        raise HTTPException(503, storage.UNAVAILABLE) from None


def current_date() -> date:
    """Injectable clock (tests patch this)."""
    return today_in_cairo()


def _current_version(role_id: str) -> int | None:
    requirement_set = load_role_catalogue().latest_requirement_set(role_id)
    return requirement_set.version if requirement_set else None


def _page(record: BadgeRecord, *, is_holder: bool) -> BadgePage:
    return to_page(record, _current_version(record.scope.roleId), current_date(), is_holder=is_holder)


def _viewer_id(request: Request) -> str | None:
    """Optional sign-in for reading: no token means an anonymous viewer."""
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    try:
        return auth.verify_token(token.strip()).user_id
    except auth.AuthNotConfigured:
        return None
    except auth.InvalidToken:
        raise HTTPException(401, auth.SIGN_IN_REQUIRED, headers={"WWW-Authenticate": "Bearer"}) from None


async def _holder_record(store: BadgeStore, badge_id: str, user_id: str | None) -> BadgeRecord:
    record = await _load(store, badge_id)
    # Same 404 for "missing" and "not yours", so ids cannot be probed.
    if record is None or user_id is None or record.holder_id != user_id:
        raise HTTPException(404, NOT_FOUND)
    return record


@router.post("/api/badges/issue", response_model=IssueBadgeResponse)
async def issue(
    request: IssueBadgeRequest,
    store: BadgeStore = Depends(get_badge_store),
    user: CurrentUser = Depends(current_user),
) -> IssueBadgeResponse:
    try:
        ensure_signing_key()
    except SigningKeyError:
        raise HTTPException(503, "Badges are temporarily unavailable.") from None
    catalogue = load_role_catalogue()
    role = catalogue.role(request.roleId)
    requirement_set = catalogue.latest_requirement_set(request.roleId) if role else None
    if role is None or requirement_set is None:
        raise HTTPException(422, "Unknown role. Choose a role from the role list.")
    try:
        record, refusal = issue_badge(
            holder_id=user.user_id, role=role, requirement_set=requirement_set,
            criterion_id=request.criterionId, evidence=request.evidence, links=request.links,
            today=current_date(),
        )
    except SignatureError:
        raise HTTPException(422, UNVERIFIED_EVIDENCE) from None
    except KeyError:
        raise HTTPException(422, "Unknown criterion for this role.") from None
    if record is None:
        return IssueBadgeResponse(issued=False, reasonCode=refusal, reason=REFUSALS[refusal], badge=None)
    await _save(store, record)
    return IssueBadgeResponse(issued=True, reasonCode=None, reason=None, badge=_page(record, is_holder=True))


@router.get("/api/badges/{badge_id}", response_model=BadgePage)
async def get_badge(badge_id: str, request: Request, store: BadgeStore = Depends(get_badge_store)) -> BadgePage:
    record = await _load(store, badge_id)
    if record is None:
        raise HTTPException(404, NOT_FOUND)
    # The only read gate (the Supabase store reads with the service role): a private
    # badge goes to its holder alone; anyone else gets the same 404 as a missing id.
    if record.visibility != "link":
        if _viewer_id(request) != record.holder_id:
            raise HTTPException(404, NOT_FOUND)
        return _page(record, is_holder=True)
    # A link badge is public: a bad or stale token just means an anonymous viewer.
    try:
        viewer = _viewer_id(request)
    except HTTPException:
        viewer = None
    return _page(record, is_holder=viewer is not None and viewer == record.holder_id)


@router.post("/api/badges/{badge_id}/visibility", response_model=BadgePage)
async def set_visibility(
    badge_id: str,
    body: VisibilityRequest,
    store: BadgeStore = Depends(get_badge_store),
    user: CurrentUser = Depends(current_user),
) -> BadgePage:
    record = await _holder_record(store, badge_id, user.user_id)
    if record.visibility != body.visibility:
        record = replace(record, visibility=body.visibility)
        await _save(store, record)
    return _page(record, is_holder=True)


def _require_operator(request: Request) -> None:
    secret = os.environ.get("BRIDGE_ADMIN_SECRET", "")
    if len(secret.encode("utf-8")) < _MIN_ADMIN_SECRET_BYTES:
        raise HTTPException(503, "Badge revocation is not configured.")
    sent = request.headers.get("x-bridge-admin-secret", "")
    if not hmac.compare_digest(sent.encode("utf-8"), secret.encode("utf-8")):
        raise HTTPException(403, auth.NOT_ALLOWED)


@router.post("/api/badges/{badge_id}/revoke", response_model=BadgePage)
async def revoke_badge(
    badge_id: str,
    body: RevokeRequest,
    request: Request,
    store: BadgeStore = Depends(get_badge_store),
) -> BadgePage:
    _require_operator(request)
    if not body.reason.strip():
        raise HTTPException(422, "Give a reason for revoking.")
    record = await _load(store, badge_id)
    if record is None:
        raise HTTPException(404, NOT_FOUND)
    revoked = revoke(record, body.reason, current_date())
    if revoked is not record:
        await _save(store, revoked)
    # The operator is not the holder.
    return _page(revoked, is_holder=False)
