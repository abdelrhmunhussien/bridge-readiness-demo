"""Market skills map, skills profile and market plan (PROJECT_BRIEF.md "Market skills contract").

Pure and deterministic: no AI, network or clock. Derived lookups are cached per parsed data
file and per requirement-set content (never per request); the cache never changes an answer. The data file
(data/market_skills.json) is a draft planning map; it never changes Readiness, Fit,
Eligibility, requirement sets or badges (``affectsScoring`` is always false).

Matching rule ``skills-match-v1`` (whole words after services.scoring._normalize):
- a skill's phrases are its label, its aliases minus GENERIC_ALIASES, and the phrases
  of the SKILL_TAGS tag with the same id (services/missing_from_cv.py; html and css
  map to html-css);
- a criterion maps to a skill when one of its skill tags equals the skill id, or its
  label contains a phrase;
- an evidence item maps to a skill when its claim + quote contains a phrase.

``checkedPostings`` is computed from the live catalogue (load_role_catalogue overlays
approved market-signal versions): the number of checked roles whose latest requirement
set has a criterion that maps to the skill.
"""

import hashlib
import json
from dataclasses import dataclass, field
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from data.opportunities import RoleCatalogue, RoleSeed
from data.requirement_sets import Criterion, RequirementSet
from models.evidence import TRUST_RANK, EvidenceItem, trust_level_for
from models.market_skills import (
    NOT_NEEDED_REASON, Coverage, EmergingSource, EmergingStep, MapCategory, MapPosition, MapSkill, MapSource, MarketPlanResponse,
    NotNeededSkill, PlanGroups, ProfileSkill, ProfileTrack, SkillsMapResponse, SkillsProfileResponse, SkillStep,
)
from services.missing_from_cv import SKILL_TAGS
from services.readiness_v1 import countable_evidence
from services.scoring import _normalize


DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "market_skills.json"
COACH_PATH = Path(__file__).resolve().parent.parent / "data" / "coach_plan.json"
MATCH_RULE = "skills-match-v1"
MAX_STEPS = 5
MAX_OPTIONAL = 12
MIN_NEIGHBOUR_SHARED = 2
_EVIDENCE_RANK = {"both": 0, "postings": 1, "market_sources": 2}
EMERGING_WINDOW_DAYS = 60
MARKET_SIGNALS_PUBLISHER = "BRIDGE market signals"
STALE_AFTER_DAYS = 90
PRIMARY_KIND = "primary"

# One-word aliases that name ordinary activities, not skills; they would map
# "PLC-controlled automation" to scripting or "strategic planning" to project management.
GENERIC_ALIASES = frozenset({
    "analytics", "automation", "accuracy", "charts", "claude", "compliance", "documentation",
    "governance", "inference", "metrics", "node", "organization", "planning", "reporting",
    "retail", "tf", "torch", "warehouse",
})
# SKILL_TAGS tags whose id differs from the market skill id.
_TAG_TO_SKILL = {"html": "html-css", "css": "html-css"}

_FAMILY_TO_CATEGORY = {
    "backend": "software-engineering", "frontend": "software-engineering", "fullstack": "software-engineering",
    "mobile": "software-engineering", "qa": "software-engineering",
    "data": "data-ai", "ml_ai": "data-ai",
    "devops_cloud": "cloud-devops-security", "cybersecurity": "cloud-devops-security",
    "embedded": "automation-embedded",
}

