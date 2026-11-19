"""Pilot badges: code-checked eligibility, status on read, revocation (badge-rules-v1).

Every decision here is deterministic code. The AI is never consulted, and no
payment field exists or is read: payment never buys a badge (AGENTS.md section 7).

Storage goes through the small ``BadgeStore`` protocol. ``InMemoryBadgeStore``
is the only implementation for now (records reset on restart); a Supabase-backed
store can implement the same two methods.
"""

import threading
import uuid
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from typing import Protocol

from data.opportunities import RoleSeed
from data.requirement_sets import RequirementSet
from models.badges import BadgeEvidence, BadgePage, BadgeScope, RefusalCode, Visibility
from models.evidence import CriterionLink, EvidenceItem, trust_level_for
from services.evidence_signing import verify_evidence, verify_links


BADGE_RULES_VERSION = "badge-rules-v1"
VALIDITY_DAYS = 365
BADGE_TRUST_LEVELS = frozenset({"verified", "demonstrated"})
NOT_A_HIRING_DECISION = "A hiring decision or prediction"
APPEAL = "To appeal, ask the BRIDGE team to review this decision. A person reviews every appeal."

REFUSALS: dict[RefusalCode, str] = {
    "no_linked_evidence": "No approved evidence is linked to this criterion yet.",
    "insufficient_trust": ("Only verified or demonstrated evidence can earn a badge. "
                           "The evidence linked to this criterion is claimed or supported."),
}

# Who stood behind each qualifying source type. Code-assigned, never from the client.
REVIEWER_BY_SOURCE: dict[str, str] = {
    "project_review": "BRIDGE mentor, against the track rubric",
    "mentor_review": "BRIDGE mentor, against a structured rubric",
    "assessment": "BRIDGE assessment rubric",
    "recorded_answer": "BRIDGE interview rubric (AI-assisted, content only)",
    "github": "BRIDGE source check of public GitHub activity",
    "credential_url": "BRIDGE source check on the issuer's site",
    "referee": "Referee confirmation through BRIDGE",
}


@dataclass(frozen=True)
class BadgeRecord:
    id: str
    holder_id: str
    type: str
    scope: BadgeScope
    not_covered: tuple[str, ...]
    evidence: tuple[BadgeEvidence, ...]
    reviewer: str
    rubric_version: str
    issued_on: date
    expires_on: date
    visibility: Visibility = "private"
    revoked_on: date | None = None
    revocation_reason: str | None = None
    pilot: bool = field(default=True)


class BadgeStore(Protocol):
    def get(self, badge_id: str) -> BadgeRecord | None: ...

    def save(self, record: BadgeRecord) -> None: ...


class InMemoryBadgeStore:
    """Process-local store. Thread-safe; records are immutable dataclasses."""

    def __init__(self) -> None:
        self._records: dict[str, BadgeRecord] = {}
        self._lock = threading.Lock()

    def get(self, badge_id: str) -> BadgeRecord | None:
        with self._lock:
            return self._records.get(badge_id)

    def save(self, record: BadgeRecord) -> None:
        with self._lock:
            self._records[record.id] = record

    def clear(self) -> None:
        with self._lock:
            self._records.clear()


# --------------------------------------------------------------------------- issue

def qualifying_evidence(
    criterion_id: str, evidence: list[EvidenceItem], links: list[CriterionLink],
) -> tuple[list[EvidenceItem], RefusalCode | None]:
    """Approved items linked to the criterion, kept only at verified or demonstrated.

    Assumes signatures were already verified. The trust level is recomputed from
    the source type here as well, so nothing the client sent can raise it.
    """
    linked_ids = {link.evidenceId for link in links if link.criterionId == criterion_id}
    linked = [item for item in evidence if item.userApproved and item.id in linked_ids]
    if not linked:
        return [], "no_linked_evidence"
    strong = [item for item in linked if trust_level_for(item.sourceType) in BADGE_TRUST_LEVELS]
    if not strong:
        return [], "insufficient_trust"
    return strong, None


