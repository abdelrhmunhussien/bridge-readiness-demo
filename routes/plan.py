"""POST /api/mentor-review and POST /api/plan (PROJECT_BRIEF.md "Adaptive plan").

``requestId`` on /api/mentor-review completes a queued review request
(PROJECT_BRIEF.md "Mentor review queue contract"); without it nothing is stored.
"""

import hashlib
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, HttpUrl

from data.tracks import tracks_for
from models.evidence import EvidenceItem
from routes.review_requests import NOT_FOUND as REQUEST_NOT_FOUND, NOT_PENDING as REQUEST_NOT_PENDING
from services.auth import NOT_ALLOWED, CurrentUser, _bearer, require_role
from services.evidence_signing import SignatureError, sign_evidence, verify_evidence
from services.plan import Plan, PlanCriterion, build_plans, track_ref
from services.store import (
    NOT_CONFIGURED as SAVING_NOT_CONFIGURED, Caller, ReviewRequestNotPending, ReviewRequestRecord,
    configured_review_request_store, run,
)

router = APIRouter()


class MentorReviewRequest(BaseModel):
    skill: Annotated[str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    subSkillId: Annotated[str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    artifactUrl: HttpUrl
    rubric: Annotated[list[bool], Field(min_length=1, max_length=5)]
    requestId: UUID | None = None


class MentorReviewResponse(BaseModel):
    passed: bool
    item: EvidenceItem | None


@router.post("/api/mentor-review", response_model=MentorReviewResponse)
async def mentor_review(
    request: MentorReviewRequest, http_request: Request, mentor: CurrentUser = Depends(require_role("mentor")),
) -> MentorReviewResponse:
    if request.artifactUrl.scheme != "https":
        raise HTTPException(422, "The project link must use https.")
    tracks = tracks_for([request.skill])
    sub = next((s for t in tracks for s in t.subSkills if s.id == request.subSkillId), None)
    if sub is None:
        raise HTTPException(404, "Unknown track step.")
    if len(request.rubric) != len(sub.project.rubric):
        raise HTTPException(422, "Answer every rubric line.")
    queued = await _queued_request(request, http_request, mentor) if request.requestId else None
    if not all(request.rubric):
        await _complete(queued, http_request, mentor, passed=False, item=None)
        return MentorReviewResponse(passed=False, item=None)
    digest = hashlib.sha256(
        f"{request.skill}|{request.subSkillId}|{request.artifactUrl}|{mentor.user_id}".encode()
    ).hexdigest()[:16]
    item = EvidenceItem(
        id=f"review-{digest}",
        claim=f"Completed the project for {sub.titleEn}, reviewed by a BRIDGE mentor",
        category="project",
        sourceType="project_review",
        sourceRef=track_ref(request.skill, request.subSkillId),
        quote=f"Project {request.artifactUrl} met every rubric check: " + "; ".join(sub.project.rubric),
        trustLevel="demonstrated",
        userApproved=False,
    )
    signed = sign_evidence(item)
    await _complete(queued, http_request, mentor, passed=True, item=signed)
    return MentorReviewResponse(passed=True, item=signed)


def _caller(http_request: Request, mentor: CurrentUser) -> Caller:
    return Caller(user_id=mentor.user_id, role=mentor.role, token=_bearer(http_request) or "")


async def _queued_request(
    request: MentorReviewRequest, http_request: Request, mentor: CurrentUser,
) -> ReviewRequestRecord:
    """The pending request this review completes; only the addressed mentor gets one."""
    store = configured_review_request_store()
    if store is None:
        raise HTTPException(503, SAVING_NOT_CONFIGURED)
    queued = await run(store.addressed_review_request(_caller(http_request, mentor), str(request.requestId)))
    if queued is None:
        raise HTTPException(404, REQUEST_NOT_FOUND)
    if queued.learner_id == mentor.user_id:   # nobody reviews their own work
        raise HTTPException(403, NOT_ALLOWED)
    if queued.status != "pending":
        raise HTTPException(409, REQUEST_NOT_PENDING)
    if (queued.skill, queued.sub_skill_id, queued.repo_url) != (
            request.skill, request.subSkillId, str(request.artifactUrl)):
        raise HTTPException(422, "The review does not match the request.")
    return queued


async def _complete(queued: ReviewRequestRecord | None, http_request: Request, mentor: CurrentUser,
                    *, passed: bool, item: EvidenceItem | None) -> None:
    if queued is None:
        return
    store = configured_review_request_store()
    if store is None:
        raise HTTPException(503, SAVING_NOT_CONFIGURED)
    try:
        done = await run(store.complete_review_request(
            _caller(http_request, mentor), queued.id, passed, item.model_dump() if item else None))
    except ReviewRequestNotPending:
        raise HTTPException(409, REQUEST_NOT_PENDING) from None
    if done is None:
        raise HTTPException(404, REQUEST_NOT_FOUND)


class PlanRequest(BaseModel):
    criteria: Annotated[list[PlanCriterion], Field(max_length=50)]
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)] = []


class PlanResponse(BaseModel):
    plans: list[Plan]


@router.post("/api/plan", response_model=PlanResponse)
async def plan(request: PlanRequest) -> PlanResponse:
    try:
        verify_evidence(request.evidence)
    except SignatureError:
        raise HTTPException(422, "Evidence could not be verified. Re-add the source and try again.") from None
    return PlanResponse(plans=build_plans(request.criteria, request.evidence))
