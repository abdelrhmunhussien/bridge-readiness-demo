"""Pydantic models for PROJECT_BRIEF.md "Evidence sources contract (proposed by sources agent)".

POST /api/evidence/github, POST /api/evidence/github-repo and POST /api/evidence/missing-from-cv.
JSON is camelCase.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from models.evidence import EvidenceCategory, EvidenceItem, SourceType, TrustLevel


MISSING_FROM_CV_VERSION = "missing-from-cv-v1"
ADD_TO_CV = "Add this to your CV."
SOURCES_DISAGREE = "Sources disagree, please check."


class GithubEvidenceRequest(BaseModel):
    # Loose bound here; the strict GitHub format is checked in code so the error is fixed.
    username: Annotated[str, Field(max_length=100)]


class GithubEvidenceResponse(BaseModel):
    login: str
    evidence: list[EvidenceItem]
    fetchedAt: str


class GithubRepoEvidenceRequest(BaseModel):
    # Loose bounds here; the strict link and username rules are checked in code so errors are fixed.
    # username is required, but a missing one is rejected in code with a fixed message.
    repoUrl: Annotated[str, Field(max_length=300)]
    username: Annotated[str, Field(max_length=100)] | None = None


RepoNoteCode = Literal["fork", "no_commits_by_account", "empty_repository"]


class RepoNote(BaseModel):
    code: RepoNoteCode
    message: str


class GithubRepoEvidenceResponse(BaseModel):
    repo: str
    account: str
    evidence: list[EvidenceItem]
    notes: list[RepoNote]
    fetchedAt: str


class MissingFromCvRequest(BaseModel):
    evidence: Annotated[list[EvidenceItem], Field(max_length=200)]


class Backing(BaseModel):
    evidenceId: str
    sourceType: SourceType
    trustLevel: TrustLevel
    matchedBy: Literal["signed_match", "skill_tag", "text"]


class ClaimBacking(BaseModel):
    evidenceId: str
    claim: str
    ownTrustLevel: TrustLevel
    effectiveTrustLevel: TrustLevel
    backedBy: list[Backing]


class Suggestion(BaseModel):
    evidenceId: str
    claim: str
    category: EvidenceCategory
    sourceType: SourceType
    trustLevel: TrustLevel
    message: Literal["Add this to your CV."] = ADD_TO_CV


class Disagreement(BaseModel):
    cvEvidenceId: str
    otherEvidenceId: str
    message: Literal["Sources disagree, please check."] = SOURCES_DISAGREE


class MissingFromCvResponse(BaseModel):
    claims: list[ClaimBacking]
    suggestions: list[Suggestion]
    disagreements: list[Disagreement]
    ruleVersion: Literal["missing-from-cv-v1"] = MISSING_FROM_CV_VERSION
