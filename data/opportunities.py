"""Hand-curated opportunity seeds; deliberately empty until manual verification.

Seed metadata stays internal. Pass ``seed.opportunity`` to the existing
analyze-readiness flow; no seed fields are added to its API contract.
"""

from datetime import date, datetime

from pydantic import BaseModel, Field, HttpUrl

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
