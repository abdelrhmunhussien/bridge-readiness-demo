"""Pydantic models for the progression contract (PROJECT_BRIEF.md "Progression contract")."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from models.evidence import (
    DISCLAIMER, CriterionLink, CriterionResult, Employer, EvidenceItem, OpportunityConfidence, RoleSummary, RoleType,
    TrustLevel,
)


PROGRESSION_VERSION = "progression-v1"
OPPORTUNITIES_VERSION = "opportunities-v1"
CARRIED_NOTE = (
    "Carried readiness is an estimate from shared skill tags. "
    "Run the analysis for a role to get its analysed readiness."
)
GoalAlignment = Literal["toward_target", "adjacent", "off_path", "no_target"]
Basis = Literal["analysed", "carried"]

_RoleId = Annotated[str, Field(min_length=1, max_length=100)]


class _EvidenceInput(BaseModel):
    currentRoleId: _RoleId
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]
    links: Annotated[list[CriterionLink], Field(max_length=2000)]
    targetRoleId: _RoleId | None = None


class ProgressionRequest(_EvidenceInput):
    pass


class OpportunitiesRequest(_EvidenceInput):
    lens: Literal["now", "goal"]


class AnalysedScore(BaseModel):
    score: int
    basis: Literal["analysed"] = "analysed"


class CarriedScore(BaseModel):
    score: int
    basis: Literal["carried"] = "carried"


class Score(BaseModel):
    score: int
    basis: Basis


class CarriedCriterion(BaseModel):
    criterionId: str
    label: str
    fromCriterionId: str
    sharedSkills: list[str]
    bestTrustLevel: TrustLevel
    evidenceIds: list[str]


class ProgressionRole(BaseModel):
    roleId: str
    title: str
    company: str
    type: RoleType
    employer: Employer | None = None
    postingId: str | None = None
    sourceUrl: str | None = None
    confidence: OpportunityConfidence
    requirementVersion: int
    readiness: CarriedScore
    carriedCriteria: list[CarriedCriterion]
    topGap: CriterionResult | None
    goalAlignment: GoalAlignment


class CurrentRole(BaseModel):
    roleId: str
    title: str
    company: str
    type: RoleType
    employer: Employer | None = None
    readiness: AnalysedScore


class ProgressionResponse(BaseModel):
    rule: Literal["progression-v1"] = PROGRESSION_VERSION
    readinessRule: Literal["readiness-v2"] = "readiness-v2"
    sortedBy: Literal["readiness desc, then roleId asc"] = "readiness desc, then roleId asc"
    fixtures: bool
    current: CurrentRole
    targetRoleId: str | None
    roles: list[ProgressionRole]
    note: str = CARRIED_NOTE
    disclaimer: Literal["This is a readiness measure, not a hiring prediction."] = DISCLAIMER


class OpportunityEntry(BaseModel):
    role: RoleSummary
    isCurrent: bool
    isTarget: bool
    goalAlignment: GoalAlignment
    sharedSkills: list[str]
    overlap: int
    fit: Score | None
    readiness: Score | None


class OpportunitiesResponse(BaseModel):
    lens: Literal["now", "goal"]
    rule: Literal["opportunities-v1"] = OPPORTUNITIES_VERSION
    sortedBy: str
    fixtures: bool
    targetRoleId: str | None
    roles: list[OpportunityEntry]
    disclaimer: Literal["This is a readiness measure, not a hiring prediction."] = DISCLAIMER
