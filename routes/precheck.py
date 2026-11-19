"""POST /api/plan/precheck (PROJECT_BRIEF.md "Evidence sources contract").

A code-only pre-check before mentor review. Creates no evidence and changes no
trust level or score. The learner's note is accepted for the submission shape but
never read by the checks, echoed or logged.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from data.tracks import tracks_for
from models.precheck import PrecheckRequest, PrecheckResponse
from routes.evidence_sources import check_repo_input, fetch_repo_facts_or_http_error
from services.precheck import run_precheck

router = APIRouter()


@router.post("/api/plan/precheck", response_model=PrecheckResponse)
async def plan_precheck(request: PrecheckRequest) -> PrecheckResponse:
    # Every 404/422 is decided before any GitHub request.
    sub = next((s for t in tracks_for([request.skill]) for s in t.subSkills if s.id == request.subSkillId), None)
    if sub is None:
        raise HTTPException(404, "Unknown track step.")
    if sub.project.artifact != "repo":
        raise HTTPException(422, "This project does not take a repository link.")
    check_repo_input(request.repoUrl, request.username)
    facts = await fetch_repo_facts_or_http_error(request.repoUrl, request.username, "The pre-check")
    checks, ready = run_precheck(facts, sub.project.rubric, request.username is not None)
    return PrecheckResponse(
        repo=facts.full_name, skill=request.skill, subSkillId=request.subSkillId, checks=checks,
        readyForMentor=ready, checkedAt=datetime.now(timezone.utc).date().isoformat(),
    )
