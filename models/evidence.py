"""Pydantic v2 models for the Day 1 contract in PROJECT_BRIEF.md.

JSON field names are camelCase to match the contract exactly. The trust level
of every evidence item is derived here from its source type; a value sent by a
client is always discarded and recomputed (AGENTS.md section 4).
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator


TrustLevel = Literal["claimed", "supported", "verified", "demonstrated"]
SourceType = Literal[
    "cv", "manual",
    "linkedin_pdf", "social_export", "screenshot", "certificate_upload",
    "github", "credential_url", "referee",
    "project_review", "mentor_review", "assessment", "recorded_answer",
]
EvidenceCategory = Literal[
    "skill", "experience", "project", "education", "achievement", "certificate", "language",
]
RoleFamily = Literal[
    "backend", "frontend", "fullstack", "mobile", "data",
    "ml_ai", "devops_cloud", "qa", "embedded", "cybersecurity", "other",
]
EnglishLevel = Literal["basic", "intermediate", "advanced", "fluent"]
# experienced_job: a real checked posting that asks for substantial prior experience.
# Never shown as entry-level and never listed in the "now" lens (PROJECT_BRIEF.md).
RoleType = Literal["internship", "entry_level_job", "experienced_job"]

# The one source of truth for the trust ladder (contract "Shared types" table).
TRUST_BY_SOURCE: dict[str, TrustLevel] = {
    "cv": "claimed", "manual": "claimed",
    "linkedin_pdf": "supported", "social_export": "supported",
    "screenshot": "supported", "certificate_upload": "supported",
    "github": "verified", "credential_url": "verified", "referee": "verified",
    "project_review": "demonstrated", "mentor_review": "demonstrated",
    "assessment": "demonstrated", "recorded_answer": "demonstrated",
}
TRUST_RANK: dict[str, int] = {"claimed": 1, "supported": 2, "verified": 3, "demonstrated": 4}


def trust_level_for(source_type: str) -> TrustLevel:
    """Map a source type to its trust level. Never consults the AI or the client."""
    return TRUST_BY_SOURCE[source_type]


class EvidenceItem(BaseModel):
    """A signed evidence item. Unknown extra keys are ignored."""

    id: Annotated[str, Field(min_length=1, max_length=64)]
    claim: Annotated[str, Field(min_length=1, max_length=1000)]
    category: EvidenceCategory
    sourceType: SourceType
    sourceRef: Annotated[str, Field(max_length=300)]
    quote: Annotated[str, Field(min_length=1, max_length=2000)]
    trustLevel: TrustLevel
    userApproved: bool = False
    # Ids of CV/manual items this item backs up (LinkedIn only). Signed by the server,
    # so a client cannot add matches. A linkedin_pdf item counts toward any view only
    # when one of these ids is an approved cv/manual item in the same request.
    matchesEvidenceIds: Annotated[list[Annotated[str, Field(max_length=64)]], Field(max_length=50)] = Field(
        default_factory=list
    )
    signature: Annotated[str, Field(max_length=128)] = ""

    @model_validator(mode="before")
    @classmethod
    def derive_trust_level(cls, data):
        # Client-supplied trustLevel is discarded, valid or not.
        if isinstance(data, dict):
            data = dict(data)
            source = data.get("sourceType")
            data["trustLevel"] = TRUST_BY_SOURCE.get(source, "claimed") if isinstance(source, str) else "claimed"
        return data


class LinkedInEvidenceItem(EvidenceItem):
    """Kept for compatibility; matchesEvidenceIds now lives (signed) on EvidenceItem."""


class CandidateProfile(BaseModel):
    targetRoleFamily: RoleFamily | None = None
    educationLevel: Annotated[str, Field(max_length=200)] | None = None
    major: Annotated[str, Field(max_length=200)] | None = None
    graduationYear: Annotated[int, Field(ge=1950, le=2100)] | None = None
    location: Annotated[str, Field(max_length=200)] | None = None
    englishLevel: EnglishLevel | None = None


class EvidenceExtractionResponse(BaseModel):
    profileDraft: CandidateProfile
    evidence: list[EvidenceItem]
    droppedClaims: int


class LinkedInExtractionResponse(BaseModel):
    profileDraft: CandidateProfile
    evidence: list[LinkedInEvidenceItem]
    droppedClaims: int


class OpportunityConfidence(BaseModel):
    status: Literal["primary_source_checked", "check_outdated", "unverified", "warning"]
    checkedOn: str | None
    sourceUrls: list[str]
    note: str | None


class Employer(BaseModel):
    """Who posted the role and where. Never who checked it (PROJECT_BRIEF.md "Employer is not the checker")."""

    name: str
    legalEntity: str | None
    logoPath: str
    careersHost: str


class RoleSummary(BaseModel):
    roleId: str
    title: str
    company: str
    type: RoleType
    roleFamily: RoleFamily
    location: str
    deadline: str | None
    confidence: OpportunityConfidence
    requirementVersion: int
    # Defaults keep analyses saved before these fields existed readable.
    employer: Employer | None = None
    postingId: str | None = None
    sourceUrl: str | None = None


class RolesResponse(BaseModel):
    roles: list[RoleSummary]
    fixtures: bool


class CriterionLink(BaseModel):
    criterionId: Annotated[str, Field(min_length=1, max_length=100)]
    evidenceId: Annotated[str, Field(min_length=1, max_length=64)]
    quote: Annotated[str, Field(min_length=1, max_length=2000)]
    signature: Annotated[str, Field(max_length=128)] = ""


class EligibilityRow(BaseModel):
    criterionId: str
    label: str
    state: Literal["appears_satisfied", "appears_unmet", "unresolved", "not_applicable"]
    basis: Literal["rule", "evidence", "none"]
    evidenceIds: list[str]


class CriterionResult(BaseModel):
    criterionId: str
    label: str
    weight: float
    status: Literal["met", "partial", "missing"]
    bestTrustLevel: TrustLevel | None
    credit: float
    evidenceIds: list[str]
    quotes: list[str]
    impact: float
    # Skill tags from the requirement set; the report's skill graph opens tracks by these.
    skills: list[str] = []


class FitView(BaseModel):
    score: int
    goalAlignment: Literal["toward_target", "adjacent", "off_path", "no_target"]


class ReadinessView(BaseModel):
    score: int


DISCLAIMER = "This is a readiness measure, not a hiring prediction."


class Views(BaseModel):
    confidence: OpportunityConfidence
    eligibility: list[EligibilityRow]
    fit: FitView
    readiness: ReadinessView
    criteria: list[CriterionResult]
    topGap: CriterionResult | None
    disclaimer: Literal["This is a readiness measure, not a hiring prediction."] = DISCLAIMER


class RuleVersions(BaseModel):
    # New responses say v2. A saved analysis keeps the versions it was computed with,
    # so rows saved before the v2 rules still read back (and say v1).
    readiness: Literal["readiness-v1", "readiness-v2"] = "readiness-v2"
    fit: Literal["fit-v1", "fit-v2"] = "fit-v2"
    eligibility: Literal["eligibility-v1", "eligibility-v2"] = "eligibility-v2"
    requirementSet: int


class AnalyzeRequest(BaseModel):
    roleId: Annotated[str, Field(min_length=1, max_length=100)]
    profile: CandidateProfile
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]


class AnalyzeResponse(BaseModel):
    role: RoleSummary
    links: list[CriterionLink]
    views: Views
    explanation: str | None
    ruleVersions: RuleVersions


class WhatIfEntry(BaseModel):
    criterionId: Annotated[str, Field(min_length=1, max_length=100)]
    assumeTrustLevel: TrustLevel


class ScoreRequest(BaseModel):
    roleId: Annotated[str, Field(min_length=1, max_length=100)]
    profile: CandidateProfile
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]
    links: Annotated[list[CriterionLink], Field(max_length=2000)]
    whatIf: Annotated[list[WhatIfEntry], Field(max_length=200)] = Field(default_factory=list)


class Baseline(BaseModel):
    fit: int
    readiness: int


class ScoreResponse(BaseModel):
    views: Views
    baseline: Baseline
    whatIfApplied: bool

