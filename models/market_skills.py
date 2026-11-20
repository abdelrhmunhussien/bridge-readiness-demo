"""Pydantic models for the market skills contract (PROJECT_BRIEF.md "Market skills contract")."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from models.evidence import EvidenceItem, TrustLevel


PROFILE_RULE = "skills-profile-v1"
PLAN_RULE = "market-plan-v1"
PLAN_DISCLAIMER = (
    "A market-based guide from checked postings and market sources. "
    "It is not a hiring prediction and never changes your Readiness or Fit."
)
NOT_NEEDED_REASON = "Not asked for in this lane's checked postings"
MarketEvidence = Literal["postings", "market_sources", "both"]
SkillStatus = Literal["have", "missing"]

_Id = Annotated[str, Field(min_length=1, max_length=100)]


# ---- GET /api/skills/map -----------------------------------------------------------------

class MapSource(BaseModel):
    id: str
    title: str
    url: str | None
    publisher: str
    checkedOn: str
    publishedOn: str | None


class MapPosition(BaseModel):
    id: str
    label: str


class MapSkill(BaseModel):
    id: str
    label: str
    labelAr: str | None
    core: bool
    checkedPostings: int
    totalCheckedPostings: int
    marketEvidence: MarketEvidence
    stale: bool
    sourceIds: list[str]
    addedOn: str | None
    lastChangedOn: str | None


class MapCategory(BaseModel):
    id: str
    label: str
    labelAr: str | None
    summary: str
    positions: list[MapPosition]
    skills: list[MapSkill]


class SkillsMapResponse(BaseModel):
    version: int
    generatedOn: str
    reviewStatus: str
    affectsScoring: Literal[False] = False
    sources: list[MapSource]
    coreSkillIds: list[str]
    categories: list[MapCategory]


# ---- POST /api/skills/profile ------------------------------------------------------------

class SkillsProfileRequest(BaseModel):
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]


class Coverage(BaseModel):
    have: int
    total: int


class ProfileSkill(BaseModel):
    id: str
    label: str
    core: bool
    status: SkillStatus
    bestTrustLevel: TrustLevel | None
    evidenceIds: list[str]
    checkedPostings: int
    totalCheckedPostings: int


class ProfileTrack(BaseModel):
    categoryId: str
    label: str
    labelAr: str | None
    coverage: Coverage
    skills: list[ProfileSkill]


class SkillsProfileResponse(BaseModel):
    tracks: list[ProfileTrack]
    unmatchedEvidenceIds: list[str]
    ruleVersion: Literal["skills-profile-v1"] = PROFILE_RULE


# ---- POST /api/progression/market-plan ---------------------------------------------------

class MarketPlanRequest(BaseModel):
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]
    targetCategoryId: _Id | None = None
    targetRoleId: _Id | None = None
    chosenSkillIds: Annotated[list[_Id], Field(max_length=20)] = Field(default_factory=list)


class SkillStep(BaseModel):
    id: str
    label: str
    status: SkillStatus
    bestTrustLevel: TrustLevel | None
    why: str
    proofArtifact: str
    checkedPostings: int
    totalCheckedPostings: int
    optional: bool = False
    sourceStale: bool = False


class EmergingSource(BaseModel):
    title: str
    url: str | None
    publisher: str


class EmergingStep(SkillStep):
    addedOn: str
    source: EmergingSource


class NotNeededSkill(BaseModel):
    id: str
    label: str
    reason: str


class PlanGroups(BaseModel):
    everyone: list[SkillStep]
    lane: list[SkillStep]
    role: list[SkillStep]
    notNeeded: list[NotNeededSkill]
    emerging: list[EmergingStep]
    optional: list[SkillStep]


class MarketPlanResponse(BaseModel):
    dataVersion: str
    ruleVersion: Literal["market-plan-v1"] = PLAN_RULE
    targetCategoryId: str | None
    targetRoleId: str | None
    groups: PlanGroups
    optionalTotal: int
    steps: list[SkillStep]
    marketUpdatedOn: str
    disclaimer: str = PLAN_DISCLAIMER
    affectsScoring: Literal[False] = False
