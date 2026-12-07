"""Verified career progression and the two-lens role list (PROJECT_BRIEF.md "Progression contract").

Pure and deterministic: no AI, network, clock or hidden state (``today`` is passed in).

Carryover rule ``progression-v1``:
- Only roles whose Opportunity Confidence is ``primary_source_checked`` are listed.
- A source criterion is any criterion of the current role with a link to countable
  evidence (the readiness-v2 rule: approved; LinkedIn and GitHub only when they back a CV claim).
- A non-mandatory, applicable criterion of another role receives the items linked to
  every source criterion that shares at least one skill tag with it (trimmed, case-folded).
  Mandatory criteria never receive carried items, so Eligibility is never touched.
- The role's readiness, fit and top gap come from the unchanged readiness-v2 code
  (services/readiness_v1.compute_views) applied to those carried links.
- Carried numbers are estimates (``basis: "carried"``); only the current role's
  numbers, computed from its signed links, are ``analysed``.
- ``experienced_job`` roles are never listed in the "now" lens; the goal lens and
  progression list them, labelled by ``type``.
"""

from dataclasses import dataclass
from datetime import date

from data.opportunities import RoleCatalogue, RoleSeed
from data.requirement_sets import Criterion, RequirementSet
from models.evidence import TRUST_RANK, CandidateProfile, CriterionLink, EvidenceItem, Views, trust_level_for
from models.progression import (
    AnalysedScore, CarriedCriterion, CarriedScore, CurrentRole, OpportunitiesResponse, OpportunityEntry,
    ProgressionResponse, ProgressionRole, Score,
)
from services.readiness_v1 import compute_views, countable_evidence, goal_alignment
from services.roles import compute_confidence, employer_view, primary_source_url, role_summary


LISTABLE_STATUS = "primary_source_checked"
PROGRESSION_ORDER = "readiness desc, then roleId asc"
GOAL_ORDER = "overlap desc, then goal alignment (toward_target, adjacent, off_path), then roleId asc"
NOW_ORDER = "fit desc, then readiness desc, then roleId asc"
_ALIGNMENT_RANK = {"toward_target": 0, "adjacent": 1, "off_path": 2, "no_target": 3}
# "Fits you now" is the sprint segment only: an experienced role is never presented there.
NOW_EXCLUDED_TYPES = frozenset({"experienced_job"})


@dataclass(frozen=True)
class ResolvedRole:
    role: RoleSeed
    requirement_set: RequirementSet


@dataclass(frozen=True)
class _Source:
    criterion: Criterion
    tags: frozenset[str]
    items: tuple[EvidenceItem, ...]


def _tags(criterion: Criterion) -> frozenset[str]:
    return frozenset(tag.strip().casefold() for tag in criterion.skills if tag.strip())


def _role_tags(requirement_set: RequirementSet) -> frozenset[str]:
    return frozenset().union(*(_tags(criterion) for criterion in requirement_set.criteria))


def listable_roles(catalogue: RoleCatalogue, today: date) -> list[ResolvedRole]:
    """Checked roles only, in catalogue order. Never unverified, outdated or warning roles."""
    result = []
    for role in catalogue.roles:
        requirement_set = catalogue.latest_requirement_set(role.id)
        if requirement_set is not None and compute_confidence(role, today).status == LISTABLE_STATUS:
            result.append(ResolvedRole(role, requirement_set))
    return result


def _views(resolved: ResolvedRole, evidence, links, target_family, today: date) -> Views:
    return compute_views(
        requirement_set=resolved.requirement_set, role_family=resolved.role.role_family,
        profile=CandidateProfile(targetRoleFamily=target_family), evidence=evidence, links=links,
        confidence=compute_confidence(resolved.role, today),
    )


def _sources(current: ResolvedRole, evidence: list[EvidenceItem], links: list[CriterionLink]) -> list[_Source]:
    countable = {item.id: item for item in countable_evidence(evidence)}
    sources = []
    for criterion in current.requirement_set.criteria:
        tags = _tags(criterion)
        ids = list(dict.fromkeys(
            link.evidenceId for link in links if link.criterionId == criterion.id and link.evidenceId in countable
        ))
        if tags and ids:
            sources.append(_Source(criterion, tags, tuple(countable[i] for i in ids)))
    return sources


def _best_level(items) -> str:
    return max((trust_level_for(item.sourceType) for item in items), key=TRUST_RANK.__getitem__)


def _carry(resolved: ResolvedRole, sources: list[_Source]) -> tuple[list[CriterionLink], list[CarriedCriterion]]:
    links: list[CriterionLink] = []
    carried: list[CarriedCriterion] = []
    for criterion in resolved.requirement_set.criteria:
        if criterion.mandatory or criterion.not_applicable:
            continue
        tags = _tags(criterion)
        best: tuple[_Source, str] | None = None
        evidence_ids: list[str] = []
        for source in sources:
            if not tags & source.tags:
                continue
            for item in source.items:
                links.append(CriterionLink(criterionId=criterion.id, evidenceId=item.id, quote=item.quote))
                if item.id not in evidence_ids:
                    evidence_ids.append(item.id)
            level = _best_level(source.items)
            # Strictly greater: ties keep the earlier source criterion.
            if best is None or TRUST_RANK[level] > TRUST_RANK[best[1]]:
                best = (source, level)
        if best is not None:
            source, level = best
            carried.append(CarriedCriterion(
                criterionId=criterion.id, label=criterion.label, fromCriterionId=source.criterion.id,
                # best tracks the maximum over every matching source, so this is the criterion's best level.
                sharedSkills=sorted(tags & source.tags), bestTrustLevel=level, evidenceIds=evidence_ids,
            ))
    return links, carried


