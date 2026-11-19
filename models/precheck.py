"""Pydantic models for PROJECT_BRIEF.md "POST /api/plan/precheck" (rule version precheck-v1).

Other services (the mentor review queue) may store PrecheckResponse as-is, so this
shape is stable: extend it only by adding optional fields, and bump ruleVersion when
the rules change. A pre-check creates no evidence and changes no trust level or score.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

PRECHECK_VERSION = "precheck-v1"
TAG = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"

CheckStatus = Literal["pass", "fail", "needs_human"]
CheckKind = Literal["repo", "rubric"]


class PrecheckRequest(BaseModel):
    skill: Annotated[str, Field(pattern=TAG, max_length=100)]
    subSkillId: Annotated[str, Field(pattern=TAG, max_length=100)]
    # Loose bounds; the strict link and username rules are checked in code so errors are fixed.
    repoUrl: Annotated[str, Field(max_length=300)]
    # Required; a missing one is rejected in code with a fixed message before any request.
    username: Annotated[str, Field(max_length=100)] | None = None
    # For the mentor; the checks never read it and the response never echoes it.
    note: Annotated[str, Field(max_length=1000)] | None = None


class PrecheckCheck(BaseModel):
    id: str
    kind: CheckKind
    label: str
    status: CheckStatus
    reason: str


class PrecheckResponse(BaseModel):
    repo: str
    skill: str
    subSkillId: str
    checks: list[PrecheckCheck]
    readyForMentor: bool
    checkedAt: str
    ruleVersion: Literal["precheck-v1"] = PRECHECK_VERSION
