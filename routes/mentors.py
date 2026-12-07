"""GET /api/mentors and POST /api/mentors/match (PROJECT_BRIEF.md "Mentor list and matching").

Both are code only and need no sign-in. Cards show only public fields plus ``featured`` and
``canReceiveShares``. ``account_id`` and location are never returned; a photo is only a same-origin path
(PROJECT_BRIEF.md "Storage and sharing contract", AGENTS.md sections 7 to 9). Also holds
the slug -> account lookup used by POST /api/shares and POST /api/review-requests.
"""

from fastapi import APIRouter, HTTPException

from data import mentors as mentor_data
from data.opportunities import load_role_catalogue
from models.mentors import (
    MentorCard, MentorExpertiseCard, MentorMatch, MentorMatchRequest, MentorMatchResponse, MentorsResponse,
    MentorTopicCard,
)
from services.mentor_matching import match_mentors


router = APIRouter()

UNKNOWN_ROLE = "Unknown role. Choose a role from the role list."
NEED_REQUIRED = "Provide at least one skill or criterion."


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
        experience=list(mentor.experience),
        topics=[MentorTopicCard(id=t.id, label=t.label, labelAr=t.label_ar) for t in mentor.topics],
        languages=list(mentor.languages), styles=list(mentor.styles),
        bookingUrl=str(mentor.booking_url) if mentor.booking_url else None,
        linkedinUrl=str(mentor.linkedin_url) if mentor.linkedin_url else None,
        photoPath=mentor.photo_path,
        companyDisclosure=mentor.company_disclosure,
        expertise=[MentorExpertiseCard(skill=e.skill, evidenceSummary=e.evidence_summary, trustLevel=e.trust_level)
                   for e in mentor.expertise],
        acceptingRequests=mentor.accepting_requests, verificationStatus=mentor.verification_status,
        verificationNote=mentor.verification_note, profileSource=mentor.profile_source,
        featured=mentor.id in mentor_data.FEATURED_MENTOR_IDS,
        canReceiveShares=mentor.account_id is not None,
    )


@router.get("/api/mentors", response_model=MentorsResponse)
async def list_mentors() -> MentorsResponse:
    return MentorsResponse(mentors=[_card(m) for m in _listed()])


@router.post("/api/mentors/match", response_model=MentorMatchResponse)
async def match(request: MentorMatchRequest) -> MentorMatchResponse:
    """Top three mentors for the candidate's gaps and skills, with reasons. No AI, no free text."""
    if not (request.skills or request.criterionIds):
        raise HTTPException(422, NEED_REQUIRED)
    labels: dict[str, str] = {}
    if request.roleId is not None:
        catalogue = load_role_catalogue()
        requirement_set = catalogue.latest_requirement_set(request.roleId) if catalogue.role(request.roleId) else None
        if requirement_set is None:
            raise HTTPException(422, UNKNOWN_ROLE)
        labels = {c.id: c.label for c in requirement_set.criteria}
    try:
        results = match_mentors(
            _listed(), skills=request.skills, criterion_ids=request.criterionIds, role_id=request.roleId,
            criterion_labels=labels, language=request.language, style=request.style, limit=request.limit,
        )
    except ValueError:
        raise HTTPException(422, NEED_REQUIRED) from None
    return MentorMatchResponse(matches=[
        MentorMatch(mentor=_card(r.mentor), reasons=r.reasons, matchedKeywords=r.matched_keywords,
                    matchedCriterionIds=r.matched_criterion_ids)
        for r in results
    ])
