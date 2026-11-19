"""GET /api/mentors: the consented mentor list from data/mentors.py (no sign-in, code only).

Shows only public fields plus ``canReceiveShares``. ``account_id`` is never returned
(PROJECT_BRIEF.md "Storage and sharing contract", AGENTS.md sections 7 to 9). Also holds
the slug -> account lookup used by POST /api/shares.
"""

from fastapi import APIRouter

from data import mentors as mentor_data
from models.mentors import MentorCard, MentorExpertiseCard, MentorsResponse


router = APIRouter()


def _listed() -> list[mentor_data.Mentor]:
    # Read the module attribute at call time so tests can patch MENTORS.
    return [m for m in mentor_data.MENTORS if m.consent_to_list]


def mentor_account(mentor_id: str) -> str | None:
    """The account id for a listed mentor slug, or None when unknown or not linked."""
    for mentor in _listed():
        if mentor.id == mentor_id:
            return str(mentor.account_id) if mentor.account_id else None
    return None


def mentor_slug_for_account(account_id: str) -> str | None:
    """The slug of the listed mentor linked to this account, if any."""
    for mentor in _listed():
        if mentor.account_id is not None and str(mentor.account_id) == account_id:
            return mentor.id
    return None


def _card(mentor: mentor_data.Mentor) -> MentorCard:
    return MentorCard(
        id=mentor.id, displayName=mentor.display_name, label=mentor.label, roles=list(mentor.roles),
        languages=list(mentor.languages), styles=list(mentor.styles), bookingUrl=str(mentor.booking_url),
        companyDisclosure=mentor.company_disclosure,
        expertise=[MentorExpertiseCard(skill=e.skill, evidenceSummary=e.evidence_summary, trustLevel=e.trust_level)
                   for e in mentor.expertise],
        canReceiveShares=mentor.account_id is not None,
    )


@router.get("/api/mentors", response_model=MentorsResponse)
async def list_mentors() -> MentorsResponse:
    return MentorsResponse(mentors=[_card(m) for m in _listed()])
