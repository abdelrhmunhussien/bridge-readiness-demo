"""Versioned selection criteria for checked roles; deliberately empty until human-checked.

Each role in ``data/opportunities.py`` links to one or more ``RequirementSet``
versions here. A new version is appended (never edited in place) whenever the
company's stated requirements change or the team records a real market signal
that changes the weights. Scoring, gaps and plans recompute from the latest
version and show a "what changed and why" diff against the previous one.

Rules (AGENTS.md sections 5 and 9):
- Criteria come from the role's official source or a recorded MarketSignal.
- Weights are positive and are normalised by code; they need not sum to 1.
- ``mandatory`` criteria feed Eligibility states only, never a numeric score.
- Do not add synthetic or guessed requirement sets.
"""

from datetime import date

from pydantic import BaseModel, Field, HttpUrl


class Criterion(BaseModel):
    """One selection criterion, phrased as an atomic, checkable statement."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    label: str = Field(min_length=1)
    label_ar: str | None = None
    weight: float = Field(gt=0)
    mandatory: bool = False
    # Optional structured rule for mandatory criteria, using the grammar in
    # services/scoring.py::_requirement_met (e.g. "graduationYear <= 2027",
    # "location: Cairo"). Without a rule, eligibility comes from linked evidence.
    rule: str | None = None
    # Set only when the role's source explicitly says this requirement does not
    # apply (e.g. waived for a track). Eligibility then shows "not_applicable".
    not_applicable: bool = False
    skills: list[str] = Field(default_factory=list, description="Skill tags used to pick resources and mentors")


class MarketSignal(BaseModel):
    """A dated observation from a real recruiter, engineer, mentor or alumnus."""

    id: str = Field(min_length=1)
    role: str = Field(min_length=1)
    region: str = Field(min_length=1)
    observation: str = Field(min_length=1)
    contributor: str = Field(min_length=1, description="Role and organisation, not a private name unless consented")
    observed_on: date
    source: str = Field(min_length=1, description="How it was collected, e.g. 'interview, 2026-11-18'")


class RequirementSet(BaseModel):
    role_id: str = Field(min_length=1)
    version: int = Field(ge=1)
    changed_on: date
    change_note: str = Field(min_length=1)
    source_urls: list[HttpUrl] = Field(default_factory=list)
    market_signal_ids: list[str] = Field(default_factory=list)
    criteria: list[Criterion] = Field(min_length=1)


# Append real, human-checked versions here. Keep every past version for diffs.
REQUIREMENT_SETS: list[RequirementSet] = []
MARKET_SIGNALS: list[MarketSignal] = []


def get_requirement_versions(role_id: str) -> list[RequirementSet]:
    """All versions for a role, oldest first (copies)."""
    versions = [rs for rs in REQUIREMENT_SETS if rs.role_id == role_id]
    return [rs.model_copy(deep=True) for rs in sorted(versions, key=lambda rs: rs.version)]


def get_latest_requirement_set(role_id: str) -> RequirementSet | None:
    versions = get_requirement_versions(role_id)
    return versions[-1] if versions else None
