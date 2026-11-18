"""Public mentor profiles; deliberately empty until real mentors consent.

Only people who agreed in writing to be listed may appear here (AGENTS.md
sections 7 and 9). Founding mentors are labelled "founding" and are never
presented as BRIDGE placements. Contact details stay in ``data/private/``.

Mentor expertise follows the same trust ladder as candidate evidence: a role
or skill is "claimed" until backed by a second source or independent check.
"""

from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


TrustLevel = Literal["claimed", "supported", "verified", "demonstrated"]


class MentorExpertise(BaseModel):
    skill: str = Field(min_length=1, description="Criterion-style skill tag, e.g. 'rest-apis'")
    evidence_summary: str = Field(min_length=1)
    trust_level: TrustLevel


class Mentor(BaseModel):
    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    display_name: str = Field(min_length=1)
    label: Literal["founding", "alumni", "expert"]
    roles: list[str] = Field(min_length=1, description="Roles held, e.g. 'Backend engineer (2024-now)'")
    based_in_egypt: bool
    expertise: list[MentorExpertise] = Field(min_length=1)
    languages: list[Literal["ar", "en"]] = Field(min_length=1)
    styles: list[Literal["direct", "encouraging", "structured", "open"]] = Field(min_length=1)
    booking_url: HttpUrl
    company_disclosure: str | None = Field(
        default=None, description="Required when mentoring candidates for the mentor's own employer"
    )
    consent_to_list: Literal[True]


MENTORS: list[Mentor] = []