@dataclass(frozen=True)
class _Estimate:
    views: Views
    carried: list[CarriedCriterion]
    basis: str


def _estimates(
    roles: list[ResolvedRole], current: ResolvedRole, evidence, links, target: ResolvedRole | None, today: date,
) -> dict[str, _Estimate]:
    target_family = target.role.role_family if target else None
    sources = _sources(current, evidence, links)
    result = {}
    for resolved in roles:
        if resolved.role.id == current.role.id:
            result[resolved.role.id] = _Estimate(_views(resolved, evidence, links, target_family, today), [], "analysed")
        else:
            carried_links, carried = _carry(resolved, sources)
            result[resolved.role.id] = _Estimate(
                _views(resolved, evidence, carried_links, target_family, today), carried, "carried",
            )
    return result


def progression(
    catalogue: RoleCatalogue, today: date, current: ResolvedRole, evidence: list[EvidenceItem],
    links: list[CriterionLink], target: ResolvedRole | None,
) -> ProgressionResponse:
    """Signatures must already be verified by the caller (links for ``current``)."""
    others = [r for r in listable_roles(catalogue, today) if r.role.id != current.role.id]
    estimates = _estimates(others + [current], current, evidence, links, target, today)
    rows = []
    for resolved in others:
        estimate = estimates[resolved.role.id]
        rows.append(ProgressionRole(
            roleId=resolved.role.id, title=resolved.role.title, company=resolved.role.company,
            type=resolved.role.type, employer=employer_view(resolved.role),
            postingId=resolved.role.posting_id, sourceUrl=primary_source_url(resolved.role),
            confidence=estimate.views.confidence, requirementVersion=resolved.requirement_set.version,
            readiness=CarriedScore(score=estimate.views.readiness.score),
            carriedCriteria=estimate.carried, topGap=estimate.views.topGap,
            goalAlignment=estimate.views.fit.goalAlignment,
        ))
    rows.sort(key=lambda row: (-row.readiness.score, row.roleId))
    current_views = estimates[current.role.id].views
    return ProgressionResponse(
        fixtures=catalogue.fixtures,
        current=CurrentRole(
            roleId=current.role.id, title=current.role.title, company=current.role.company,
            type=current.role.type, employer=employer_view(current.role),
            readiness=AnalysedScore(score=current_views.readiness.score),
        ),
        targetRoleId=target.role.id if target else None,
        roles=rows,
    )


def _entry(resolved: ResolvedRole, today: date, current_id: str | None, target: ResolvedRole | None,
           estimate: _Estimate | None) -> OpportunityEntry:
    shared = sorted(_role_tags(resolved.requirement_set) & _role_tags(target.requirement_set)) if target else []
    fit = readiness = None
    if estimate is not None:
        fit = Score(score=estimate.views.fit.score, basis=estimate.basis)
        readiness = Score(score=estimate.views.readiness.score, basis=estimate.basis)
    return OpportunityEntry(
        role=role_summary(resolved.role, resolved.requirement_set, today),
        isCurrent=resolved.role.id == current_id,
        isTarget=target is not None and resolved.role.id == target.role.id,
        goalAlignment=goal_alignment(resolved.role.role_family, target.role.role_family if target else None),
        sharedSkills=shared, overlap=len(shared), fit=fit, readiness=readiness,
    )


def _goal_sorted(entries: list[OpportunityEntry]) -> list[OpportunityEntry]:
    kept = [entry for entry in entries if entry.overlap > 0]
    return sorted(kept, key=lambda e: (-e.overlap, _ALIGNMENT_RANK[e.goalAlignment], e.role.roleId))


def goal_lens(catalogue: RoleCatalogue, today: date, target: ResolvedRole) -> OpportunitiesResponse:
    """GET lens: no evidence, so no numbers. Ordered by skill-tag overlap with the target role."""
    entries = [_entry(r, today, None, target, None) for r in listable_roles(catalogue, today)]
    return OpportunitiesResponse(
        lens="goal", sortedBy=GOAL_ORDER, fixtures=catalogue.fixtures,
        targetRoleId=target.role.id, roles=_goal_sorted(entries),
    )


def opportunities_with_evidence(
    lens: str, catalogue: RoleCatalogue, today: date, current: ResolvedRole, evidence: list[EvidenceItem],
    links: list[CriterionLink], target: ResolvedRole | None,
) -> OpportunitiesResponse:
    """POST lens. Signatures must already be verified by the caller. ``goal`` needs ``target``."""
    roles = listable_roles(catalogue, today)
    estimates = _estimates(roles, current, evidence, links, target, today)
    entries = [_entry(r, today, current.role.id, target, estimates[r.role.id]) for r in roles]
    if lens == "goal":
        ordered, order = _goal_sorted(entries), GOAL_ORDER
    else:
        kept = [e for e in entries if e.fit.score > 0 and e.role.type not in NOW_EXCLUDED_TYPES]
        ordered = sorted(kept, key=lambda e: (-e.fit.score, -e.readiness.score, e.role.roleId))
        order = NOW_ORDER
    return OpportunitiesResponse(
        lens=lens, sortedBy=order, fixtures=catalogue.fixtures,
        targetRoleId=target.role.id if target else None, roles=ordered,
    )
