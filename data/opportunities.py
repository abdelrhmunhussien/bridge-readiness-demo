"""Hand-curated opportunity and role seeds; deliberately empty until manual checking.

Legacy ``OpportunitySeed`` feeds the old analyze-readiness flow. Day 1 roles
(types ``internship`` and ``entry_level_job``) are ``RoleSeed`` entries below.
"""

import os
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl, model_validator

from data.requirement_sets import REQUIREMENT_SETS, RequirementSet
from models.schemas import Opportunity


class OpportunitySeed(BaseModel):
    """One manually verified program/intake and its source provenance."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    opportunity: Opportunity
    provider: str = Field(min_length=1)
    intake: str = Field(min_length=1)
    source_urls: list[HttpUrl] = Field(min_length=1)
    verified_on: date
    verified_by: str = Field(min_length=1)
    # None means no precise deadline was recorded, NOT that applications are open.
    application_deadline: datetime | None = None
    verification_notes: str = Field(min_length=1)


# Add 12–15 real opportunities here only after a human checks primary sources.
# Do not add synthetic fixtures or label generated content as hand-verified.
# For each entry, manually verify and record:
# - Official provider, program title, opportunity type, and specific intake/year.
# - Primary source URLs, reviewer identity, and the date sources were checked.
# - Application status, deadline AND timezone (or rolling/unknown in notes).
# - Country/residency, education, age, language, and experience eligibility.
# - Required documents, distinguishing mandatory evidence from optional extras.
# - Published selection criteria, field tags, and genuine nice-to-have criteria.
# - Exact Arabic wording against its source; preserve meaning when translating.
# - Source conflicts, missing requirements, and uncertainties in verification_notes.
# At least three entries should have Arabic-language source material. Set
# Opportunity.language from the opportunity text, not the student's nationality.
# Give each program/intake a unique stable ID; recheck dated claims before demos.
# Metadata records human review, but a Pydantic model cannot prove its accuracy.
CURATED_OPPORTUNITIES: list[OpportunitySeed] = []


def get_sample_opportunities() -> list[OpportunitySeed]:
    """Return curated demo seeds in curation order (empty until populated).

    'Sample' means a selection of real curated programs, never fake examples.
    Deep copies prevent callers from modifying the in-memory source dataset.
    """
    return [seed.model_copy(deep=True) for seed in CURATED_OPPORTUNITIES]


def get_opportunity_by_id(opportunity_id: str) -> OpportunitySeed | None:
    """Return a copy of the seed with the exact stable ID, or None if absent."""
    for seed in CURATED_OPPORTUNITIES:
        if seed.id == opportunity_id:
            return seed.model_copy(deep=True)
    return None


# ---------------------------------------------------------------------------
# Day 1 role catalogue (GET /api/roles, /api/analyze, /api/score).
#
# Separate from OpportunitySeed so the legacy /api/analyze-readiness model is
# untouched. Each RoleSeed links to data/requirement_sets.py by id:
# ``RequirementSet.role_id == RoleSeed.id``. A role without a requirement set is
# not served.
# ---------------------------------------------------------------------------

RoleFamily = Literal[
    "backend", "frontend", "fullstack", "mobile", "data",
    "ml_ai", "devops_cloud", "qa", "embedded", "cybersecurity", "other",
]


class RoleSeed(BaseModel):
    """One tech internship or entry-level role, checked by a human at its source."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    title: str = Field(min_length=1)
    title_ar: str | None = None
    company: str = Field(min_length=1)
    type: Literal["internship", "entry_level_job"]
    role_family: RoleFamily
    location: str = Field(min_length=1)
    language: Literal["en", "ar"] = "en"
    source_urls: list[HttpUrl] = Field(default_factory=list)
    # Date a human last checked the official source; None = never checked (unverified).
    checked_on: date | None = None
    checked_by: str | None = None
    # None = no deadline published, NOT that applications are open.
    application_deadline: date | None = None
    # A recorded warning signal (e.g. "Posting removed from careers page").
    warning_note: str | None = None
    founder_connection: str | None = Field(
        default=None, description="Disclose on screen any company connected to the founders"
    )

    @model_validator(mode="after")
    def checked_roles_need_sources(self) -> "RoleSeed":
        if self.checked_on is not None and (not self.source_urls or not self.checked_by):
            raise ValueError("A checked role needs source_urls and checked_by")
        return self


# Add real roles only after a human checks the official source. Never add
# synthetic roles here; dev fixtures live in tests/fixtures/dev_roles.py.
CURATED_ROLES: list[RoleSeed] = []


@dataclass(frozen=True)
class RoleCatalogue:
    roles: list[RoleSeed]
    requirement_sets: list[RequirementSet]
    fixtures: bool

    def role(self, role_id: str) -> RoleSeed | None:
        return next((role for role in self.roles if role.id == role_id), None)

    def latest_requirement_set(self, role_id: str) -> RequirementSet | None:
        versions = [rs for rs in self.requirement_sets if rs.role_id == role_id]
        return max(versions, key=lambda rs: rs.version) if versions else None


def fixtures_enabled() -> bool:
    """Dev fixtures load only when BRIDGE_DEV_FIXTURES is exactly "true"."""
    return os.environ.get("BRIDGE_DEV_FIXTURES") == "true"


def load_role_catalogue() -> RoleCatalogue:
    """Curated roles, or (dev only) the labelled fixtures. Never both mixed.

    Local testing only: BRIDGE_DEV_FIXTURES=candidates loads the imported real postings in
    tests/fixtures/candidate_roles.json (checked by the project owner, self-reviewed).
    """
    if os.environ.get("BRIDGE_DEV_FIXTURES") == "candidates":
        import json
        from pathlib import Path

        rows = json.loads((Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "candidate_roles.json").read_text())
        return RoleCatalogue(
            roles=[RoleSeed(**row["role"]) for row in rows],
            requirement_sets=[RequirementSet(**row["requirements"]) for row in rows],
            fixtures=False,
        )
    if fixtures_enabled():
        from tests.fixtures.dev_roles import DEV_REQUIREMENT_SETS, DEV_ROLES

        return RoleCatalogue(
            roles=[role.model_copy(deep=True) for role in DEV_ROLES],
            requirement_sets=[rs.model_copy(deep=True) for rs in DEV_REQUIREMENT_SETS],
            fixtures=True,
        )
    return RoleCatalogue(
        roles=[role.model_copy(deep=True) for role in CURATED_ROLES],
        requirement_sets=[rs.model_copy(deep=True) for rs in REQUIREMENT_SETS],
        fixtures=False,
    )
