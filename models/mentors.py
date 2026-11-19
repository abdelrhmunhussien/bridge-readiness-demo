"""Public mentor card for GET /api/mentors (PROJECT_BRIEF.md "Storage and sharing contract").

Only fields the mentor approved for listing. The mentor's account id is never a field here.
"""

from typing import Literal

from pydantic import BaseModel

from data.mentors import TrustLevel


class MentorExpertiseCard(BaseModel):
    skill: str
    evidenceSummary: str
    trustLevel: TrustLevel


class MentorCard(BaseModel):
    id: str
    displayName: str
    label: Literal["founding", "alumni", "expert"]
    roles: list[str]
    languages: list[Literal["ar", "en"]]
    styles: list[Literal["direct", "encouraging", "structured", "open"]]
    bookingUrl: str
    companyDisclosure: str | None
    expertise: list[MentorExpertiseCard]
    canReceiveShares: bool


class MentorsResponse(BaseModel):
    mentors: list[MentorCard]
