"""Pure, deterministic Day 1 views: readiness-v2, fit-v2, eligibility-v2, top gap.

(The module keeps its readiness_v1 name; the rule it implements is readiness-v2.)

No AI, network, clock or hidden state. The same inputs always produce the same
Views, so /api/score with an empty what-if equals /api/analyze exactly.

- Only countable evidence counts (see countable_evidence); links to unknown,
  unapproved or uncountable evidence, or to unknown criteria, are ignored.
- Credit per criterion = best trust level among linked approved evidence:
  none 0, claimed 0.25, supported 0.5, verified 0.75, demonstrated 1.0.
- Weights are normalised over non-mandatory criteria to sum to 1.
- Readiness = round(100 × Σ weight × credit); Fit = round(100 × Σ weight × covered),
  covered = credit > 0. Rounding is half-up (62.5 → 63), not banker's rounding.
- Eligibility covers mandatory criteria only and is never folded into a number.
- What-if raises a criterion's credit to at least the assumed level for this
  calculation only. It creates no evidence (evidenceIds, quotes and
  bestTrustLevel stay evidence-based) and never touches eligibility.
- Top gap = largest impact = weight × (1 − credit); ties go to the earlier
  criterion; None when every impact is 0.
"""

import math
import re
import unicodedata
from types import SimpleNamespace

from data.requirement_sets import Criterion, RequirementSet
from models.evidence import (
    TRUST_RANK, CandidateProfile, CriterionLink, CriterionResult, EligibilityRow,
    EvidenceItem, FitView, OpportunityConfidence, ReadinessView, Views, trust_level_for,
)
from services.missing_from_cv import CV_SOURCES, backs
from services.scoring import _ENGLISH_LEVELS, _normalize, _requirement_met


# readiness-v2 (2026-11-19): a github item counts only when it backs an approved
# CV/manual claim. readiness-v1 let every approved github item count on its own.
# fit-v2 and eligibility-v2: same formulas, over the readiness-v2 countable set.
READINESS_VERSION = "readiness-v2"
FIT_VERSION = "fit-v2"
ELIGIBILITY_VERSION = "eligibility-v2"

CREDIT: dict[str | None, float] = {
    None: 0.0, "claimed": 0.25, "supported": 0.5, "verified": 0.75, "demonstrated": 1.0,
}
_ADJACENT = {
    frozenset(pair) for pair in [
        ("backend", "fullstack"), ("frontend", "fullstack"), ("data", "ml_ai"),
        ("devops_cloud", "backend"), ("mobile", "frontend"),
    ]
}
_YEAR_RULE = re.compile(r"(?:graduationYear|graduation year|سنة التخرج)\s*(>=|<=|=|>|<)\s*(\d{4})", re.IGNORECASE)
_LABEL_FIELDS = {
    "educationlevel": "educationLevel", "education": "educationLevel", "المستوي التعليمي": "educationLevel",
    "major": "major", "التخصص": "major",
    "location": "location", "الموقع": "location",
}
_ENGLISH_LABELS = {"englishlevel", "english", "مستوي الانجليزية"}
_ARABIC_LEVELS = {"اساسي": "basic", "متوسط": "intermediate", "متقدم": "advanced", "بطلاقة": "fluent"}


def _round_half_up(fraction: float) -> int:
    # round(…, 9) removes float noise such as 62.49999999 before rounding half up.
    return max(0, min(100, int(math.floor(round(100 * fraction, 9) + 0.5))))


def goal_alignment(role_family: str, target: str | None) -> str:
    if target is None:
        return "no_target"
    if role_family == target:
        return "toward_target"
    return "adjacent" if frozenset((role_family, target)) in _ADJACENT else "off_path"


def _rule_fields(rule: str) -> set[str] | None:
    """Profile fields a rule reads, mirroring services/scoring.py::_requirement_met.
    None means the rule is outside the supported grammar."""
    raw = unicodedata.normalize("NFKC", rule).strip()
    if _YEAR_RULE.fullmatch(raw):
        return {"graduationYear"}
    label, separator, value = raw.partition(":")
    if separator:
        label = _normalize(label)
        if label in _LABEL_FIELDS:
            return {_LABEL_FIELDS[label]} if _normalize(value) else None
        if label in _ENGLISH_LABELS:
            level = _normalize(value)
            return {"englishLevel"} if _ARABIC_LEVELS.get(level, level) in _ENGLISH_LEVELS else None
        return None
    return {"educationLevel", "major"} if _normalize(raw) else None


def _evaluate_rule(rule: str, profile: CandidateProfile) -> str:
    fields = _rule_fields(rule)
    if fields is None:
        return "unresolved"
    present = {field for field in fields if getattr(profile, field) not in (None, "")}
    if not present:
        return "unresolved"
    shim = SimpleNamespace(
        graduationYear=profile.graduationYear, educationLevel=profile.educationLevel or "",
        major=profile.major or "", location=profile.location or "",
        englishLevel=profile.englishLevel or "basic",
    )
    if _requirement_met(shim, rule):
        return "appears_satisfied"
    # A bare value checks education OR major; with one of them missing we cannot say unmet.
    return "appears_unmet" if present == fields else "unresolved"


