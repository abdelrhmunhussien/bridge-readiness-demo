"""Public, verified-only opportunity listing."""

from fastapi import APIRouter

from data.opportunities import get_verified_opportunities
from models.schemas import OpportunitiesResponse


router = APIRouter()


@router.get("/api/opportunities", response_model=OpportunitiesResponse)
def list_opportunities() -> OpportunitiesResponse:
    """Return only seeds a human has explicitly verified.

    Unverified candidates live in ``data/candidates.json`` and are never read by
    this endpoint.
    """
    return OpportunitiesResponse(opportunities=get_verified_opportunities())
