"""Public mentor profiles: only real people who consented to be listed.

Only people who agreed to be listed may appear here (AGENTS.md sections 7 and
9). Founding mentors are labelled "founding" and are never presented as BRIDGE
placements. Contact details stay in ``data/private/``.

The directory is loaded from ``data/mentors_directory.json``. That file is
written by ``scripts/promote_mentor_candidates.py`` only after a person confirms
listing consent (``--confirm-consent``); it is not a scrape. Fields a mentor did
not confirm (languages, styles, booking link, based in Egypt) stay empty/None:
never guess them. Photos are not stored: a mentor photo must be the mentor's own
file, served same-origin (MENTORS.md). Tests use their own synthetic fixtures.

Linking a mentor's BRIDGE account (``account_id``): leave it ``None`` until the
mentor has signed up. Then the founder runs ``scripts/link_mentor.py link``, which
sets their ``app_metadata.bridge_role`` to ``mentor`` and writes the Supabase auth
user id here (MENTORS.md "Linking a mentor's account"). Learners share by the mentor's ``id`` slug and the server resolves
it to ``account_id`` (PROJECT_BRIEF.md "Storage and sharing contract"). No
endpoint returns ``account_id``; ``GET /api/mentors`` only reports whether it is
set. The database still checks the role when a share is created.

Mentor expertise follows the same trust ladder as candidate evidence: a role
or skill is "claimed" until backed by a second source or independent check.
``topics`` is the matching surface: ``keywords`` are literal tags the
deterministic matcher compares with a candidate's skills; ``criterion_ids`` link a
topic to role requirements. Question examples are never parsed for ranking.
"""

import json
from pathlib import Path
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, HttpUrl


TrustLevel = Literal["claimed", "supported", "verified", "demonstrated"]
MentorStyle = Literal["direct", "encouraging", "structured", "open"]
VerificationStatus = Literal["unverified", "link_checked", "mentor_confirmed"]
ProfileSource = Literal["bitroot_companion", "linkedin_pdf", "official_linkedin_api", "manual"]


class MentorExpertise(BaseModel):
    skill: str = Field(min_length=1, description="Criterion-style skill tag, e.g. 'rest-apis'")
    evidence_summary: str = Field(min_length=1)
    trust_level: TrustLevel


class MentorTopic(BaseModel):
    """An area the mentor says they can help with."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    label: str = Field(min_length=1)
    label_ar: str | None = None
    keywords: list[str] = Field(default_factory=list, description="Literal tags for deterministic matching")
    question_examples: list[str] = Field(
        default_factory=list, description="Shown as suggestions only; never parsed for ranking"
    )
    criterion_ids: list[str] = Field(default_factory=list, description="Requirement-set criterion ids")


class Mentor(BaseModel):
    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    display_name: str = Field(min_length=1)
    label: Literal["founding", "alumni", "expert"]
    roles: list[str] = Field(min_length=1, description="Roles held, e.g. 'Backend engineer (2024-now)'")
    role_ids: list[str] = Field(default_factory=list, description="Target role ids the mentor can support")
    based_in_egypt: bool | None = Field(default=None, description="None means not confirmed. Never exposed.")
    expertise: list[MentorExpertise] = Field(min_length=1)
    topics: list[MentorTopic] = Field(default_factory=list)
    languages: list[Literal["ar", "en"]] = Field(default_factory=list, description="Confirmed only; [] = unknown")
    styles: list[MentorStyle] = Field(default_factory=list, description="Confirmed only; [] = unknown")
    booking_url: HttpUrl | None = Field(default=None, description="Only a link the mentor gave")
    company_disclosure: str | None = Field(
        default=None, description="Required when mentoring candidates for the mentor's own employer"
    )
    accepting_requests: bool = True
    consent_to_list: Literal[True]
    linkedin_url: HttpUrl | None = Field(default=None, description="A link the mentor supplied; not a verification claim")
    experience: list[str] = Field(default_factory=list, description="Short self-reported experience lines")
    verification_status: VerificationStatus = "unverified"
    verification_note: str | None = None
    profile_source: ProfileSource | None = None
    account_id: UUID | None = Field(
        default=None, description="Supabase auth user id, set by hand once the account has bridge_role 'mentor'. Never exposed."
    )


_DIRECTORY_PATH = Path(__file__).with_name("mentors_directory.json")


def _load_directory() -> list[Mentor]:
    if not _DIRECTORY_PATH.exists():
        return []
    rows = json.loads(_DIRECTORY_PATH.read_text(encoding="utf-8"))
    # Photo URLs pointed at another company's storage; they are never loaded.
    return [Mentor.model_validate({k: v for k, v in row.items() if k != "photo_url"}) for row in rows]


# Real, consenting mentors only (listing consent confirmed by the BRIDGE admin on
# 2026-11-19). Never add sample people or fictional expertise.
MENTORS: list[Mentor] = _load_directory()


# Featured on the landing page (PROJECT_BRIEF.md "Mentor list and matching"). A short,
# hand-kept list of listed mentors who accept requests, chosen so their topics differ:
# fundraising, software and AI, go-to-market, data and engineering, team and culture,
# finance. It is not a ranking: the landing shows them in name order. Ids that are no
# longer listed are ignored. Change it only by editing this list.
FEATURED_MENTOR_IDS: tuple[str, ...] = (
    "bitroot-e62b4c00f6c1",  # Bassem Raafat: venture capital, fundraising
    "bitroot-79df1adfbe44",  # Khaled Fakharany: software architecture, agentic AI
    "bitroot-1e2466d270a7",  # Mona EL Gazzar: go-to-market, customer segmentation
    "bitroot-7a982cbceb7b",  # Karim Tawfik: software and data architecture, devops
    "bitroot-b5e1d15b6f06",  # Mona Seliem: company culture, hiring, coaching
    "bitroot-26b86769201b",  # Ahmed Erman: cashflow, legal, tax
)
