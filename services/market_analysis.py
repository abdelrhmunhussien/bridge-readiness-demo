"""Deterministic market-signal analysis and human-approved requirement versions (``market-signals-v1``).

PROJECT_BRIEF.md "Market signals contract". No AI call.

Signals are dated observations, not instructions. Only their structured tags
(``skills`` and ``criterion_ids``) can change a requirement set; the free-text
``observation`` is context for the operator and is never parsed. When
``criterion_ids`` is present it is authoritative for existing criteria, so a
skill tag cannot also reweight a duplicated or overlapping criterion; ``skills``
then only supply candidates for new criteria.

A proposal is inert. It records the exact criteria that would change, the signals
that support each change, and a rationale. Approval checks that the proposal still
targets the role's current version, appends a new version to the store and leaves
every past version intact. New criteria are non-mandatory; mandatory criteria,
rules and eligibility are never changed by a market signal.
"""

from __future__ import annotations

import hashlib
import re
from uuid import uuid4

from data.opportunities import load_role_catalogue
from data.requirement_sets import MARKET_SIGNALS, Criterion, MarketSignal, RequirementSet
from models.market import (
    CriterionChange, CriterionOut, PublicCriterion, RequirementProposal, RequirementVersionView, VersionChange,
)
from services.market_store import DuplicateSignal, MarketStore, StoredVersion, VersionConflict, refresh_overlay
from services.roles import today_in_cairo
from services.scoring import _normalize


RULE_VERSION = "market-signals-v1"
MAX_WEIGHT = 5.0

UNKNOWN_ROLE = "Unknown role. Choose a role from the role list."
UNKNOWN_CRITERION = "One or more criterion ids are not in the role's current requirement set."
DUPLICATE_SIGNAL = "A market signal with this id already exists."
NO_SIGNALS = "No market signals match this role and region."
NO_CHANGES = "No supported change yet. Add corroborating signals or skill tags."
UNKNOWN_PROPOSAL = "Unknown proposal."
ALREADY_DECIDED = "This proposal is already approved or stale."
STALE_PROPOSAL = "The requirement set changed. Build a new proposal."
INVALID_TAGS = "Add at least one skill or criterion id so the signal can support a change."
FUTURE_SIGNAL = "An observation cannot be dated in the future."

STATUS = {
    "unknown_role": 422, "unknown_criterion": 422, "duplicate_signal": 409, "no_signals": 422,
    "no_changes": 422, "unknown_proposal": 404, "already_decided": 409, "stale": 409,
    "invalid_tags": 422, "future_signal": 422,
}


