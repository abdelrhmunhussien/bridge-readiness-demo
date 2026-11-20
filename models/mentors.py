"""Public mentor card and matching shapes (PROJECT_BRIEF.md "Mentor list and matching").

Only fields the mentor approved for listing. The mentor's account id and location are never
fields here; a photo is only ever a same-origin path (/mentors/<id>.webp|jpg).
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

from data.mentors import MentorStyle, ProfileSource, TrustLevel, VerificationStatus


class MentorExpertiseCard(BaseModel):
    skill: str
    evidenceSummary: str
    trustLevel: TrustLevel


class MentorTopicCard(BaseModel):
    id: str
    label: str
    labelAr: str | None


class MentorCard(BaseModel):
    id: str
    displayName: str
    label: Literal["founding", "alumni", "expert"]
    roles: list[str]
    experience: list[str]
    topics: list[MentorTopicCard]
    languages: list[Literal["ar", "en"]]
    styles: list[MentorStyle]
    bookingUrl: str | None
    linkedinUrl: str | None
    photoPath: str | None = None
    companyDisclosure: str | None
    expertise: list[MentorExpertiseCard]
    acceptingRequests: bool
    verificationStatus: VerificationStatus
    verificationNote: str | None
    profileSource: ProfileSource | None
    featured: bool
    canReceiveShares: bool


class MentorsResponse(BaseModel):
    mentors: list[MentorCard]


Term = Annotated[str, Field(max_length=100)]


class MentorMatchRequest(BaseModel):
    skills: list[Term] = Field(default_factory=list, max_length=20)
    criterionIds: list[Term] = Field(default_factory=list, max_length=20)
    roleId: str | None = Field(default=None, max_length=100)
    language: Literal["ar", "en"] | None = None
    style: MentorStyle | None = None
    limit: int = Field(default=3, ge=1, le=3)

    @field_validator("skills", "criterionIds")
    @classmethod
    def _drop_blanks(cls, values: list[str]) -> list[str]:
        return [value.strip() for value in values if value.strip()]

    @field_validator("roleId")
    @classmethod
    def _blank_role(cls, value: str | None) -> str | None:
        return value.strip() if value and value.strip() else None


class MentorMatch(BaseModel):
    mentor: MentorCard
    reasons: list[str]
    matchedKeywords: list[str]
    matchedCriterionIds: list[str]


class MentorMatchResponse(BaseModel):
    matches: list[MentorMatch]
