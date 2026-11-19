"""Learner-controlled sharing (PROJECT_BRIEF.md "Storage and sharing contract").

Learners: POST/GET /api/shares, DELETE /api/shares/{shareId} (revoke). POST takes a
mentor slug from data/mentors.py (``mentorId``, resolved here to the linked account) or a
``viewerId`` (companies, until a company directory exists).
Mentors and companies: GET /api/shared-with-me, GET /api/shared-with-me/{shareId}/analyses.

Roles come only from the token's app_metadata.bridge_role (services/auth.py). A viewer
reads a learner's analyses only through an active, unrevoked share, and gets only the
packet: no signatures, links, source references or profile fields. No user id is put
in a path, because usage logs record paths.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response

from models.evidence import RoleSummary, RuleVersions, Views, trust_level_for
from models.store import (
    CreateShareRequest, IncomingShare, IncomingSharesResponse, Share, SharedAnalysesResponse,
    SharedAnalysis, SharedEvidence, SharesResponse,
)
from routes.mentors import mentor_account, mentor_slug_for_account
from services.store import (
    Caller, ShareRecord, ShareTargetRejected, Store, require_caller, require_store, run,
)


router = APIRouter()

NOT_FOUND = "Share not found."
BAD_TARGET = "Shares can go only to a mentor or company account."
MENTOR_UNAVAILABLE = "This mentor cannot receive shares yet."
_learner = require_caller("learner")
_viewer = require_caller("mentor", "company")
_SHARED_EVIDENCE_FIELDS = ("id", "claim", "category", "sourceType", "trustLevel", "quote")


def _share(record: ShareRecord) -> Share:
    return Share(id=record.id, viewerId=record.viewer_id, mentorId=mentor_slug_for_account(record.viewer_id),
                 createdAt=record.created_at,
                 revokedAt=record.revoked_at, active=record.active)


@router.post("/api/shares", response_model=Share, status_code=201)
async def create_share(
    request: CreateShareRequest, store: Store = Depends(require_store), caller: Caller = Depends(_learner),
) -> Share:
    if request.mentorId is not None:
        # Unknown slug and unlinked mentor get the same message: nothing about accounts leaks.
        viewer_id = mentor_account(request.mentorId)
        if viewer_id is None:
            raise HTTPException(422, MENTOR_UNAVAILABLE)
    else:
        viewer_id = str(request.viewerId)
    try:
        record = await run(store.create_share(caller, viewer_id))
    except ShareTargetRejected:
        raise HTTPException(422, BAD_TARGET) from None
    return _share(record)


@router.get("/api/shares", response_model=SharesResponse)
async def list_shares(store: Store = Depends(require_store), caller: Caller = Depends(_learner)) -> SharesResponse:
    return SharesResponse(shares=[_share(record) for record in await run(store.list_shares(caller))])


@router.delete("/api/shares/{shareId}", status_code=204)
async def revoke_share(
    shareId: UUID, store: Store = Depends(require_store), caller: Caller = Depends(_learner),
) -> Response:
    if not await run(store.revoke_share(caller, str(shareId))):
        raise HTTPException(404, NOT_FOUND)
    return Response(status_code=204)


@router.get("/api/shared-with-me", response_model=IncomingSharesResponse)
async def incoming_shares(
    store: Store = Depends(require_store), caller: Caller = Depends(_viewer),
) -> IncomingSharesResponse:
    records = await run(store.incoming_shares(caller))
    return IncomingSharesResponse(shares=[
        IncomingShare(shareId=r.id, learnerId=r.learner_id, createdAt=r.created_at) for r in records if r.active
    ])


@router.get("/api/shared-with-me/{shareId}/analyses", response_model=SharedAnalysesResponse)
async def shared_analyses(
    shareId: UUID, store: Store = Depends(require_store), caller: Caller = Depends(_viewer),
) -> SharedAnalysesResponse:
    result = await run(store.shared_analyses(caller, str(shareId)))
    if result is None:
        raise HTTPException(404, NOT_FOUND)
    learner_id, records = result
    return SharedAnalysesResponse(learnerId=learner_id, analyses=[
        SharedAnalysis(
            id=r.id, createdAt=r.created_at, role=RoleSummary.model_validate(r.role),
            views=Views.model_validate(r.views), ruleVersions=RuleVersions.model_validate(r.rule_versions),
            evidence=[SharedEvidence.model_validate({k: item.get(k) for k in _SHARED_EVIDENCE_FIELDS}
                                                    | {"trustLevel": trust_level_for(item.get("sourceType"))})
                      for item in r.evidence],
        )
        for r in records
    ])
