"""Market signals contract (PROJECT_BRIEF.md "Market signals contract").

camelCase JSON like the rest of the API. Operator models carry contributor and
observation; the public ``RequirementSetsResponse`` never does.
"""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from data.requirement_sets import Criterion


Slug = Annotated[str, StringConstraints(min_length=1, max_length=100, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")]
Tag = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]

CHANGE_NOTE_MIN = 10
CHANGE_NOTE_MAX = 500


# --------------------------------------------------------------------------- criteria

class CriterionOut(BaseModel):
    """A full criterion, as the operator sees it in a proposal or approved version."""

    id: str
    label: str
    labelAr: str | None = None
    weight: float
    mandatory: bool = False
    rule: str | None = None
    notApplicable: bool = False
    skills: list[str] = Field(default_factory=list)

    @classmethod
    def of(cls, criterion: Criterion) -> "CriterionOut":
        return cls(id=criterion.id, label=criterion.label, labelAr=criterion.label_ar, weight=criterion.weight,
                   mandatory=criterion.mandatory, rule=criterion.rule, notApplicable=criterion.not_applicable,
                   skills=list(criterion.skills))

    def to_criterion(self) -> Criterion:
        return Criterion(id=self.id, label=self.label, label_ar=self.labelAr, weight=self.weight,
                         mandatory=self.mandatory, rule=self.rule, not_applicable=self.notApplicable,
                         skills=list(self.skills))


class PublicCriterion(BaseModel):
    id: str
    label: str
    labelAr: str | None
    weight: float
    mandatory: bool


# --------------------------------------------------------------------------- operator

class MarketSignalIn(BaseModel):
    id: Slug | None = None
    role: Slug
    region: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    observation: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    contributor: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    observedOn: date
    source: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    skills: list[Tag] = Field(default_factory=list, max_length=20)
    criterionIds: list[Slug] = Field(default_factory=list, max_length=20)


class MarketSignalOut(BaseModel):
    id: str
    role: str
    region: str
    observation: str
    contributor: str
    observedOn: date
    source: str
    skills: list[str]
    criterionIds: list[str]


class MarketSignalList(BaseModel):
    signals: list[MarketSignalOut]


class CriterionChange(BaseModel):
    kind: Literal["reweight", "add"]
    criterionId: str
    label: str
    oldWeight: float | None
    newWeight: float
    signalIds: list[str]
    reason: str


ProposalStatus = Literal["proposed", "approved", "stale"]


class RequirementProposal(BaseModel):
    id: str
    roleId: str
    region: str | None
    baseVersion: int
    createdOn: date
    signalIds: list[str]
    changes: list[CriterionChange]
    proposedCriteria: list[CriterionOut]
    rationale: str
    status: ProposalStatus = "proposed"
    approvedVersion: int | None = None
    approvedBy: str | None = None
    approvedOn: date | None = None


class ProposalCreate(BaseModel):
    roleId: Slug
    region: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)] | None = None
    minMentions: int = Field(default=2, ge=1, le=10)


class ProposalApprove(BaseModel):
    reviewer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    # Becomes the public changeNote: students read it. No private names (contract).
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=CHANGE_NOTE_MIN, max_length=CHANGE_NOTE_MAX)]


class ProposalList(BaseModel):
    proposals: list[RequirementProposal]


class ApprovedRequirementSet(BaseModel):
    roleId: str
    version: int
    changedOn: date
    changeNote: str
    criteria: list[CriterionOut]


class ProposalApproved(BaseModel):
    proposal: RequirementProposal
    requirementSet: ApprovedRequirementSet


# --------------------------------------------------------------------------- public

class VersionChange(BaseModel):
    kind: Literal["added", "reweighted", "removed"]
    criterionId: str
    label: str
    labelAr: str | None
    oldWeight: float | None
    newWeight: float | None


class RequirementVersionView(BaseModel):
    """One version as students see it. No contributor, observation, signal id or reviewer."""

    version: int
    changedOn: date
    changeNote: str
    origin: Literal["posting", "market_signals"]
    supportingSignals: int
    criteria: list[PublicCriterion]
    changes: list[VersionChange]


class RequirementSetsResponse(BaseModel):
    roleId: str
    appliesTo: Literal["role"] = "role"
    currentVersion: int
    versions: list[RequirementVersionView]