class MarketAnalysisError(ValueError):
    """A fixed, public-safe error code and message."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message

    @property
    def status(self) -> int:
        return STATUS.get(self.code, 500)


# --------------------------------------------------------------------------- signals

def _same_region(left: str, right: str) -> bool:
    return _normalize(left).strip() == _normalize(right).strip()


async def _all_signals(store: MarketStore, role_id: str | None = None) -> list[MarketSignal]:
    curated = [s.model_copy(deep=True) for s in MARKET_SIGNALS if role_id is None or s.role == role_id]
    return curated + await store.signals(role_id)


async def list_signals(store: MarketStore, role_id: str | None = None,
                       region: str | None = None) -> list[MarketSignal]:
    """Curated and stored signals, newest first."""
    signals = [s for s in await _all_signals(store, role_id) if region is None or _same_region(s.region, region)]
    return list(reversed(signals))


async def add_signal(store: MarketStore, signal: MarketSignal) -> MarketSignal:
    """Validate and record one signal. Never changes a requirement set."""
    if signal.observed_on > today_in_cairo():
        raise MarketAnalysisError("future_signal", FUTURE_SIGNAL)
    if not (signal.skills or signal.criterion_ids):
        raise MarketAnalysisError("invalid_tags", INVALID_TAGS)
    await refresh_overlay(force=True, store=store)
    catalogue = load_role_catalogue()
    latest = catalogue.latest_requirement_set(signal.role)
    if catalogue.role(signal.role) is None or latest is None:
        raise MarketAnalysisError("unknown_role", UNKNOWN_ROLE)
    if set(signal.criterion_ids) - {criterion.id for criterion in latest.criteria}:
        raise MarketAnalysisError("unknown_criterion", UNKNOWN_CRITERION)
    if any(existing.id == signal.id for existing in MARKET_SIGNALS):
        raise MarketAnalysisError("duplicate_signal", DUPLICATE_SIGNAL)
    try:
        await store.add_signal(signal)
    except DuplicateSignal:
        raise MarketAnalysisError("duplicate_signal", DUPLICATE_SIGNAL) from None
    return signal.model_copy(deep=True)


# --------------------------------------------------------------------------- tags

def _tag(value: str) -> str:
    """Normalise a tag to a comparable phrase (hyphens/underscores become spaces)."""
    return re.sub(r"[\s_-]+", " ", _normalize(value)).strip()


def _tag_set(values: list[str]) -> set[str]:
    return {tag for value in values if (tag := _tag(value))}


def _criterion_tags(criterion: Criterion) -> set[str]:
    # The id is a stable slug; skills are the curated tags. Human labels are prose
    # and are not used for matching, to avoid stop-word or generic matches.
    return _tag_set([criterion.id.replace("-", " "), *criterion.skills])


def _signal_tags(signal: MarketSignal) -> set[str]:
    return _tag_set([*signal.skills, *signal.criterion_ids])


def _tags_match(left: str, right: str) -> bool:
    if not left or not right:
        return False
    if left == right:
        return True
    if len(left) >= 3 and f" {left} " in f" {right} ":
        return True
    if len(right) >= 3 and f" {right} " in f" {left} ":
        return True
    return False


def _slug(value: str) -> str:
    normalized = _tag(value)
    ascii_slug = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")[:60].strip("-")
    if ascii_slug:
        return ascii_slug
    # Arabic (or other non-Latin) tags need a stable ASCII id; the label keeps the source language.
    return f"market-{hashlib.sha256(normalized.encode('utf-8')).hexdigest()[:10]}"


def _has_arabic(text: str) -> bool:
    return any("؀" <= char <= "ۿ" for char in text)


def _rationale(role_id: str, changes: list[CriterionChange], signals: list[MarketSignal], min_mentions: int) -> str:
    reweighted = [change.label for change in changes if change.kind == "reweight"]
    added = [change.label for change in changes if change.kind == "add"]
    parts = [
        f"{len(signals)} market signal(s) for {role_id} were considered; "
        f"at least {min_mentions} must mention a criterion before it changes."
    ]
    if reweighted:
        parts.append("Weight increased for: " + ", ".join(reweighted) + ".")
    if added:
        parts.append("New non-mandatory criteria proposed for: " + ", ".join(added) + ".")
    parts.append(
        "Signals without a skill or criterion id are context only. No criterion is removed "
        "or down-weighted, and eligibility rules are unchanged. A reviewer must approve this "
        "proposal before it becomes a requirement-set version."
    )
    return " ".join(parts)


# --------------------------------------------------------------------------- proposals

async def build_proposal(store: MarketStore, role_id: str, *, region: str | None = None,
                         min_mentions: int = 2) -> RequirementProposal:
    """Store and return an inert, deterministic proposal against the role's current version."""
    await refresh_overlay(force=True, store=store)
    catalogue = load_role_catalogue()
    base = catalogue.latest_requirement_set(role_id)
    if catalogue.role(role_id) is None or base is None:
        raise MarketAnalysisError("unknown_role", UNKNOWN_ROLE)
    if min_mentions < 1:
        raise MarketAnalysisError("no_changes", NO_CHANGES)

    signals = [s for s in await _all_signals(store, role_id) if region is None or _same_region(s.region, region)]
    if not signals:
        raise MarketAnalysisError("no_signals", NO_SIGNALS)

    criteria = [criterion.model_copy(deep=True) for criterion in base.criteria]
    by_id = {criterion.id: criterion for criterion in criteria}
    criterion_tags = {criterion.id: _criterion_tags(criterion) for criterion in criteria}
    matches: dict[str, set[str]] = {criterion.id: set() for criterion in criteria}
    new_tags: dict[str, tuple[str, set[str]]] = {}

    def known(tag: str) -> bool:
        return any(_tags_match(tag, other) for tags in criterion_tags.values() for other in tags)

    for signal in signals:
        tags = _signal_tags(signal)
        explicit = set(signal.criterion_ids)
        if explicit:
            # Explicit ids are authoritative: never spread one signal across overlapping criteria.
            for criterion_id in explicit:
                if criterion_id in matches:
                    matches[criterion_id].add(signal.id)
        elif tags:
            for criterion in criteria:
                if any(_tags_match(tag, other) for tag in tags for other in criterion_tags[criterion.id]):
                    matches[criterion.id].add(signal.id)
        for tag in tags:
            if known(tag):
                continue
            slug = _slug(tag)
            if len(slug) < 2 or slug in by_id:
                continue
            original = next((s.strip() for s in signal.skills if _tag(s) == tag), tag)
            if slug in new_tags:
                new_tags[slug][1].add(signal.id)
            else:
                new_tags[slug] = (original, {signal.id})

    changes: list[CriterionChange] = []
    reweighted: dict[str, Criterion] = {}
    for criterion in criteria:
        # Mandatory and not-applicable criteria carry no scoring weight; signals never touch eligibility.
        if criterion.mandatory or criterion.not_applicable:
            continue
        signal_ids = matches[criterion.id]
        if len(signal_ids) < min_mentions:
            continue
        new_weight = min(MAX_WEIGHT, round(criterion.weight + 1.0, 2))
        if new_weight <= criterion.weight:
            continue
        reweighted[criterion.id] = criterion.model_copy(update={"weight": new_weight})
        changes.append(CriterionChange(
            kind="reweight", criterionId=criterion.id, label=criterion.label, oldWeight=criterion.weight,
            newWeight=new_weight, signalIds=sorted(signal_ids),
            reason=f"Mentioned by {len(signal_ids)} market signals.",
        ))

    added: list[Criterion] = []
    for slug, (label, signal_ids) in sorted(new_tags.items()):
        if len(signal_ids) < min_mentions or slug in by_id:
            continue
        label = label.strip()[:200]
        criterion = Criterion(id=slug, label=label, label_ar=label if _has_arabic(label) else None,
                              weight=1.0, mandatory=False, skills=[label])
        added.append(criterion)
        changes.append(CriterionChange(
            kind="add", criterionId=slug, label=criterion.label, oldWeight=None, newWeight=1.0,
            signalIds=sorted(signal_ids), reason=f"Mentioned by {len(signal_ids)} market signals.",
        ))

    if not changes:
        raise MarketAnalysisError("no_changes", NO_CHANGES)
    proposed = [reweighted.get(criterion.id, criterion) for criterion in criteria] + added

    used = sorted({signal_id for change in changes for signal_id in change.signalIds})
    proposal = RequirementProposal(
        id=f"proposal-{role_id}-v{base.version}-{uuid4().hex[:8]}",
        roleId=role_id, region=region, baseVersion=base.version, createdOn=today_in_cairo(),
        signalIds=used, changes=changes, proposedCriteria=[CriterionOut.of(c) for c in proposed],
        rationale=_rationale(role_id, changes, signals, min_mentions),
    )
    await store.save_proposal(proposal)
    return proposal


