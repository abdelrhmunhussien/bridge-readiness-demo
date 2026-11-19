"""Staging and human-verification workflow for opportunity seeds.

Candidates are unverified source records. They are never imported by the public
API, and nothing here can mark a candidate verified without an explicit reviewer
and verification notes. Use ``build_verified_seed`` only after a human has
checked the primary source and the structured opportunity fields.
"""

from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path
from pprint import pformat
from typing import Iterable, Literal

from pydantic import BaseModel, Field, HttpUrl

from data.opportunities import OpportunitySeed
from models.schemas import Opportunity


CANDIDATES_PATH = Path(__file__).with_name("candidates.json")
SourceType = Literal["official_page", "official_api", "partner_feed", "manual"]


class CandidateError(ValueError):
    """Raised when a staging record or promotion request is incomplete."""


class OpportunityCandidate(BaseModel):
    """One unverified source record waiting for human curation."""

    candidate_id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    source_url: HttpUrl
    provider: str = Field(min_length=1)
    title: str = Field(min_length=1)
    source_language: Literal["en", "ar"]
    source_type: SourceType
    fetched_at: datetime
    raw_text: str = Field(min_length=1)
    # A reviewer may stage a structured draft beside the source evidence. It is
    # still unverified and is never exposed until explicit promotion.
    draft_opportunity: Opportunity | None = None
    status: Literal["unverified"] = "unverified"
    notes: str = ""


def load_candidates(path: Path = CANDIDATES_PATH) -> list[OpportunityCandidate]:
    """Load unverified candidates from JSON; an absent file means no candidates."""
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise CandidateError("Candidate staging file must contain a JSON array.")
    return [OpportunityCandidate.model_validate(item) for item in raw]


def save_candidates(
    candidates: Iterable[OpportunityCandidate],
    path: Path = CANDIDATES_PATH,
) -> None:
    """Persist candidates as reviewable JSON. This file is never served publicly."""
    payload = [candidate.model_dump(mode="json") for candidate in candidates]
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def stage_candidate(
    *,
    candidate_id: str,
    source_url: str,
    provider: str,
    title: str,
    source_language: Literal["en", "ar"],
    source_type: SourceType,
    raw_text: str,
    fetched_at: datetime | None = None,
    draft_opportunity: Opportunity | None = None,
    notes: str = "",
) -> OpportunityCandidate:
    """Build one unverified candidate; the caller decides whether to persist it."""
    return OpportunityCandidate(
        candidate_id=candidate_id,
        source_url=source_url,
        provider=provider,
        title=title,
        source_language=source_language,
        source_type=source_type,
        fetched_at=fetched_at or datetime.now().astimezone(),
        raw_text=raw_text,
        draft_opportunity=draft_opportunity,
        notes=notes,
    )


def build_verified_seed(
    candidate: OpportunityCandidate,
    *,
    opportunity: Opportunity,
    reviewer: str,
    verified_on: date,
    source_checked_at: datetime,
    verification_notes: str,
    intake: str,
    seed_id: str | None = None,
    source_urls: Iterable[str] | None = None,
    arabic_source_urls: Iterable[str] = (),
    application_status: Literal["open", "closed", "unknown"] = "unknown",
    application_deadline: datetime | None = None,
    deadline_timezone: str | None = None,
    source_type: SourceType | None = None,
) -> OpportunitySeed:
    """Promote a candidate only after a human has checked its primary source.

    This function does not write to ``verified_opportunities.json`` or append to
    ``CURATED_OPPORTUNITIES``. Persist the reviewed result deliberately; runtime
    mutation would not persist.
    """
    if not reviewer.strip():
        raise CandidateError("A human reviewer is required before promotion.")
    if not verification_notes.strip():
        raise CandidateError("Verification notes are required before promotion.")
    if not opportunity.title.strip() or not opportunity.description.strip():
        raise CandidateError("Opportunity title and description are required.")
    if not intake.strip():
        raise CandidateError("A specific intake is required.")

    primary_sources = list(dict.fromkeys([
        str(candidate.source_url), *(source_urls or []),
    ]))

    return OpportunitySeed(
        id=seed_id or candidate.candidate_id,
        opportunity=opportunity,
        provider=candidate.provider,
        intake=intake,
        source_urls=primary_sources,
        arabic_source_urls=list(arabic_source_urls),
        source_type=source_type or candidate.source_type,
        source_checked_at=source_checked_at,
        verified_on=verified_on,
        verified_by=candidate.provider,
        reviewed_by=reviewer,
        application_status=application_status,
        application_deadline=application_deadline,
        deadline_timezone=deadline_timezone,
        verification_notes=verification_notes,
        verification_status="verified",
    )


def render_seed(seed: OpportunitySeed) -> str:
    """Render a pasteable Python literal for deliberate review and commit."""
    payload = pformat(seed.model_dump(mode="json"), sort_dicts=False)
    return f"OpportunitySeed.model_validate({payload})"
