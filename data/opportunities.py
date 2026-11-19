"""Project-owner-verified opportunity seeds and their public projection.

Reviewer identity and verification notes stay internal. Only the public
provenance model in ``models.schemas`` is exposed by ``GET /api/opportunities``;
pass ``seed.opportunity`` to the existing analyze-readiness flow unchanged.
"""

import json
from datetime import date, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl, model_validator

from models.schemas import Opportunity, VerifiedOpportunity


class OpportunitySeed(BaseModel):
    """One manually verified program or job role and its source provenance."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    opportunity: Opportunity
    provider: str = Field(min_length=1)
    intake: str = Field(min_length=1)
    source_urls: list[HttpUrl] = Field(min_length=1)
    arabic_source_urls: list[HttpUrl] = Field(default_factory=list)
    source_type: Literal["official_page", "official_api", "partner_feed", "manual"]
    source_checked_at: datetime
    verified_on: date
    # Company/provider responsible for the official posting, not an independent
    # endorsement of this record. The actual dataset reviewer is separate.
    verified_by: str = Field(min_length=1)
    reviewed_by: str = Field(min_length=1)
    application_status: Literal["open", "closed", "unknown"] = "unknown"
    # None means no precise deadline was recorded, NOT that applications are open.
    application_deadline: datetime | None = None
    deadline_timezone: str | None = None
    verification_notes: str = Field(min_length=1)
    verification_status: Literal["verified", "needs_recheck", "expired"] = "verified"

    @model_validator(mode="after")
    def validate_public_provenance(self) -> "OpportunitySeed":
        for field_name in (
            "provider", "intake", "verified_by", "reviewed_by", "verification_notes"
        ):
            if not getattr(self, field_name).strip():
                raise ValueError(f"{field_name} must not be blank")
        if self.source_checked_at.tzinfo is None:
            raise ValueError("source_checked_at must include a timezone offset")
        if self.application_deadline is not None:
            if self.application_deadline.tzinfo is None:
                raise ValueError("application_deadline must include a timezone offset")
            if not (self.deadline_timezone or "").strip():
                raise ValueError("deadline_timezone is required when application_deadline is set")
        return self

    def to_public(self) -> VerifiedOpportunity:
        """Return only the fields safe to expose to clients."""
        return VerifiedOpportunity(
            id=self.id,
            opportunity=self.opportunity.model_copy(deep=True),
            provider=self.provider,
            intake=self.intake,
            applicationStatus=self.application_status,
            applicationDeadline=self.application_deadline,
            verifiedOn=self.verified_on,
            sourceCheckedAt=self.source_checked_at,
            verifiedBy=self.verified_by,
            sourceUrls=list(self.source_urls),
            arabicSourceUrls=list(self.arabic_source_urls),
        )


# Only project-owner-reviewed records belong in this JSON file. It is separate
# from candidates.json, which always remains unverified staging data. Reviewer
# identity and notes stay server-side and are never returned by the public API.
VERIFIED_OPPORTUNITIES_PATH = Path(__file__).with_name("verified_opportunities.json")


def _load_curated_opportunities() -> list[OpportunitySeed]:
    if not VERIFIED_OPPORTUNITIES_PATH.exists():
        return []
    payload = json.loads(VERIFIED_OPPORTUNITIES_PATH.read_text(encoding="utf-8"))
    if not isinstance(payload, list):
        raise ValueError("verified_opportunities.json must contain a JSON array")
    return [OpportunitySeed.model_validate(item) for item in payload]


CURATED_OPPORTUNITIES: list[OpportunitySeed] = _load_curated_opportunities()


def get_sample_opportunities() -> list[OpportunitySeed]:
    """Return project-owner-verified seeds in curation order.

    'Sample' means a selection of real curated programs and roles, never fake examples.
    Deep copies prevent callers from modifying the in-memory source dataset.
    """
    return [
        seed.model_copy(deep=True)
        for seed in CURATED_OPPORTUNITIES
        if seed.verification_status == "verified"
    ]


def get_verified_opportunities() -> list[VerifiedOpportunity]:
    """Return public, verified-only provenance for the opportunities endpoint."""
    return [
        seed.to_public()
        for seed in CURATED_OPPORTUNITIES
        if seed.verification_status == "verified"
    ]


def get_opportunity_by_id(opportunity_id: str) -> OpportunitySeed | None:
    """Return a copy of the seed with the exact stable ID, or None if absent."""
    for seed in CURATED_OPPORTUNITIES:
        if seed.id == opportunity_id:
            return seed.model_copy(deep=True)
    return None
