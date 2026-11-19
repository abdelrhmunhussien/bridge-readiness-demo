"""Pydantic v2 models for the contract in PROJECT_BRIEF.md.

Public field names deliberately match the frontend's camelCase JSON keys.
Scores are percentages; scoring weights belong in the scoring service.
"""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, HttpUrl, model_validator


Score = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


class Documents(BaseModel):
    cv: bool
    transcript: bool
    portfolio: bool
    recommendationLetter: bool
    pitchDeck: bool


class StudentProfile(BaseModel):
    name: str
    educationLevel: str
    major: str
    graduationYear: int
    location: str
    skills: list[str]
    experiences: list[str]
    achievements: list[str]
    englishLevel: Literal["basic", "intermediate", "advanced", "fluent"]
    documents: Documents


class Opportunity(BaseModel):
    title: str
    type: Literal[
        "internship", "scholarship", "fellowship", "accelerator", "competition",
        "full_time_job", "part_time_job",
    ]
    description: str
    fieldTags: list[str]
    requiredDocuments: list[str]
    selectionCriteria: list[str]
    minimumRequirements: list[str]
    niceToHave: list[str]
    # Job-specific evidence. These default empty so existing structured
    # opportunity requests keep working; the parser always emits them.
    responsibilities: list[str] = Field(default_factory=list)
    requiredSkills: list[str] = Field(default_factory=list)
    preferredSkills: list[str] = Field(default_factory=list)
    seniority: Literal[
        "entry", "mid", "senior", "lead", "not_specified"
    ] = "not_specified"
    workplace: Literal[
        "onsite", "hybrid", "remote", "not_specified"
    ] = "not_specified"
    location: str = ""
    language: Literal["en", "ar"]


class VerifiedOpportunity(BaseModel):
    """Public provenance for one human-verified opportunity.

    Dataset reviewer identity and verification notes deliberately stay in the
    internal seed. Public ``verifiedBy`` attributes the official posting to its
    provider; it does not assert independent provider endorsement of BRIDGE.
    """

    id: str
    opportunity: Opportunity
    provider: str
    intake: str
    applicationStatus: Literal["open", "closed", "unknown"] = "unknown"
    applicationDeadline: datetime | None = None
    verifiedOn: date
    sourceCheckedAt: datetime
    # The provider that published the official posting. This is source
    # attribution, not a claim that the provider endorsed BRIDGE's record.
    verifiedBy: str
    sourceUrls: list[HttpUrl] = Field(min_length=1)
    arabicSourceUrls: list[HttpUrl] = Field(default_factory=list)


class OpportunitiesResponse(BaseModel):
    opportunities: list[VerifiedOpportunity]


class ReadinessReport(BaseModel):
    score: Score
    fitLevel: Literal["low", "medium", "strong"]
    summary: str
    strengths: list[str]
    gaps: list[str]
    missingDocuments: list[str]
    recommendedActions: list[str]
    applyRecommendation: Literal["apply_now", "improve_first", "not_a_fit"]


class ScoreBreakdown(BaseModel):
    """Unweighted category percentages and the weighted total, all in [0, 100]."""

    documentReadiness: Score
    skillsMatch: Score
    experienceRelevance: Score
    eligibilityMatch: Score
    communicationReadiness: Score
    total: Score


class ActionPlanItem(BaseModel):
    day: Annotated[int, Field(ge=1, le=7)]
    title: str
    description: str
    completed: bool = False


class AnalyzeReadinessRequest(BaseModel):
    profile: StudentProfile
    opportunity: Opportunity | None = None
    opportunityText: str | None = None

    @model_validator(mode="after")
    def require_opportunity_input(self) -> "AnalyzeReadinessRequest":
        # Both inputs are allowed by the contract. The route will prefer the
        # structured opportunity and only parse text when it is absent.
        if self.opportunity is None and (
            self.opportunityText is None or not self.opportunityText.strip()
        ):
            raise ValueError("Provide opportunity or non-blank opportunityText")
        return self


class AnalyzeReadinessResponse(BaseModel):
    report: ReadinessReport
    actionPlan: Annotated[list[ActionPlanItem], Field(min_length=5, max_length=7)]
    scoreBreakdown: ScoreBreakdown

    @model_validator(mode="after")
    def validate_report_consistency(self) -> "AnalyzeReadinessResponse":
        if self.report.score != self.scoreBreakdown.total:
            raise ValueError("Report score must equal the deterministic total")
        days = [item.day for item in self.actionPlan]
        if days != list(range(1, len(days) + 1)):
            raise ValueError("Action plan days must be sequential from Day 1 to Day N")
        return self
