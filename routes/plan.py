"""POST /api/mentor-review and POST /api/plan (PROJECT_BRIEF.md "Adaptive plan")."""

import hashlib
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, HttpUrl

from data.tracks import tracks_for
from models.evidence import EvidenceItem
from services.auth import CurrentUser, require_role
from services.evidence_signing import SignatureError, sign_evidence, verify_evidence
from services.plan import Plan, PlanCriterion, build_plans, track_ref

router = APIRouter()


class MentorReviewRequest(BaseModel):
    skill: Annotated[str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    subSkillId: Annotated[str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    artifactUrl: HttpUrl
    rubric: Annotated[list[bool], Field(min_length=1, max_length=5)]


class MentorReviewResponse(BaseModel):
    passed: bool
    item: EvidenceItem | None


@router.post("/api/mentor-review", response_model=MentorReviewResponse)
async def mentor_review(
    request: MentorReviewRequest, mentor: CurrentUser = Depends(require_role("mentor")),
) -> MentorReviewResponse:
    if request.artifactUrl.scheme != "https":
        raise HTTPException(422, "The project link must use https.")
    tracks = tracks_for([request.skill])
    sub = next((s for t in tracks for s in t.subSkills if s.id == request.subSkillId), None)
    if sub is None:
        raise HTTPException(404, "Unknown track step.")
    if len(request.rubric) != len(sub.project.rubric):
        raise HTTPException(422, "Answer every rubric line.")
    if not all(request.rubric):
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
    return MentorReviewResponse(passed=True, item=sign_evidence(item))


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