def countable_evidence(evidence: list[EvidenceItem]) -> list[EvidenceItem]:
    """Approved items that may count toward any view.

    A linkedin_pdf item is a *second* source only when it backs up an approved CV or
    manual item in the same request (signed matchesEvidenceIds). A github item counts
    only when it backs an approved CV or manual item under the missing-from-cv-v1
    matcher (services.missing_from_cv.backs, the rule the "missing from CV" screen
    uses). Unmatched LinkedIn and GitHub items are suggestions ("Add this to your
    CV."), never credit. Every other source counts once approved.
    """
    approved = [item for item in evidence if item.userApproved]
    primary = [item for item in approved if item.sourceType in CV_SOURCES]
    return [item for item in approved if _counts(item, primary)]


def _counts(item: EvidenceItem, primary: list[EvidenceItem]) -> bool:
    if item.sourceType == "linkedin_pdf":
        primary_ids = {p.id for p in primary}
        return any(m in primary_ids for m in item.matchesEvidenceIds)
    if item.sourceType == "github":
        return any(backs(p, item) is not None for p in primary)
    return True


def _linked(
    criteria: list[Criterion], evidence: list[EvidenceItem], links: list[CriterionLink],
) -> dict[str, list[tuple[EvidenceItem, str]]]:
    approved = {item.id: item for item in countable_evidence(evidence)}
    known = {criterion.id for criterion in criteria}
    result: dict[str, list[tuple[EvidenceItem, str]]] = {criterion.id: [] for criterion in criteria}
    seen: set[tuple[str, str]] = set()
    for link in links:
        key = (link.criterionId, link.evidenceId)
        if link.criterionId in known and link.evidenceId in approved and key not in seen:
            seen.add(key)
            result[link.criterionId].append((approved[link.evidenceId], link.quote))
    return result


def _eligibility(criteria: list[Criterion], linked, profile: CandidateProfile) -> list[EligibilityRow]:
    rows = []
    for criterion in criteria:
        if not criterion.mandatory:
            continue
        if criterion.not_applicable:
            state, basis, ids = "not_applicable", "none", []
        elif criterion.rule:
            state, basis, ids = _evaluate_rule(criterion.rule, profile), "rule", []
        elif linked[criterion.id]:
            state, basis, ids = "appears_satisfied", "evidence", [item.id for item, _ in linked[criterion.id]]
        else:
            state, basis, ids = "unresolved", "none", []
        rows.append(EligibilityRow(criterionId=criterion.id, label=criterion.label, state=state, basis=basis, evidenceIds=ids))
    return rows


def compute_views(
    *,
    requirement_set: RequirementSet,
    role_family: str,
    profile: CandidateProfile,
    evidence: list[EvidenceItem],
    links: list[CriterionLink],
    confidence: OpportunityConfidence,
    what_if: dict[str, str] | None = None,
) -> Views:
    criteria = requirement_set.criteria
    linked = _linked(criteria, evidence, links)
    scored = [c for c in criteria if not c.mandatory and not c.not_applicable]
    total_weight = sum(criterion.weight for criterion in scored)
    what_if = what_if or {}

    results: list[CriterionResult] = []
    readiness_sum = fit_sum = 0.0
    for criterion in scored:
        weight = criterion.weight / total_weight
        items = linked[criterion.id]
        levels = [trust_level_for(item.sourceType) for item, _ in items]
        best = max(levels, key=TRUST_RANK.__getitem__) if levels else None
        credit = CREDIT[best]
        if criterion.id in what_if:
            credit = max(credit, CREDIT[what_if[criterion.id]])
        status = "met" if credit >= 0.75 else "partial" if credit > 0 else "missing"
        readiness_sum += weight * credit
        fit_sum += weight * (1.0 if credit > 0 else 0.0)
        results.append(CriterionResult(
            criterionId=criterion.id, label=criterion.label, weight=weight, status=status,
            bestTrustLevel=best, credit=credit,
            evidenceIds=[item.id for item, _ in items], quotes=[quote for _, quote in items],
            impact=weight * (1.0 - credit),
            skills=list(criterion.skills),
        ))

    top_gap = None
    for result in results:
        if result.impact > 0 and (top_gap is None or result.impact > top_gap.impact):
            top_gap = result

    return Views(
        confidence=confidence,
        eligibility=_eligibility(criteria, linked, profile),
        fit=FitView(score=_round_half_up(fit_sum), goalAlignment=goal_alignment(role_family, profile.targetRoleFamily)),
        readiness=ReadinessView(score=_round_half_up(readiness_sum)),
        criteria=results,
        topGap=top_gap.model_copy() if top_gap else None,
    )
