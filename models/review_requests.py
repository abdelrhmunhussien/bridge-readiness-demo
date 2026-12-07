"""Pydantic models for PROJECT_BRIEF.md "Mentor review queue contract".

A request carries only the preparation packet (AGENTS.md sections 7 and 8): the gap
(skill + sub-skill), the project link, a short note and an optional automated
pre-check. The pre-check is opaque, size-capped and always labelled; it never decides
anything.
"""

import json
from typing import Annotated, Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator

from models.evidence import EvidenceItem


SLUG = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
PRECHECK_LABEL = "automated pre-check, not a review"
PRECHECK_MAX_BYTES = 16 * 1024

ReviewStatus = Literal["pending", "reviewed", "withdrawn", "declined"]


class CreateReviewRequest(BaseModel):
    mentorId: Annotated[str, Field(min_length=1, max_length=100)]
    skill: Annotated[str, Field(max_length=100, pattern=SLUG)]
    subSkillId: Annotated[str, Field(max_length=100, pattern=SLUG)]
    repoUrl: Annotated[HttpUrl, Field(max_length=500)]
    note: Annotated[str, Field(max_length=1000)] = ""
    precheck: dict | None = None

    @field_validator("precheck")
    @classmethod
    def _precheck_size(cls, value: dict | None) -> dict | None:
        if value is not None and len(json.dumps(value, ensure_ascii=False).encode("utf-8")) > PRECHECK_MAX_BYTES:
            raise ValueError("The pre-check is too large.")
        return value


class Precheck(BaseModel):
    label: Literal["automated pre-check, not a review"] = PRECHECK_LABEL
    data: dict


class ReviewRequest(BaseModel):
    id: str
    mentorId: str | None
    skill: str
    subSkillId: str
    repoUrl: str
    note: str
    precheck: Precheck | None
    status: ReviewStatus
    createdAt: str
    claimedAt: str | None
    reviewedAt: str | None
    declinedAt: str | None
    withdrawnAt: str | None
    declineReason: str | None
    passed: bool | None
    evidenceId: str | None
    item: EvidenceItem | None


class ReviewRequestsResponse(BaseModel):
    requests: list[ReviewRequest]


class QueueItem(BaseModel):
    id: str
    skill: str
    subSkillId: str
    stepTitleEn: str | None
    rubric: list[str]
    repoUrl: str
    note: str
    precheck: Precheck | None
    createdAt: str
    claimedAt: str | None


class QueueResponse(BaseModel):
    requests: list[QueueItem]


class DeclineRequest(BaseModel):
    reason: Annotated[str, Field(min_length=1, max_length=300, pattern=r"\S")]
