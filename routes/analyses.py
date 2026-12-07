"""Saved analyses (PROJECT_BRIEF.md "Storage and sharing contract").

POST/GET /api/analyses, GET/DELETE /api/analyses/{analysisId}. Learners only.
Mounted in routes/analyze_readiness.py. The anonymous Day 1 flow never touches this.

The server never accepts views from the client: it verifies every signature and
recomputes the views with the same code as /api/score (no AI call), then stores only
the packet the views use. Nothing here logs user content.
"""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response

from data.opportunities import load_role_catalogue
from models.evidence import CriterionLink, EvidenceItem, RoleSummary, RuleVersions, Views
from models.store import AnalysesResponse, AnalysisSummary, SaveAnalysisRequest, SavedAnalysis
from routes import day1
from services.evidence_signing import SignatureError, sign_evidence, verify_evidence, verify_links
from services.missing_from_cv import CV_SOURCES, backs
from services.readiness_v1 import compute_views
from services.roles import compute_confidence, role_summary
from services.store import AnalysisRecord, Caller, NewAnalysis, Store, require_caller, require_store, run


router = APIRouter()

NOT_FOUND = "Analysis not found."
_learner = require_caller("learner")


def _packet_item(item: EvidenceItem) -> EvidenceItem:
    # File names are not stored (they can carry a person's name). Track references are
    # kept because they link a reviewed project to its criteria. Re-signed by the server.
    ref = item.sourceRef if item.sourceRef.startswith("track:") else ""
    return sign_evidence(item.model_copy(update={"sourceRef": ref})).model_copy(update={"userApproved": True})


def _packet(request: SaveAnalysisRequest, views: Views) -> tuple[list[EvidenceItem], list[CriterionLink]]:
    """The approved evidence the views use, plus the CV/manual items that make a used LinkedIn
    or GitHub item countable (readiness-v2), and their links. Without those CV items the
    saved packet, scored again, would drop the LinkedIn or GitHub credit."""
    approved = {item.id: item for item in request.evidence if item.userApproved}
    used = {eid for c in views.criteria for eid in c.evidenceIds}
    used |= {eid for row in views.eligibility for eid in row.evidenceIds}
    keep = used & approved.keys()
    primary = [item for item in approved.values() if item.sourceType in CV_SOURCES]
    for eid in list(keep):
        keep |= set(approved[eid].matchesEvidenceIds) & approved.keys()
        if approved[eid].sourceType == "github":
            keep |= {p.id for p in primary if backs(p, approved[eid]) is not None}
    items, seen = [], set()
    for item in request.evidence:
        if item.id in keep and item.id not in seen and item.userApproved:
            seen.add(item.id)
            items.append(_packet_item(item))
    links = [link for link in request.links if link.evidenceId in keep]
    return items, links


def _saved(record: AnalysisRecord) -> SavedAnalysis:
    return SavedAnalysis(
        id=record.id, createdAt=record.created_at, role=RoleSummary.model_validate(record.role),
        views=Views.model_validate(record.views), ruleVersions=RuleVersions.model_validate(record.rule_versions),
        evidence=[EvidenceItem.model_validate(item) for item in record.evidence],
        links=[CriterionLink.model_validate(link) for link in record.links],
    )


@router.post("/api/analyses", response_model=SavedAnalysis, status_code=201)
async def save_analysis(
    request: SaveAnalysisRequest,
    store: Store = Depends(require_store),
    caller: Caller = Depends(_learner),
) -> SavedAnalysis:
    day1._require_signing_key("Saving")
    role, requirement_set = day1._resolve_role(load_role_catalogue(), request.roleId)
    try:
        verify_evidence(request.evidence)
        verify_links(request.links, request.roleId, requirement_set.version)
    except SignatureError:
        raise HTTPException(422, day1.UNVERIFIED_EVIDENCE) from None
    today = day1.current_date()
    # Same computation as /api/score with an empty whatIf.
    views = compute_views(
        requirement_set=requirement_set, role_family=role.role_family, profile=request.profile,
        evidence=request.evidence, links=request.links, confidence=compute_confidence(role, today),
    )
    evidence, links = _packet(request, views)
    record = await run(store.save_analysis(caller, NewAnalysis(
        role_id=role.id, requirement_version=requirement_set.version,
        role=role_summary(role, requirement_set, today).model_dump(mode="json"),
        views=views.model_dump(mode="json"),
        rule_versions=RuleVersions(requirementSet=requirement_set.version).model_dump(mode="json"),
        evidence=[item.model_dump(mode="json") for item in evidence],
        links=[link.model_dump(mode="json") for link in links],
    )))
    return _saved(record)


@router.get("/api/analyses", response_model=AnalysesResponse)
async def list_analyses(
    store: Store = Depends(require_store), caller: Caller = Depends(_learner),
) -> AnalysesResponse:
    records = await run(store.list_analyses(caller))
    summaries = []
    for record in records:
        views = Views.model_validate(record.views)
        summaries.append(AnalysisSummary(
            id=record.id, createdAt=record.created_at, role=RoleSummary.model_validate(record.role),
            fit=views.fit, readiness=views.readiness,
        ))
    return AnalysesResponse(analyses=summaries)


@router.get("/api/analyses/{analysisId}", response_model=SavedAnalysis)
async def get_analysis(
    analysisId: UUID, store: Store = Depends(require_store), caller: Caller = Depends(_learner),
) -> SavedAnalysis:
    record = await run(store.get_analysis(caller, str(analysisId)))
    if record is None:
        raise HTTPException(404, NOT_FOUND)
    return _saved(record)


@router.delete("/api/analyses/{analysisId}", status_code=204)
async def delete_analysis(
    analysisId: UUID, store: Store = Depends(require_store), caller: Caller = Depends(_learner),
) -> Response:
    if not await run(store.delete_analysis(caller, str(analysisId))):
        raise HTTPException(404, NOT_FOUND)
    return Response(status_code=204)