async def list_proposals(store: MarketStore, role_id: str | None = None) -> list[RequirementProposal]:
    return list(reversed(await store.proposals(role_id)))


async def get_proposal(store: MarketStore, proposal_id: str) -> RequirementProposal | None:
    return await store.get_proposal(proposal_id)


async def _mark_stale(store: MarketStore, proposal: RequirementProposal) -> None:
    await store.save_proposal(proposal.model_copy(update={"status": "stale"}))
    raise MarketAnalysisError("stale", STALE_PROPOSAL)


async def approve_proposal(store: MarketStore, proposal_id: str, *, reviewer: str,
                           note: str) -> tuple[RequirementProposal, RequirementSet]:
    """Approve a proposal and append its new requirement-set version to the store."""
    proposal = await store.get_proposal(proposal_id)
    if proposal is None:
        raise MarketAnalysisError("unknown_proposal", UNKNOWN_PROPOSAL)
    if proposal.status != "proposed":
        raise MarketAnalysisError("already_decided", ALREADY_DECIDED)

    await refresh_overlay(force=True, store=store)
    catalogue = load_role_catalogue()
    latest = catalogue.latest_requirement_set(proposal.roleId)
    if catalogue.role(proposal.roleId) is None or latest is None:
        raise MarketAnalysisError("unknown_role", UNKNOWN_ROLE)
    if latest.version != proposal.baseVersion:
        await _mark_stale(store, proposal)

    today = today_in_cairo()
    requirement_set = RequirementSet(
        role_id=proposal.roleId, version=latest.version + 1, changed_on=today, change_note=note.strip(),
        source_urls=list(latest.source_urls),
        # Only the signals behind this change; earlier versions keep their own.
        market_signal_ids=sorted(set(proposal.signalIds)),
        criteria=[criterion.to_criterion() for criterion in proposal.proposedCriteria],
    )
    try:
        await store.add_version(StoredVersion(requirement_set=requirement_set, proposal_id=proposal.id,
                                              approved_by=reviewer.strip()))
    except VersionConflict:
        await _mark_stale(store, proposal)
    approved = proposal.model_copy(update={
        "status": "approved", "approvedVersion": requirement_set.version, "approvedBy": reviewer.strip(),
        "approvedOn": today,
    })
    await store.save_proposal(approved)
    await refresh_overlay(force=True, store=store)
    return approved, requirement_set


