"""Mentor review queue (PROJECT_BRIEF.md "Mentor review queue contract").

Learners: POST/GET /api/review-requests, DELETE /api/review-requests/{requestId} (withdraw a
pending request, or ``?purge=true`` to delete a closed one).
Mentors: GET /api/mentor/queue, POST /api/mentor/queue/{requestId}/claim and /decline.
A review is completed through POST /api/mentor-review with ``requestId`` (routes/plan.py).

Roles come only from the token's app_metadata.bridge_role (services/auth.py), so only a
signed-in mentor account can open the queue; nobody types a reviewer name. A mentor sees
only requests addressed to them and only the preparation packet, never the learner's id.
The pre-check is returned labelled and is never read for any decision.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response

from data.tracks import tracks_for
from models.evidence import EvidenceItem
from models.review_requests import (
    CreateReviewRequest, DeclineRequest, Precheck, QueueItem, QueueResponse, ReviewRequest,
    ReviewRequestsResponse,
)
from routes.mentors import mentor_account, mentor_slug_for_account
from services.store import (
    Caller, NewReviewRequest, ReviewRequestDuplicate, ReviewRequestLimit, ReviewRequestNotPending,
    ReviewRequestRecord, ReviewRequestStillPending, ReviewRequestStore, ReviewTargetRejected,
    require_caller, require_review_store, run,
)


router = APIRouter()

NOT_FOUND = "Review request not found."
NOT_PENDING = "This request is no longer pending."
UNKNOWN_STEP = "Unknown track step."
MENTOR_UNAVAILABLE = "This mentor cannot take review requests yet."
BAD_TARGET = "Review requests can go only to a mentor account."
DUPLICATE = "You already asked this mentor to review this step."
TOO_MANY = "You have too many open review requests."
STILL_PENDING = "Withdraw this request before deleting it."
_learner = require_caller("learner")
_mentor = require_caller("mentor")


def find_step(skill: str, sub_skill_id: str):
    """The track sub-skill for (skill, subSkillId), or None."""
    return next((s for t in tracks_for([skill]) for s in t.subSkills if s.id == sub_skill_id), None)


def _precheck(record: ReviewRequestRecord) -> Precheck | None:
    return Precheck(data=record.precheck) if record.precheck is not None else None


def _learner_view(record: ReviewRequestRecord) -> ReviewRequest:
    return ReviewRequest(
        id=record.id, mentorId=mentor_slug_for_account(record.mentor_id), skill=record.skill,
        subSkillId=record.sub_skill_id, repoUrl=record.repo_url, note=record.note, precheck=_precheck(record),
        status=record.status, createdAt=record.created_at, claimedAt=record.claimed_at,
        reviewedAt=record.reviewed_at, declinedAt=record.declined_at, withdrawnAt=record.withdrawn_at,
        declineReason=record.decline_reason, passed=record.passed, evidenceId=record.evidence_id,
        item=EvidenceItem.model_validate(record.evidence) if record.evidence else None,
    )


def _queue_item(record: ReviewRequestRecord) -> QueueItem:
    step = find_step(record.skill, record.sub_skill_id)
    return QueueItem(
        id=record.id, skill=record.skill, subSkillId=record.sub_skill_id,
        stepTitleEn=step.titleEn if step else None, rubric=list(step.project.rubric) if step else [],
        repoUrl=record.repo_url, note=record.note, precheck=_precheck(record),
        createdAt=record.created_at, claimedAt=record.claimed_at,
    )


async def _transition(awaitable) -> ReviewRequestRecord:
    try:
        record = await run(awaitable)
    except ReviewRequestNotPending:
        raise HTTPException(409, NOT_PENDING) from None
    if record is None:
        raise HTTPException(404, NOT_FOUND)
    return record


# ------------------------------------------------------------------------- learner

@router.post("/api/review-requests", response_model=ReviewRequest, status_code=201)
async def create_review_request(
    request: CreateReviewRequest, store: ReviewRequestStore = Depends(require_review_store),
    caller: Caller = Depends(_learner),
) -> ReviewRequest:
    if request.repoUrl.scheme != "https":
        raise HTTPException(422, "The project link must use https.")
    if find_step(request.skill, request.subSkillId) is None:
        raise HTTPException(404, UNKNOWN_STEP)
    # Unknown slug and unlinked mentor get the same message: nothing about accounts leaks.
    mentor_id = mentor_account(request.mentorId)
    if mentor_id is None:
        raise HTTPException(422, MENTOR_UNAVAILABLE)
    new = NewReviewRequest(mentor_id=mentor_id, skill=request.skill, sub_skill_id=request.subSkillId,
                           repo_url=str(request.repoUrl), note=request.note.strip(), precheck=request.precheck)
    try:
        record = await run(store.create_review_request(caller, new))
    except ReviewTargetRejected:
        raise HTTPException(422, BAD_TARGET) from None
    except ReviewRequestDuplicate:
        raise HTTPException(409, DUPLICATE) from None
    except ReviewRequestLimit:
        raise HTTPException(422, TOO_MANY) from None
    return _learner_view(record)


@router.get("/api/review-requests", response_model=ReviewRequestsResponse)
async def list_review_requests(
    store: ReviewRequestStore = Depends(require_review_store), caller: Caller = Depends(_learner),
) -> ReviewRequestsResponse:
    return ReviewRequestsResponse(requests=[_learner_view(r) for r in await run(store.own_review_requests(caller))])


@router.delete("/api/review-requests/{requestId}", status_code=204)
async def withdraw_review_request(
    requestId: UUID, purge: bool = False, store: ReviewRequestStore = Depends(require_review_store),
    caller: Caller = Depends(_learner),
) -> Response:
    if not purge:
        await _transition(store.withdraw_review_request(caller, str(requestId)))
        return Response(status_code=204)
    # Hard delete of a closed request. Evidence the learner already approved is theirs and stays.
    try:
        deleted = await run(store.purge_review_request(caller, str(requestId)))
    except ReviewRequestStillPending:
        raise HTTPException(409, STILL_PENDING) from None
    if not deleted:
        raise HTTPException(404, NOT_FOUND)
    return Response(status_code=204)


# -------------------------------------------------------------------------- mentor

@router.get("/api/mentor/queue", response_model=QueueResponse)
async def mentor_queue(
    store: ReviewRequestStore = Depends(require_review_store), caller: Caller = Depends(_mentor),
) -> QueueResponse:
    records = await run(store.mentor_queue(caller))
    return QueueResponse(requests=[_queue_item(r) for r in records if r.learner_id != caller.user_id])


@router.post("/api/mentor/queue/{requestId}/claim", response_model=QueueItem)
async def claim_review_request(
    requestId: UUID, store: ReviewRequestStore = Depends(require_review_store), caller: Caller = Depends(_mentor),
) -> QueueItem:
    return _queue_item(await _transition(store.claim_review_request(caller, str(requestId))))


@router.post("/api/mentor/queue/{requestId}/decline", status_code=204)
async def decline_review_request(
    requestId: UUID, request: DeclineRequest, store: ReviewRequestStore = Depends(require_review_store),
    caller: Caller = Depends(_mentor),
) -> Response:
    await _transition(store.decline_review_request(caller, str(requestId), request.reason.strip()))
    return Response(status_code=204)
