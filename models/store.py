"""Pydantic models for PROJECT_BRIEF.md "Storage and sharing contract".

camelCase JSON, like the Day 1 contract. A saved analysis is a packet: role summary,
code-computed views, rule versions, and the approved signed evidence and links the
views use. Viewers (mentor or company) get a smaller packet without signatures,
links or source references.
"""

from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field

from models.evidence import (
    CandidateProfile, CriterionLink, EvidenceCategory, EvidenceItem, FitView, ReadinessView,
    RoleSummary, RuleVersions, SourceType, TrustLevel, Views,
)


class SaveAnalysisRequest(BaseModel):
    roleId: Annotated[str, Field(min_length=1, max_length=100)]
    profile: CandidateProfile
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]
    links: Annotated[list[CriterionLink], Field(max_length=2000)]


class SavedAnalysis(BaseModel):
    id: str
    createdAt: str
    role: RoleSummary
    views: Views
    ruleVersions: RuleVersions
    evidence: list[EvidenceItem]
    links: list[CriterionLink]


class AnalysisSummary(BaseModel):
    id: str
    createdAt: str
    role: RoleSummary
    fit: FitView
    readiness: ReadinessView


class AnalysesResponse(BaseModel):
    analyses: list[AnalysisSummary]


class CreateShareRequest(BaseModel):
    viewerId: UUID


class Share(BaseModel):
    id: str
    viewerId: str
    createdAt: str
    revokedAt: str | None
    active: bool


class SharesResponse(BaseModel):
    shares: list[Share]


class IncomingShare(BaseModel):
    shareId: str
    learnerId: str
    createdAt: str


class IncomingSharesResponse(BaseModel):
    shares: list[IncomingShare]


class SharedEvidence(BaseModel):
    id: str
    claim: str
    category: EvidenceCategory
    sourceType: SourceType
    trustLevel: TrustLevel
    quote: str


class SharedAnalysis(BaseModel):
    id: str
    createdAt: str
    role: RoleSummary
    views: Views
    ruleVersions: RuleVersions
    evidence: list[SharedEvidence]


class SharedAnalysesResponse(BaseModel):
    learnerId: str
    analyses: list[SharedAnalysis]
