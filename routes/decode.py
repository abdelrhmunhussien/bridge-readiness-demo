"""POST /api/opportunities/decode (PROJECT_BRIEF.md "Decode contract").

Returns an unverified DRAFT requirement set for human review. Nothing is stored,
nothing is added to data/*, and the posting text is never logged or echoed.
Mounted in routes/analyze_readiness.py; rate limited in services/usage.py.
"""

from fastapi import APIRouter, HTTPException

from models.decode import DecodeRequest, DecodeResponse
from services.decode import decode_posting
from services.structured_ai import AIStepError

router = APIRouter()


@router.post("/api/opportunities/decode", response_model=DecodeResponse)
async def decode(request: DecodeRequest) -> DecodeResponse:
    if not request.text.strip():
        raise HTTPException(422, "Paste the job posting text.")
    try:
        return await decode_posting(request.text)
    except AIStepError as error:
        if error.code == "timeout":
            raise HTTPException(504, "Decoding timed out. Please try again.") from None
        if error.code in {"configuration_error", "provider_error"}:
            raise HTTPException(503, "Decoding is temporarily unavailable.") from None
        raise HTTPException(502, "A valid decoding could not be generated. Please try again.") from None
    except Exception:
        raise HTTPException(500, "Decoding could not be completed.") from None
