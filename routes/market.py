"""Market signals: operator ingestion, proposals and approval, plus the public version list.

PROJECT_BRIEF.md "Market signals contract". No AI call.

Operator endpoints need ``X-Bridge-Admin-Secret`` (``services/admin.py``, the same
check as badge revocation). There is no loopback exception, and none of these paths
is in the frontend proxy allowlist; the operator uses ``scripts/market_admin.py``.
``GET /api/roles/{roleId}/requirement-sets`` is public and carries no contributor,
observation, signal id or reviewer.
"""

from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request

from data.requirement_sets import MarketSignal
from models.market import (
    ApprovedRequirementSet, CriterionOut, MarketSignalIn, MarketSignalList, MarketSignalOut, ProposalApprove,
    ProposalApproved, ProposalCreate, ProposalList, RequirementProposal, RequirementSetsResponse,
)
from services import market_analysis as market
from services import store as storage
from services.admin import require_operator
from services.market_store import MarketStore, require_market_store


router = APIRouter()

ROLE_ID = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
PROPOSAL_ID = r"^proposal-[a-z0-9]+(?:-[a-z0-9]+)*$"


def require_admin(request: Request) -> None:
    require_operator(request)


def _error(error: market.MarketAnalysisError) -> HTTPException:
    return HTTPException(error.status, error.message)


async def _run(awaitable):
    try:
        return await awaitable
    except market.MarketAnalysisError as error:
        raise _error(error) from None
    except storage.StoreError:
        raise HTTPException(503, storage.UNAVAILABLE) from None


def _signal_out(signal: MarketSignal) -> MarketSignalOut:
    return MarketSignalOut(
        id=signal.id, role=signal.role, region=signal.region, observation=signal.observation,
        contributor=signal.contributor, observedOn=signal.observed_on, source=signal.source,
        skills=list(signal.skills), criterionIds=list(signal.criterion_ids),
    )


# Operator dependencies run in order: the secret is checked before the store, so an
# unauthenticated caller never learns whether storage is configured.
_ADMIN = [Depends(require_admin)]


@router.post("/api/market-signals", response_model=MarketSignalOut, dependencies=_ADMIN)
async def create_market_signal(payload: MarketSignalIn,
                               store: MarketStore = Depends(require_market_store)) -> MarketSignalOut:
    signal = MarketSignal(
        id=payload.id or f"signal-{uuid4().hex[:12]}", role=payload.role, region=payload.region,
        observation=payload.observation, contributor=payload.contributor, observed_on=payload.observedOn,
        source=payload.source, skills=list(dict.fromkeys(payload.skills)),
        criterion_ids=list(dict.fromkeys(payload.criterionIds)),
    )
    return _signal_out(await _run(market.add_signal(store, signal)))


@router.get("/api/market-signals", response_model=MarketSignalList, dependencies=_ADMIN)
async def get_market_signals(
    role_id: str | None = Query(default=None, alias="roleId", max_length=100, pattern=ROLE_ID),
    region: str | None = Query(default=None, max_length=200),
    store: MarketStore = Depends(require_market_store),
) -> MarketSignalList:
    signals = await _run(market.list_signals(store, role_id, region))
    return MarketSignalList(signals=[_signal_out(signal) for signal in signals])


@router.post("/api/requirement-proposals", response_model=RequirementProposal, dependencies=_ADMIN)
async def create_requirement_proposal(payload: ProposalCreate,
                                      store: MarketStore = Depends(require_market_store)) -> RequirementProposal:
    return await _run(market.build_proposal(store, payload.roleId, region=payload.region,
                                            min_mentions=payload.minMentions))


@router.get("/api/requirement-proposals", response_model=ProposalList, dependencies=_ADMIN)
async def get_requirement_proposals(
    role_id: str | None = Query(default=None, alias="roleId", max_length=100, pattern=ROLE_ID),
    store: MarketStore = Depends(require_market_store),
) -> ProposalList:
    return ProposalList(proposals=await _run(market.list_proposals(store, role_id)))


@router.get("/api/requirement-proposals/{proposal_id}", response_model=RequirementProposal, dependencies=_ADMIN)
async def get_requirement_proposal(
    proposal_id: str = Path(max_length=200, pattern=PROPOSAL_ID),
    store: MarketStore = Depends(require_market_store),
) -> RequirementProposal:
    proposal = await _run(market.get_proposal(store, proposal_id))
    if proposal is None:
        raise HTTPException(404, market.UNKNOWN_PROPOSAL)
    return proposal


@router.post("/api/requirement-proposals/{proposal_id}/approve", response_model=ProposalApproved,
             dependencies=_ADMIN)
async def approve_requirement_proposal(
    payload: ProposalApprove,
    proposal_id: str = Path(max_length=200, pattern=PROPOSAL_ID),
    store: MarketStore = Depends(require_market_store),
) -> ProposalApproved:
    proposal, requirement_set = await _run(
        market.approve_proposal(store, proposal_id, reviewer=payload.reviewer, note=payload.note))
    return ProposalApproved(proposal=proposal, requirementSet=ApprovedRequirementSet(
        roleId=requirement_set.role_id, version=requirement_set.version, changedOn=requirement_set.changed_on,
        changeNote=requirement_set.change_note,
        criteria=[CriterionOut.of(criterion) for criterion in requirement_set.criteria],
    ))


@router.get("/api/roles/{role_id}/requirement-sets", response_model=RequirementSetsResponse)
async def get_role_requirement_sets(
    role_id: str = Path(max_length=100, pattern=ROLE_ID),
) -> RequirementSetsResponse:
    # The overlay middleware has already refreshed approved versions for this request.
    try:
        versions = market.public_versions(role_id)
    except market.MarketAnalysisError as error:
        raise _error(error) from None
    return RequirementSetsResponse(roleId=role_id, currentVersion=versions[-1].version, versions=versions)