# Proof templates (fixed text, never AI-written). Per-skill overrides first, then the
# template of the skill's first category.
_PROOF_BY_SKILL = {
    "english": "A recorded interview answer in English, reviewed in BRIDGE",
    "business-english": "A short business email and a recorded answer in English, reviewed in BRIDGE",
    "communication": "A one-page project update written for a non-technical reader, reviewed by a mentor",
    "written-communication": "A one-page written report on a project you did, reviewed by a mentor",
    "excel": "A spreadsheet on a public dataset using Pivot Tables and lookups, with a one-page summary",
    "sql": "SQL queries on a public dataset that answer three business questions, with the results",
    "data-literacy": "A short note that reads a public dashboard or KPI report and states three findings",
    "ai-literacy": "A short write-up of a task you did with an AI tool, showing what you checked and changed",
    "ethical-ai-use": "A one-page note on how you used AI in a project: what you shared, checked and credited",
}
_PROOF_BY_CATEGORY = {
    "software-engineering": "A small deployed project that uses {label}, with tests and a short README",
    "data-ai": "An analysis or dashboard on a public dataset that uses {label}, with a written recommendation",
    "cloud-devops-security": "A cloud-deployed project or a documented security review that shows {label}",
    "product-project": "A project plan, decision log or stakeholder update that shows {label}",
    "commercial-ecommerce": "An account plan or negotiation case that shows {label}, with a measurable outcome",
    "operations-supply-chain": "A process-improvement analysis that shows {label}, with before and after numbers",
    "automation-embedded": "A controls or troubleshooting project, or a root-cause report, that shows {label}",
    "digital-marketing": "A campaign report that shows {label}, with spend, reach and conversion numbers",
    "core-human": "A reviewed piece of work (a short report, presentation or recorded answer) that shows {label}",
}
_DEFAULT_PROOF = "A reviewed piece of work that shows {label}"


class UnknownCategory(ValueError):
    """targetCategoryId is not a category in the map."""


class UnknownSkill(ValueError):
    """A chosenSkillIds entry is not a skill in the map."""


# ---- Data ----------------------------------------------------------------------------------

@dataclass(frozen=True)
class Skill:
    id: str
    label: str
    label_ar: str | None
    category_ids: tuple[str, ...]
    source_ids: tuple[str, ...]
    stale: bool
    phrases: frozenset[str]
    added_on: str | None = None
    last_changed_on: str | None = None


@dataclass(frozen=True)
class Category:
    id: str
    label: str
    label_ar: str | None
    summary: str
    positions: tuple[tuple[str, str], ...]
    skill_ids: tuple[str, ...]


@dataclass(frozen=True)
class MarketSkills:
    version: int
    generated_on: str
    review_status: str
    sources: tuple[dict, ...]
    core_ids: tuple[str, ...]
    categories: tuple[Category, ...]
    skills: dict[str, Skill]  # data-file order
    # Derived lookups computed once per parsed data file (see _memo_get). Never part of
    # equality or output; a refreshed data file is parsed into a new object with an empty memo.
    memo: dict = field(default_factory=dict, compare=False, repr=False)

    def category(self, category_id: str) -> Category | None:
        return next((c for c in self.categories if c.id == category_id), None)

    def market_source_ids(self) -> frozenset[str]:
        cached = self.memo.get("market_source_ids")
        if cached is None:
            cached = self.memo["market_source_ids"] = frozenset(
                s["id"] for s in self.sources if s.get("kind") != PRIMARY_KIND
            )
        return cached


def skill_phrases(skill: dict) -> frozenset[str]:
    phrases = {_normalize(skill["label"])}
    phrases.update(_normalize(alias) for alias in skill.get("aliases", []))
    for tag, tag_phrases in SKILL_TAGS.items():
        if _TAG_TO_SKILL.get(tag, tag) == skill["id"]:
            phrases.update(tag_phrases)
    return frozenset(p for p in phrases if p and p not in GENERIC_ALIASES)


