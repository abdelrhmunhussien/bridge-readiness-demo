"""Public progression-coach guide from the draft market-skills map.

The advisor is deterministic and read-only. It never scores a candidate, never
changes a requirement set, and never calls an AI provider.
"""

from fastapi import APIRouter, HTTPException

from services.coach import CoachDataError, CoachPlan, build_coach_plan


router = APIRouter()

UNAVAILABLE = "The coach guide is not available right now."


@router.get("/api/coach", response_model=CoachPlan)
async def get_coach_plan() -> CoachPlan:
    try:
        return build_coach_plan()
    except CoachDataError:
        raise HTTPException(status_code=500, detail=UNAVAILABLE) from None