def issue_badge(
    *,
    holder_id: str,
    role: RoleSeed,
    requirement_set: RequirementSet,
    criterion_id: str,
    evidence: list[EvidenceItem],
    links: list[CriterionLink],
    today: date,
) -> tuple[BadgeRecord | None, RefusalCode | None]:
    """Check eligibility and build a record. Raises SignatureError on any bad signature
    and KeyError when the criterion is not in the role's current requirement set."""
    verify_evidence(evidence)
    verify_links(links, role.id, requirement_set.version)
    criterion = next((c for c in requirement_set.criteria if c.id == criterion_id), None)
    if criterion is None:
        raise KeyError(criterion_id)

    items, refusal = qualifying_evidence(criterion_id, evidence, links)
    if refusal:
        return None, refusal

    # Deduplicate by id, keeping request order, so a repeated item cannot pad the page.
    unique = list({item.id: item for item in items}.values())
    shown = tuple(
        BadgeEvidence(
            id=item.id, claim=item.claim, category=item.category, sourceType=item.sourceType,
            trustLevel=trust_level_for(item.sourceType), reviewer=REVIEWER_BY_SOURCE[item.sourceType],
        )
        for item in unique
    )
    reviewer = "; ".join(dict.fromkeys(entry.reviewer for entry in shown))
    not_covered = tuple(c.label for c in requirement_set.criteria if c.id != criterion_id) + (NOT_A_HIRING_DECISION,)
    record = BadgeRecord(
        id=str(uuid.uuid4()),
        holder_id=holder_id,
        type="skill_evidence",
        scope=BadgeScope(
            roleId=role.id, roleTitle=role.title, company=role.company, criterionId=criterion.id,
            criterionLabel=criterion.label, requirementVersion=requirement_set.version,
        ),
        not_covered=not_covered,
        evidence=shown,
        reviewer=reviewer,
        rubric_version=BADGE_RULES_VERSION,
        issued_on=today,
        expires_on=today + timedelta(days=VALIDITY_DAYS),
    )
    return record, None


# --------------------------------------------------------------------------- status

def compute_status(record: BadgeRecord, current_requirement_version: int | None, today: date) -> tuple[str, str | None]:
    """Status on read; first match wins: revoked, expired, renewal_due, active."""
    if record.revoked_on is not None:
        return "revoked", record.revocation_reason
    if today > record.expires_on:
        return "expired", f"Expired on {record.expires_on.isoformat()}. Renew it with current reviewed evidence."
    if record.rubric_version != BADGE_RULES_VERSION:
        return "renewal_due", "The badge rules changed after this badge was issued."
    if current_requirement_version is None:
        return "renewal_due", "This role is no longer in the checked role list."
    if current_requirement_version != record.scope.requirementVersion:
        return "renewal_due", (
            f"The role's requirements changed after this badge was issued "
            f"(version {record.scope.requirementVersion} to {current_requirement_version})."
        )
    return "active", None


def revoke(record: BadgeRecord, reason: str, today: date) -> BadgeRecord:
    if record.revoked_on is not None:
        return record
    return replace(record, revoked_on=today, revocation_reason=" ".join(reason.split()))


def to_page(record: BadgeRecord, current_requirement_version: int | None, today: date) -> BadgePage:
    status, reason = compute_status(record, current_requirement_version, today)
    return BadgePage(
        id=record.id,
        type=record.type,
        scope=record.scope,
        notCovered=list(record.not_covered),
        evidence=list(record.evidence),
        evidenceIds=[entry.id for entry in record.evidence],
        reviewer=record.reviewer,
        rubricVersion=record.rubric_version,
        issuedOn=record.issued_on.isoformat(),
        expiresOn=record.expires_on.isoformat(),
        status=status,
        statusReason=reason,
        revokedOn=record.revoked_on.isoformat() if record.revoked_on else None,
        appeal=APPEAL if status == "revoked" else None,
        visibility=record.visibility,
    )
