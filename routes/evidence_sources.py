"""Evidence sources endpoints (PROJECT_BRIEF.md "Evidence sources contract (proposed by sources agent)").

POST /api/evidence/github and POST /api/evidence/missing-from-cv. Code only, no AI.
Errors are fixed strings; the username and evidence text are never echoed or logged.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

from models.evidence_sources import (
    GithubEvidenceRequest, GithubEvidenceResponse, MissingFromCvRequest, MissingFromCvResponse,
)
from services import github_evidence
from services.evidence_signing import SignatureError, SigningKeyError, ensure_signing_key, verify_evidence
from services.missing_from_cv import missing_from_cv


router = APIRouter()

UNVERIFIED_EVIDENCE = "Evidence could not be verified. Re-add the source and try again."
_GITHUB_ERRORS = {
    "invalid_username": (422, "Enter a valid GitHub username."),
    "not_found": (404, "No public GitHub account with that username was found."),
    "rate_limited": (503, "GitHub is limiting requests right now. Please try again later."),
    "timeout": (504, "GitHub did not respond in time. Please try again."),
    "unusable": (502, "GitHub returned an unusable response. Please try again."),
    "unavailable": (503, "GitHub evidence is temporarily unavailable."),
}


def _require_signing_key(what: str) -> None:
    try:
        ensure_signing_key()
    except SigningKeyError:
        raise HTTPException(503, f"{what} is temporarily unavailable.") from None


@router.post("/api/evidence/github", response_model=GithubEvidenceResponse)
async def evidence_github(request: GithubEvidenceRequest) -> GithubEvidenceResponse:
    # Format check first: a bad username never reaches GitHub, whatever else is wrong.
    if github_evidence.valid_username(request.username) is None:
        raise HTTPException(*_GITHUB_ERRORS["invalid_username"])
    _require_signing_key("GitHub evidence")
    today = datetime.now(timezone.utc).date()
    try:
        login, items = await github_evidence.fetch_github_evidence(request.username, today)
    except github_evidence.GithubError as error:
        status, message = _GITHUB_ERRORS.get(error.code, _GITHUB_ERRORS["unusable"])
        headers = {"Retry-After": str(error.retry_after)} if error.retry_after else None
        raise HTTPException(status, message, headers=headers) from None
    except Exception:
        raise HTTPException(500, "GitHub evidence could not be completed.") from None
    return GithubEvidenceResponse(login=login, evidence=items, fetchedAt=today.isoformat())


@router.post("/api/evidence/missing-from-cv", response_model=MissingFromCvResponse)
async def evidence_missing_from_cv(request: MissingFromCvRequest) -> MissingFromCvResponse:
    _require_signing_key("Evidence comparison")
    try:
        verify_evidence(request.evidence)
    except SignatureError:
        raise HTTPException(422, UNVERIFIED_EVIDENCE) from None
    return missing_from_cv(request.evidence)