def parse_market_skills(raw: dict) -> MarketSkills:
    skills = {
        s["id"]: Skill(
            id=s["id"], label=s["label"], label_ar=s.get("labelAr"), category_ids=tuple(s["categoryIds"]),
            source_ids=tuple(s["sourceIds"]), stale=bool(s.get("stale", False)), phrases=skill_phrases(s),
            added_on=s.get("addedOn"), last_changed_on=s.get("lastChangedOn"),
        )
        for s in raw["skills"]
    }
    categories = tuple(
        Category(
            id=c["id"], label=c["label"], label_ar=c.get("labelAr"), summary=c["summary"],
            positions=tuple((p["id"], p["label"]) for p in c["positions"]), skill_ids=tuple(c["skillIds"]),
        )
        for c in raw["categories"]
    )
    return MarketSkills(
        version=raw["version"], generated_on=raw["generatedOn"], review_status=raw["reviewStatus"],
        sources=tuple(raw["sources"]), core_ids=tuple(raw["coreSkillIds"]), categories=categories, skills=skills,
    )


def with_coach_labels(raw: dict, coach: dict | None) -> dict:
    """Fill null ``labelAr`` on skills and categories from the coach file's editorial labels
    (``skillLabelsAr`` and each lane's ``labelAr``). Pure: returns a new dict, never
    overwrites a label the map already has, never touches anything else."""
    if not isinstance(coach, dict):
        return raw
    skill_labels = coach.get("skillLabelsAr") if isinstance(coach.get("skillLabelsAr"), dict) else {}
    lane_labels = {
        lane.get("id"): lane.get("labelAr")
        for lane in coach.get("lanes") or [] if isinstance(lane, dict)
    }

    def filled(entry: dict, label: object) -> dict:
        if entry.get("labelAr") is None and isinstance(label, str) and label.strip():
            return {**entry, "labelAr": label.strip()}
        return entry

    return {
        **raw,
        "skills": [filled(s, skill_labels.get(s.get("id"))) for s in raw.get("skills", [])],
        "categories": [filled(c, lane_labels.get(c.get("id"))) for c in raw.get("categories", [])],
    }


