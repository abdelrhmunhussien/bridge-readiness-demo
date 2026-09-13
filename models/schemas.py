"""Pydantic v2 models for the contract in PROJECT_BRIEF.md.

Public field names deliberately match the frontend's camelCase JSON keys.
Scores are percentages; scoring weights belong in the scoring service.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator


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
        "internship", "scholarship", "fellowship", "accelerator", "competition"
    ]
    description: str
    fieldTags: list[str]
    requiredDocuments: list[str]
    selectionCriteria: list[str]
    minimumRequirements: list[str]
    niceToHave: list[str]
    language: Literal["en", "ar"]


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
