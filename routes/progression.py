"""Progression and two-lens role list (PROJECT_BRIEF.md "Progression contract (proposed)").

POST /api/progression, GET /api/opportunities, POST /api/opportunities. Code only: no AI
call. Signature checks are those of POST /api/score. Mounted in routes/analyze_readiness.py.
"""

from typing import Literal

from fastapi import APIRouter, HTTPException

from data.opportunities import RoleCatalogue, load_role_catalogue
from models.progression import OpportunitiesRequest, OpportunitiesResponse, ProgressionRequest, ProgressionResponse
from routes import day1
from services.evidence_signing import SignatureError, verify_evidence, verify_links
from services.progression import ResolvedRole, goal_lens, opportunities_with_evidence, progression


router = APIRouter()

NOW_NEEDS_EVIDENCE = "The now lens needs your evidence. Send it with POST /api/opportunities."
GOAL_NEEDS_TARGET = "The goal lens needs a target role. Choose a role from the role list."


def _resolve(catalogue: RoleCatalogue, role_id: str) -> ResolvedRole:
    role, requirement_set = day1._resolve_role(catalogue, role_id)
    return ResolvedRole(role, requirement_set)


def _verified_inputs(catalogue: RoleCatalogue, request: ProgressionRequest | OpportunitiesRequest):
    day1._require_signing_key("Readiness analysis")
    current = _resolve(catalogue, request.currentRoleId)
    target = _resolve(catalogue, request.targetRoleId) if request.targetRoleId else None
    try:
        verify_evidence(request.evidence)
        verify_links(request.links, current.role.id, current.requirement_set.version)
    except SignatureError:
        raise HTTPException(422, day1.UNVERIFIED_EVIDENCE) from None
    return current, target


@router.post("/api/progression", response_model=ProgressionResponse)
async def post_progression(request: ProgressionRequest) -> ProgressionResponse:
    catalogue = load_role_catalogue()
    current, target = _verified_inputs(catalogue, request)
    return progression(catalogue, day1.current_date(), current, request.evidence, request.links, target)


@router.get("/api/opportunities", response_model=OpportunitiesResponse)
async def get_opportunities(lens: Literal["now", "goal"], targetRoleId: str | None = None) -> OpportunitiesResponse:
    if lens == "now":
        raise HTTPException(422, NOW_NEEDS_EVIDENCE)
    if not targetRoleId:
        raise HTTPException(422, GOAL_NEEDS_TARGET)
    catalogue = load_role_catalogue()
    return goal_lens(catalogue, day1.current_date(), _resolve(catalogue, targetRoleId))


@router.post("/api/opportunities", response_model=OpportunitiesResponse)
async def post_opportunities(request: OpportunitiesRequest) -> OpportunitiesResponse:
    if request.lens == "goal" and not request.targetRoleId:
        raise HTTPException(422, GOAL_NEEDS_TARGET)
    catalogue = load_role_catalogue()
    current, target = _verified_inputs(catalogue, request)
    return opportunities_with_evidence(
        request.lens, catalogue, day1.current_date(), current, request.evidence, request.links, target,
    )