def _read_coach(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None  # no coach file: labels stay null


@lru_cache(maxsize=4)
def _load(path: str, mtime_ns: int) -> MarketSkills:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    return parse_market_skills(with_coach_labels(raw, _read_coach(COACH_PATH)))


def load_market_skills(path: Path = DATA_PATH) -> MarketSkills:
    """The data file, parsed once per file version (a refreshed file is picked up)."""
    return _load(str(path), path.stat().st_mtime_ns)


# ---- Matching ------------------------------------------------------------------------------

def _padded(text: str) -> str:
    return f" {_normalize(text)} "


def _has_phrase(padded_text: str, phrases: frozenset[str]) -> bool:
    return any(f" {p} " in padded_text for p in phrases)


def criterion_maps_to(criterion: Criterion, skill: Skill) -> bool:
    if any(tag.strip().casefold() == skill.id for tag in criterion.skills):
        return True
    return _has_phrase(_padded(criterion.label), skill.phrases)


# Performance: the functions above are the rule; the ones below give the same answers
# but normalise each text once and reuse per-data-file and per-requirement-set results.
# A requirement set is cached by its content (role, version, criterion labels and tags),
# so an approved market-signal version (new content) is never served a stale answer.
_MEMO_LIMIT = 1024


def _memo_get(data: MarketSkills, bucket: str, key, compute):
    memo = data.memo.setdefault(bucket, {})
    if key in memo:
        return memo[key]
    if len(memo) >= _MEMO_LIMIT:
        memo.clear()
    value = memo[key] = compute()
    return value


@dataclass(frozen=True)
class _PhraseIndex:
    order: dict[str, int]                      # skill id -> data-file position
    by_phrase: dict[str, frozenset[str]]       # whole-word phrase -> skill ids
    longest: int                               # most words in an indexed phrase
    other: tuple[tuple[str, str], ...]         # (skill id, padded phrase) not indexable by words


def _phrase_index(data: MarketSkills) -> _PhraseIndex:
    """Phrases are whole-word sequences, so `" p " in " text "` (text already normalised,
    single-spaced) holds exactly when p equals a run of consecutive words of the text.
    Phrases that are not single-spaced words keep the substring test."""
    def build() -> _PhraseIndex:
        by_phrase: dict[str, set[str]] = {}
        other: list[tuple[str, str]] = []
        longest = 1
        for skill in data.skills.values():
            for phrase in skill.phrases:
                words = phrase.split(" ")
                if all(words):
                    by_phrase.setdefault(phrase, set()).add(skill.id)
                    longest = max(longest, len(words))
                else:
                    other.append((skill.id, f" {phrase} "))
        return _PhraseIndex(
            order={skill_id: i for i, skill_id in enumerate(data.skills)},
            by_phrase={phrase: frozenset(ids) for phrase, ids in by_phrase.items()},
            longest=longest, other=tuple(other),
        )
    return _memo_get(data, "phrase_index", None, build)


def _matching_skill_ids(data: MarketSkills, padded_text: str, tags: frozenset[str] = frozenset()) -> list[str]:
    """Skill ids (data-file order) with a phrase in ``padded_text`` (`_padded`), or whose id is a tag."""
    index = _phrase_index(data)
    found = {tag for tag in tags if tag in index.order}
    words = padded_text.split()
    for start in range(len(words)):
        for end in range(start + 1, min(start + index.longest, len(words)) + 1):
            ids = index.by_phrase.get(" ".join(words[start:end]))
            if ids:
                found |= ids
    found.update(skill_id for skill_id, phrase in index.other if skill_id not in found and phrase in padded_text)
    return sorted(found, key=index.order.__getitem__)


def _requirement_set_key(requirement_set: RequirementSet) -> tuple:
    return (requirement_set.role_id, requirement_set.version,
            tuple((c.label, tuple(c.skills)) for c in requirement_set.criteria))


def _compute_requirement_set_skill_ids(data: MarketSkills, requirement_set: RequirementSet) -> tuple[str, ...]:
    matched: set[str] = set()
    for criterion in requirement_set.criteria:
        tags = frozenset(tag.strip().casefold() for tag in criterion.skills)
        matched.update(_matching_skill_ids(data, _padded(criterion.label), tags))
    return tuple(skill_id for skill_id in data.skills if skill_id in matched)


def requirement_set_skill_ids(data: MarketSkills, requirement_set: RequirementSet) -> list[str]:
    """Skill ids (data-file order) that at least one criterion of the set maps to."""
    key = _requirement_set_key(requirement_set)
    return list(_memo_get(data, "requirement_sets", key,
                          lambda: _compute_requirement_set_skill_ids(data, requirement_set)))


def evidence_skill_ids(data: MarketSkills, item: EvidenceItem) -> list[str]:
    return _matching_skill_ids(data, _padded(item.claim + " " + item.quote))


# ---- Live counts ---------------------------------------------------------------------------

def checked_roles(catalogue: RoleCatalogue) -> list[tuple[RoleSeed, RequirementSet]]:
    """Roles a person checked (checked_on set) that have a requirement set, in catalogue order."""
    result = []
    for role in catalogue.roles:
        requirement_set = catalogue.latest_requirement_set(role.id)
        if role.checked_on is not None and requirement_set is not None:
            result.append((role, requirement_set))
    return result


@dataclass(frozen=True)
class Counts:
    by_skill: dict[str, int]
    total: int
    catalogue_key: str


def _compute_checked_counts(data: MarketSkills, roles: list[tuple[RoleSeed, RequirementSet]]) -> Counts:
    by_skill = {skill_id: 0 for skill_id in data.skills}
    for _, requirement_set in roles:
        for skill_id in requirement_set_skill_ids(data, requirement_set):
            by_skill[skill_id] += 1
    fingerprint = json.dumps([[role.id, rs.version] for role, rs in roles], separators=(",", ":"))
    key = hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()[:8]
    return Counts(by_skill=by_skill, total=len(roles), catalogue_key=key)


def checked_counts(data: MarketSkills, catalogue: RoleCatalogue) -> Counts:
    """Live counts, computed once per catalogue content (checked roles and the content of
    their latest requirement sets). Callers must not mutate ``by_skill``."""
    roles = checked_roles(catalogue)
    key = tuple((role.id, _requirement_set_key(rs)) for role, rs in roles)
    return _memo_get(data, "counts", key, lambda: _compute_checked_counts(data, roles))


def market_evidence(data: MarketSkills, skill: Skill, postings: int) -> str:
    has_sources = bool(set(skill.source_ids) & data.market_source_ids())
    if postings > 0:
        return "both" if has_sources else "postings"
    return "market_sources"


def source_date(source: dict) -> date | None:
    """A source's age reference: its exact publication date, else the date a person checked it."""
    value = source.get("publishedOn") or source.get("checkedOn")
    return date.fromisoformat(value) if value else None


def stale_skill_ids(data: MarketSkills, counts: Counts, today: date) -> list[str]:
    """Skills no checked posting asks for whose market sources are all more than
    STALE_AFTER_DAYS days older than ``today`` (publishedOn, else checkedOn)."""
    by_id = {s["id"]: s for s in data.sources}
    market = data.market_source_ids()
    cutoff = today - timedelta(days=STALE_AFTER_DAYS)
    result = []
    for skill in data.skills.values():
        if counts.by_skill[skill.id] > 0:
            continue
        dates = [d for s in skill.source_ids if s in market and (d := source_date(by_id[s])) is not None]
        if dates and max(dates) < cutoff:
            result.append(skill.id)
    return result


# ---- GET /api/skills/map -------------------------------------------------------------------

def skills_map(data: MarketSkills, catalogue: RoleCatalogue, today: date | None = None) -> SkillsMapResponse:
    counts = checked_counts(data, catalogue)
    core = set(data.core_ids)
    stale = set(stale_skill_ids(data, counts, today or date.fromisoformat(data.generated_on)))

    def map_skill(skill_id: str) -> MapSkill:
        skill = data.skills[skill_id]
        postings = counts.by_skill[skill_id]
        return MapSkill(
            id=skill.id, label=skill.label, labelAr=skill.label_ar, core=skill.id in core,
            checkedPostings=postings, totalCheckedPostings=counts.total,
            marketEvidence=market_evidence(data, skill, postings), stale=skill.id in stale,
            sourceIds=list(skill.source_ids), addedOn=skill.added_on, lastChangedOn=skill.last_changed_on,
        )

    return SkillsMapResponse(
        version=data.version, generatedOn=data.generated_on, reviewStatus=data.review_status,
        sources=[
            MapSource(id=s["id"], title=s["title"], url=s.get("url"), publisher=s["publisher"], checkedOn=s["checkedOn"],
                      publishedOn=s.get("publishedOn"))
            for s in data.sources
        ],
        coreSkillIds=list(data.core_ids),
        categories=[
            MapCategory(
                id=c.id, label=c.label, labelAr=c.label_ar, summary=c.summary,
                positions=[MapPosition(id=pid, label=label) for pid, label in c.positions],
                skills=[map_skill(skill_id) for skill_id in c.skill_ids],
            )
            for c in data.categories
        ],
    )


# ---- Evidence onto the map -----------------------------------------------------------------

@dataclass(frozen=True)
class Holding:
    evidence_ids: tuple[str, ...]
    best: str | None


def holdings(data: MarketSkills, evidence: list[EvidenceItem]) -> tuple[dict[str, Holding], list[str]]:
    """Per skill: the countable items that match it and their best trust level.
    Also the countable item ids that match no skill. Signatures must already be verified."""
    matched: dict[str, list[EvidenceItem]] = {skill_id: [] for skill_id in data.skills}
    unmatched: list[str] = []
    seen: set[str] = set()
    for item in countable_evidence(evidence):
        if item.id in seen:
            continue
        seen.add(item.id)
        skill_ids = evidence_skill_ids(data, item)
        if not skill_ids:
            unmatched.append(item.id)
        for skill_id in skill_ids:
            matched[skill_id].append(item)
    result = {}
    for skill_id, items in matched.items():
        levels = [trust_level_for(item.sourceType) for item in items]
        best = max(levels, key=TRUST_RANK.__getitem__) if levels else None
        result[skill_id] = Holding(evidence_ids=tuple(item.id for item in items), best=best)
    return result, unmatched


def skills_profile(data: MarketSkills, catalogue: RoleCatalogue, evidence: list[EvidenceItem]) -> SkillsProfileResponse:
    counts = checked_counts(data, catalogue)
    held, unmatched = holdings(data, evidence)
    core = set(data.core_ids)
    tracks = []
    for category in data.categories:
        skills = []
        for skill_id in category.skill_ids:
            skill, holding = data.skills[skill_id], held[skill_id]
            skills.append(ProfileSkill(
                id=skill.id, label=skill.label, core=skill.id in core,
                status="have" if holding.evidence_ids else "missing", bestTrustLevel=holding.best,
                evidenceIds=list(holding.evidence_ids),
                checkedPostings=counts.by_skill[skill_id], totalCheckedPostings=counts.total,
            ))
        skills.sort(key=lambda s: (not s.core, -s.checkedPostings, s.label.casefold(), s.id))
        have = sum(1 for s in skills if s.status == "have")
        tracks.append(ProfileTrack(
            categoryId=category.id, label=category.label, labelAr=category.label_ar,
            coverage=Coverage(have=have, total=len(skills)), skills=skills,
        ))
    tracks.sort(key=lambda t: (
        -(t.coverage.have / t.coverage.total if t.coverage.total else 0.0), -t.coverage.have, t.label.casefold(),
    ))
    return SkillsProfileResponse(tracks=tracks, unmatchedEvidenceIds=unmatched)


# ---- POST /api/progression/market-plan -----------------------------------------------------

def proof_artifact(skill: Skill) -> str:
    if skill.id in _PROOF_BY_SKILL:
        return _PROOF_BY_SKILL[skill.id]
    category = skill.category_ids[0] if skill.category_ids else ""
    return _PROOF_BY_CATEGORY.get(category, _DEFAULT_PROOF).format(label=skill.label)


def why(data: MarketSkills, skill: Skill, postings: int, total: int, stale: bool = False) -> str:
    if postings > 0:
        noun = "posting" if total == 1 else "postings"
        return f"Asked for in {postings} of {total} checked {noun}"
    by_id = {s["id"]: s for s in data.sources}
    market = data.market_source_ids()
    publishers = list(dict.fromkeys(by_id[s]["publisher"] for s in skill.source_ids if s in market))
    if not publishers:
        return "Listed in the BRIDGE skills map; no checked posting asks for it yet"
    if stale:
        return f"Named in market sources ({', '.join(publishers)}) older than {STALE_AFTER_DAYS} days"
    return f"Named in current market sources ({', '.join(publishers)})"


def infer_category(data: MarketSkills, role: RoleSeed, role_skill_ids: list[str]) -> str | None:
    if role.role_family in _FAMILY_TO_CATEGORY:
        return _FAMILY_TO_CATEGORY[role.role_family]
    wanted = set(role_skill_ids)
    best: tuple[int, str] | None = None
    for category in data.categories:
        if category.id == "core-human":
            continue
        overlap = len(wanted & set(category.skill_ids))
        if overlap > 0 and (best is None or overlap > best[0]):  # ties keep data-file order
            best = (overlap, category.id)
    return best[1] if best else None


@dataclass(frozen=True)
class Change:
    on: date
    source: EmergingSource


def _later(current: "Change | None", candidate: Change) -> Change:
    return candidate if current is None or candidate.on > current.on else current


def skill_changes(data: MarketSkills, catalogue: RoleCatalogue) -> dict[str, Change]:
    """Per skill, its latest change: addedOn / lastChangedOn in the data file, or a
    requirement-set version (>= 2) of a checked role that first maps a criterion to it."""
    by_source = {s["id"]: s for s in data.sources}
    result: dict[str, Change] = {}
    for skill in data.skills.values():
        first = by_source.get(skill.source_ids[0]) if skill.source_ids else None
        source = EmergingSource(
            title=first["title"] if first else skill.label, url=first.get("url") if first else None,
            publisher=first["publisher"] if first else "BRIDGE",
        )
        for value in (skill.added_on, skill.last_changed_on):
            if value:
                result[skill.id] = _later(result.get(skill.id), Change(date.fromisoformat(value), source))
    for role, _ in checked_roles(catalogue):
        versions = sorted((rs for rs in catalogue.requirement_sets if rs.role_id == role.id), key=lambda rs: rs.version)
        for previous, current in zip(versions, versions[1:]):
            before = set(requirement_set_skill_ids(data, previous))
            if current.market_signal_ids:
                source = EmergingSource(
                    title=f"Approved requirement update: {role.title} (version {current.version})",
                    url=None, publisher=MARKET_SIGNALS_PUBLISHER,
                )
            else:
                source = EmergingSource(
                    title=f"{role.title} (version {current.version})",
                    url=str(current.source_urls[0]) if current.source_urls else None, publisher=role.company,
                )
            for skill_id in requirement_set_skill_ids(data, current):
                if skill_id not in before:
                    result[skill_id] = _later(result.get(skill_id), Change(current.changed_on, source))
    return result


def market_updated_on(data: MarketSkills, catalogue: RoleCatalogue) -> str:
    """The later of the map's generatedOn and the newest approved market-signal version."""
    dates = [date.fromisoformat(data.generated_on)]
    dates += [rs.changed_on for rs in catalogue.requirement_sets if rs.market_signal_ids]
    return max(dates).isoformat()


def _shared_with_lane(data: MarketSkills, lane: Category | None) -> dict[str, int]:
    """Per category other than the lane: how many non-core skills it shares with the lane."""
    if lane is None:
        return {}
    core = set(data.core_ids)
    lane_skills = set(lane.skill_ids) - core
    return {c.id: len(lane_skills & (set(c.skill_ids) - core)) for c in data.categories if c.id != lane.id}


def market_plan(
    data: MarketSkills, catalogue: RoleCatalogue, evidence: list[EvidenceItem],
    target_category_id: str | None, target: tuple[RoleSeed, RequirementSet] | None,
    chosen_skill_ids: list[str] | None = None, today: date | None = None,
) -> MarketPlanResponse:
    """Signatures must already be verified and ``target`` resolved by the caller."""
    if target_category_id is not None and data.category(target_category_id) is None:
        raise UnknownCategory(target_category_id)
    chosen = list(dict.fromkeys(chosen_skill_ids or []))
    unknown = [skill_id for skill_id in chosen if skill_id not in data.skills]
    if unknown:
        raise UnknownSkill(unknown[0])
    today = today or date.fromisoformat(data.generated_on)
    counts = checked_counts(data, catalogue)
    stale = set(stale_skill_ids(data, counts, today))
    held, _ = holdings(data, evidence)

    role_all = requirement_set_skill_ids(data, target[1]) if target else []
    if target_category_id is None and target is not None:
        target_category_id = infer_category(data, target[0], role_all)
    lane_category = data.category(target_category_id) if target_category_id else None

    core = list(data.core_ids)
    core_set = set(core)
    role_ids = [s for s in role_all if s not in core_set]
    taken = core_set | set(role_ids)
    lane_ids = [s for s in lane_category.skill_ids if s not in taken] if lane_category else []

    def step(skill_id: str, optional: bool = False) -> SkillStep:
        skill, holding, postings = data.skills[skill_id], held[skill_id], counts.by_skill[skill_id]
        return SkillStep(
            id=skill.id, label=skill.label, status="have" if holding.evidence_ids else "missing",
            bestTrustLevel=holding.best, why=why(data, skill, postings, counts.total, skill_id in stale),
            proofArtifact=proof_artifact(skill), checkedPostings=postings, totalCheckedPostings=counts.total,
            optional=optional, sourceStale=skill_id in stale,
        )

    def order(skill_id: str) -> tuple:
        return (-counts.by_skill[skill_id], data.skills[skill_id].label.casefold(), skill_id)

    def group(skill_ids: list[str], optional: bool = False) -> list[SkillStep]:
        return [step(skill_id, optional) for skill_id in sorted(dict.fromkeys(skill_ids), key=order)]

    everyone, role_group, lane = group(core), group(role_ids), group(lane_ids)

    lane_all = set(lane_category.skill_ids) if lane_category else set()
    asked = core_set | set(role_all) | lane_all
    not_needed: list[NotNeededSkill] = []
    if lane_category is not None or target is not None:
        have = [s for s, h in held.items() if h.evidence_ids and s not in asked]
        not_needed = [NotNeededSkill(id=s, label=data.skills[s].label, reason=NOT_NEEDED_REASON)
                      for s in sorted(have, key=order)]

    shared = _shared_with_lane(data, lane_category)
    candidates: list[str] = []
    for category in data.categories:
        if category.id != "core-human" and shared.get(category.id, 0) >= MIN_NEIGHBOUR_SHARED:
            candidates.extend(category.skill_ids)
    core_human = data.category("core-human")
    if core_human is not None:
        candidates += [s for s in core_human.skill_ids if counts.by_skill[s] == 0]

    def optional_rank(skill_id: str) -> tuple:
        skill = data.skills[skill_id]
        overlap = max((shared.get(c, 0) for c in skill.category_ids), default=0)
        postings = counts.by_skill[skill_id]
        return (-overlap, -postings, _EVIDENCE_RANK[market_evidence(data, skill, postings)],
                skill.label.casefold(), skill_id)

    optional_ids = sorted(
        dict.fromkeys(s for s in candidates if s not in asked and not held[s].evidence_ids), key=optional_rank,
    )
    optional = [step(skill_id, optional=True) for skill_id in optional_ids[:MAX_OPTIONAL]]

    cutoff = today - timedelta(days=EMERGING_WINDOW_DAYS)
    emerging_changes = [
        (skill_id, change) for skill_id, change in skill_changes(data, catalogue).items()
        if cutoff <= change.on <= today
    ]
    emerging_changes.sort(key=lambda pair: (-pair[1].on.toordinal(), data.skills[pair[0]].label.casefold(), pair[0]))
    emerging = [
        EmergingStep(**step(skill_id).model_dump(), addedOn=change.on.isoformat(), source=change.source)
        for skill_id, change in emerging_changes
    ]

    core_missing = [s for s in everyone if s.status == "missing"]
    chosen_missing = [step(s) for s in chosen if s not in core_set and not held[s].evidence_ids]
    ordered: list[SkillStep] = []
    seen: set[str] = set()
    for item in core_missing + chosen_missing + [s for s in role_group + lane if s.status == "missing"]:
        if item.id not in seen:
            seen.add(item.id)
            ordered.append(item)
    limit = max(MAX_STEPS, len(core_missing) + len(chosen_missing))
    return MarketPlanResponse(
        dataVersion=f"market-skills-{data.version}@{data.generated_on}+catalogue-{counts.catalogue_key}",
        targetCategoryId=target_category_id, targetRoleId=target[0].id if target else None,
        groups=PlanGroups(everyone=everyone, lane=lane, role=role_group, notNeeded=not_needed,
                          emerging=emerging, optional=optional),
        optionalTotal=len(optional_ids),
        steps=ordered[:limit], marketUpdatedOn=market_updated_on(data, catalogue),
    )