# --------------------------------------------------------------------------- public view

def requirement_versions(role_id: str) -> list[RequirementSet]:
    """All current versions of a known role (data file plus approved overlay), oldest first."""
    catalogue = load_role_catalogue()
    if catalogue.role(role_id) is None:
        raise MarketAnalysisError("unknown_role", UNKNOWN_ROLE)
    versions = [rs for rs in catalogue.requirement_sets if rs.role_id == role_id]
    if not versions:
        raise MarketAnalysisError("unknown_role", UNKNOWN_ROLE)
    return sorted(versions, key=lambda item: item.version)


def version_changes(previous: RequirementSet | None, current: RequirementSet) -> list[VersionChange]:
    """Deterministic added / reweighted / removed diff between two versions, in criterion order."""
    if previous is None:
        return []
    old = {criterion.id: criterion for criterion in previous.criteria}
    new = {criterion.id: criterion for criterion in current.criteria}
    changes: list[VersionChange] = []
    for criterion_id, criterion in new.items():
        if criterion_id not in old:
            changes.append(VersionChange(kind="added", criterionId=criterion_id, label=criterion.label,
                                         labelAr=criterion.label_ar, oldWeight=None, newWeight=criterion.weight))
        elif criterion.weight != old[criterion_id].weight:
            changes.append(VersionChange(kind="reweighted", criterionId=criterion_id, label=criterion.label,
                                         labelAr=criterion.label_ar, oldWeight=old[criterion_id].weight,
                                         newWeight=criterion.weight))
    for criterion_id, criterion in old.items():
        if criterion_id not in new:
            changes.append(VersionChange(kind="removed", criterionId=criterion_id, label=criterion.label,
                                         labelAr=criterion.label_ar, oldWeight=criterion.weight, newWeight=None))
    return changes


def public_versions(role_id: str) -> list[RequirementVersionView]:
    """The public "what changed and why" list. Never carries contributor, observation, ids or reviewer."""
    views: list[RequirementVersionView] = []
    previous: RequirementSet | None = None
    for rs in requirement_versions(role_id):
        views.append(RequirementVersionView(
            version=rs.version, changedOn=rs.changed_on, changeNote=rs.change_note,
            origin="market_signals" if rs.market_signal_ids else "posting",
            supportingSignals=len(rs.market_signal_ids),
            criteria=[PublicCriterion(id=c.id, label=c.label, labelAr=c.label_ar, weight=c.weight,
                                      mandatory=c.mandatory) for c in rs.criteria],
            changes=version_changes(previous, rs),
        ))
        previous = rs
    return views
