"""Market skills endpoints (PROJECT_BRIEF.md "Market skills contract").

GET /api/skills/map, POST /api/skills/profile, POST /api/progression/market-plan.
Code only: no AI call, no network. Signature checks are those of POST /api/score.
Mounted in routes/analyze_readiness.py. Nothing here changes Readiness or Fit.
"""

from fastapi import APIRouter, HTTPException

from data.opportunities import load_role_catalogue
from models.evidence import EvidenceItem
from models.market_skills import (
    MarketPlanRequest, MarketPlanResponse, SkillsMapResponse, SkillsProfileRequest, SkillsProfileResponse,
)
from routes import day1
from services.evidence_signing import SignatureError, verify_evidence
from services.market_skills import (
    UnknownCategory, UnknownSkill, load_market_skills, market_plan, skills_map, skills_profile,
)


router = APIRouter()

UNKNOWN_CATEGORY = "Unknown skill track. Choose a track from the skills map."
UNKNOWN_SKILL = "Unknown skill. Choose a skill from the skills map."


def _verified(evidence: list[EvidenceItem], what: str) -> None:
    day1._require_signing_key(what)
    try:
        verify_evidence(evidence)
    except SignatureError:
        raise HTTPException(422, day1.UNVERIFIED_EVIDENCE) from None


@router.get("/api/skills/map", response_model=SkillsMapResponse)
async def get_skills_map() -> SkillsMapResponse:
    return skills_map(load_market_skills(), load_role_catalogue(), day1.current_date())


@router.post("/api/skills/profile", response_model=SkillsProfileResponse)
async def post_skills_profile(request: SkillsProfileRequest) -> SkillsProfileResponse:
    _verified(request.evidence, "The skills profile")
    return skills_profile(load_market_skills(), load_role_catalogue(), request.evidence)


@router.post("/api/progression/market-plan", response_model=MarketPlanResponse)
async def post_market_plan(request: MarketPlanRequest) -> MarketPlanResponse:
    _verified(request.evidence, "The market plan")
    catalogue = load_role_catalogue()
    target = day1._resolve_role(catalogue, request.targetRoleId) if request.targetRoleId else None
    try:
        return market_plan(
            load_market_skills(), catalogue, request.evidence, request.targetCategoryId, target,
            request.chosenSkillIds, day1.current_date(),
        )
    except UnknownCategory:
        raise HTTPException(422, UNKNOWN_CATEGORY) from None
    except UnknownSkill:
        raise HTTPException(422, UNKNOWN_SKILL) from None
