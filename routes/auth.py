"""Auth endpoints (PROJECT_BRIEF.md "Auth contract"). Mounted in routes/analyze_readiness.py."""

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from services.auth import CurrentUser, current_user


router = APIRouter()


class MeResponse(BaseModel):
    userId: str
    role: Literal["learner", "mentor", "company"]


@router.get("/api/me", response_model=MeResponse)
async def me(user: CurrentUser = Depends(current_user)) -> MeResponse:
    return MeResponse(userId=user.user_id, role=user.role)
