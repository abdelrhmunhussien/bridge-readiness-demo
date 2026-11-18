"""GET /api/tracks (PROJECT_BRIEF.md "Learning tracks"). Mounted in routes/analyze_readiness.py."""

import re

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from data.tracks import TAG, Track, tracks_for

router = APIRouter()
_TAG = re.compile(TAG)
_MAX_SKILLS = 20


class TracksResponse(BaseModel):
    tracks: list[Track]


@router.get("/api/tracks", response_model=TracksResponse)
async def get_tracks(skills: str = Query(default="", max_length=600)) -> TracksResponse:
    tags = [tag.strip() for tag in skills.split(",") if tag.strip()]
    if len(tags) > _MAX_SKILLS or not all(_TAG.fullmatch(tag) for tag in tags):
        raise HTTPException(status_code=422, detail="Invalid skills.")
    return TracksResponse(tracks=tracks_for(tags))
