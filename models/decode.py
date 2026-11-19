"""Models for POST /api/opportunities/decode (PROJECT_BRIEF.md "Decode contract").

A decoded posting is a DRAFT for human review: always ``unverified`` with no
check date. Weights come from code (``decode-weights-v1``), never from the AI.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field


MAX_POSTING_CHARS = 20_000


class DecodeRequest(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=MAX_POSTING_CHARS)]


class DecodedCriterion(BaseModel):
    id: str
    label: str
    mandatory: bool
    skills: list[str]
    quote: str
    weight: float


class DecodedDraft(BaseModel):
    status: Literal["unverified"] = "unverified"
    checkedOn: None = None
    language: Literal["en", "ar"]
    title: str | None
    company: str | None
    weightRule: Literal["decode-weights-v1"] = "decode-weights-v1"
    criteria: list[DecodedCriterion]


class DecodeResponse(BaseModel):
    draft: DecodedDraft
    droppedCriteria: int
