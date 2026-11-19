"""Public mentor profiles; deliberately empty until real mentors consent.

Only people who agreed in writing to be listed may appear here (AGENTS.md
sections 7 and 9). Founding mentors are labelled "founding" and are never
presented as BRIDGE placements. Contact details stay in ``data/private/``.

Linking a mentor's BRIDGE account (``account_id``): leave it ``None`` until the
mentor has signed up and an admin has set their ``app_metadata.bridge_role`` to
``mentor`` in Supabase. Then a person copies the mentor's Supabase auth user id
here by hand. Learners share by the mentor's ``id`` slug and the server resolves
it to ``account_id`` (PROJECT_BRIEF.md "Storage and sharing contract"). No
endpoint returns ``account_id``; ``GET /api/mentors`` only reports whether it is
set. The database still checks the role when a share is created.

Mentor expertise follows the same trust ladder as candidate evidence: a role
or skill is "claimed" until backed by a second source or independent check.
"""

from typing import Literal
from uuid import UUID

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
    account_id: UUID | None = Field(
        default=None, description="Supabase auth user id, set by hand once the account has bridge_role 'mentor'. Never exposed."
    )


MENTORS: list[Mentor] = []
