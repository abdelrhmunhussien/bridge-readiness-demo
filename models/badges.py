"""Pilot badge contracts (PROJECT_BRIEF.md "Trust layer contract", badge-rules-v2).

camelCase JSON like the rest of the API. Nothing here decides eligibility or
status; that is code in ``services/badges.py``.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from models.evidence import CriterionLink, EvidenceCategory, EvidenceItem, SourceType


BadgeType = Literal["skill_evidence"]
BadgeStatus = Literal["active", "renewal_due", "expired", "revoked"]
Visibility = Literal["private", "link"]
RefusalCode = Literal["no_linked_evidence", "not_backed_by_cv", "insufficient_trust"]

BADGE_DISCLAIMER = "Pilot badge. It covers only the scope shown and is not a hiring prediction."


class BadgeScope(BaseModel):
    roleId: str
    roleTitle: str
    company: str
    criterionId: str
    criterionLabel: str
    requirementVersion: int


class BadgeEvidence(BaseModel):
    """What the badge page shows for one qualifying item. No quote, no source file."""

    id: str
    claim: str
    category: EvidenceCategory
    sourceType: SourceType
    trustLevel: Literal["verified", "demonstrated"]
    reviewer: str


class BadgePage(BaseModel):
    id: str
    type: BadgeType
    pilot: Literal[True] = True
    scope: BadgeScope
    notCovered: list[str]
    evidence: list[BadgeEvidence]
    evidenceIds: list[str]
    reviewer: str
    rubricVersion: str
    issuedOn: str
    expiresOn: str
    status: BadgeStatus
    statusReason: str | None
    revokedOn: str | None
    appeal: str | None
    visibility: Visibility
    # Computed per response, never stored: true only for the signed-in holder.
    isHolder: bool = False
    disclaimer: Literal["Pilot badge. It covers only the scope shown and is not a hiring prediction."] = BADGE_DISCLAIMER


class IssueBadgeRequest(BaseModel):
    """Unknown fields (for example a payment status) are ignored, never read."""

    type: BadgeType = "skill_evidence"
    roleId: Annotated[str, Field(min_length=1, max_length=100)]
    criterionId: Annotated[str, Field(min_length=1, max_length=100)]
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]
    links: Annotated[list[CriterionLink], Field(max_length=2000)] = Field(default_factory=list)


class IssueBadgeResponse(BaseModel):
    issued: bool
    reasonCode: RefusalCode | None
    reason: str | None
    badge: BadgePage | None


class VisibilityRequest(BaseModel):
    visibility: Visibility


class RevokeRequest(BaseModel):
    reason: Annotated[str, Field(min_length=3, max_length=500)]
