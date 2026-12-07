"""Missing-from-CV suggestions (rule version missing-from-cv-v1).

Pure and deterministic: no AI, network, clock or hidden state. Compares approved
CV/manual claims with items from other sources (PROJECT_BRIEF.md "Evidence sources
contract", AGENTS.md section 4):

- an item that matches a CV claim raises that claim's displayed trust level;
- an item that matches no CV claim becomes a suggestion: "Add this to your CV.";
- a matched experience/education pair whose years differ is reported as
  "Sources disagree, please check." (never as fraud) and raises nothing.

A linkedin_pdf item matches only the CV ids in its signed matchesEvidenceIds, the
same rule that decides its credit in /api/score. Other items match on a shared
known technology tag or on content-word overlap, between compatible categories.
This endpoint changes no score and creates no evidence, but ``backs`` is also the
rule readiness-v2 uses to decide whether a github item counts
(services/readiness_v1.py::countable_evidence), so the screen and the score agree.
"""

from models.evidence import TRUST_RANK, EvidenceItem, trust_level_for
from models.evidence_sources import (
    Backing, ClaimBacking, Disagreement, MissingFromCvResponse, Suggestion,
)
from services.scoring import _normalize


CV_SOURCES = ("cv", "manual")
_DATED_CATEGORIES = {"experience", "education"}
_COMPATIBLE = {frozenset({"skill", "project"})}
_MIN_SHARED_WORDS = 2
_MIN_SHARED_RATIO = 0.5

# Known technology tags and the whole-token phrases (after _normalize) that name them.
# Ambiguous one- or two-letter names (Go, R, C) are left out on purpose: they would
# match ordinary words. Those items fall back to the text rule.
SKILL_TAGS: dict[str, tuple[str, ...]] = {
    "python": ("python",), "javascript": ("javascript", "js"), "typescript": ("typescript", "ts"),
    "java": ("java",), "kotlin": ("kotlin",), "swift": ("swift",), "dart": ("dart",),
    "flutter": ("flutter",), "react": ("react", "reactjs", "react js", "react native"),
    "angular": ("angular",), "vue": ("vue", "vuejs", "vue js"), "nextjs": ("nextjs", "next js"),
    "nodejs": ("node", "nodejs", "node js"), "express": ("expressjs", "express js"),
    "django": ("django",), "flask": ("flask",), "fastapi": ("fastapi",), "spring": ("spring boot",),
    "php": ("php",), "laravel": ("laravel",), "ruby": ("ruby",), "rails": ("rails", "ruby on rails"),
    "rust": ("rust",), "golang": ("golang",), "scala": ("scala",), "cpp": ("c++", "cpp"),
    "csharp": ("c#", "csharp"), "dotnet": ("dotnet", "asp net"), "html": ("html", "html5"),
    "css": ("css", "css3", "tailwind", "scss"), "sql": ("sql",), "postgresql": ("postgresql", "postgres"),
    "mysql": ("mysql",), "mongodb": ("mongodb", "mongo"), "redis": ("redis",), "graphql": ("graphql",),
    "docker": ("docker",), "kubernetes": ("kubernetes", "k8s"), "aws": ("aws", "amazon web services"),
    "azure": ("azure",), "gcp": ("gcp", "google cloud"), "linux": ("linux",), "git": ("git",),
    "shell": ("shell", "bash"), "powershell": ("powershell",), "matlab": ("matlab",),
    "jupyter": ("jupyter", "jupyter notebook"), "pandas": ("pandas",), "numpy": ("numpy",),
    "tensorflow": ("tensorflow",), "pytorch": ("pytorch",), "scikit-learn": ("scikit learn", "sklearn"),
    "machine-learning": ("machine learning",), "figma": ("figma",),
}
_STOP_WORDS = frozenset("""
a an and are as at be been by for from has have in into is it its of on or that the this to was
were will with using used use via over under per not our my we i you your their they them he she
also more most very can could would should all any each other than then there these those which who
في من على الى إلى عن مع هذا هذه ذلك التي الذي و او أو ثم كان
""".split())


def _text(item: EvidenceItem) -> str:
    return f" {_normalize(item.claim + ' ' + item.quote)} "


def skill_tags(item: EvidenceItem) -> frozenset[str]:
    text = _text(item)
    return frozenset(tag for tag, phrases in SKILL_TAGS.items() if any(f" {p} " in text for p in phrases))


def _content_words(item: EvidenceItem) -> frozenset[str]:
    return frozenset(
        word for word in _text(item).split()
        if word not in _STOP_WORDS and not word.isnumeric() and (len(word) >= 3 or "+" in word or "#" in word)
    )


def _years(item: EvidenceItem) -> frozenset[int]:
    years = set()
    for word in _normalize(item.quote).split():
        if len(word) == 4 and word.isdecimal():
            value = int(word)  # int() also reads Arabic-Indic digits
            if 1950 <= value <= 2100:
                years.add(value)
    return frozenset(years)


def _compatible(a: str, b: str) -> bool:
    return a == b or frozenset({a, b}) in _COMPATIBLE


def match_reason(cv_item: EvidenceItem, other: EvidenceItem) -> str | None:
    """How `other` matches `cv_item`, or None. Pure."""
    if other.sourceType == "linkedin_pdf":
        return "signed_match" if cv_item.id in other.matchesEvidenceIds else None
    if not _compatible(cv_item.category, other.category):
        return None
    if skill_tags(cv_item) & skill_tags(other):
        return "skill_tag"
    a, b = _content_words(cv_item), _content_words(other)
    shared = len(a & b)
    if a and b and shared >= _MIN_SHARED_WORDS and shared / min(len(a), len(b)) >= _MIN_SHARED_RATIO:
        return "text"
    return None


def _disagree(cv_item: EvidenceItem, other: EvidenceItem) -> bool:
    if cv_item.category not in _DATED_CATEGORIES or other.category not in _DATED_CATEGORIES:
        return False
    a, b = _years(cv_item), _years(other)
    return bool(a) and bool(b) and a != b


def backs(cv_item: EvidenceItem, other: EvidenceItem) -> str | None:
    """The match reason when `other` raises `cv_item` (it matches and the pair is not
    a disagreement), else None. Pure. Shared by this screen and readiness-v2."""
    reason = match_reason(cv_item, other)
    if reason is None or _disagree(cv_item, other):
        return None
    return reason


def missing_from_cv(evidence: list[EvidenceItem]) -> MissingFromCvResponse:
    cv_items = [item for item in evidence if item.sourceType in CV_SOURCES and item.userApproved]
    others = [item for item in evidence if item.sourceType not in CV_SOURCES]

    backing: dict[str, list[Backing]] = {item.id: [] for item in cv_items}
    disagreements: list[Disagreement] = []
    matched_other: set[str] = set()
    for other in others:
        for cv_item in cv_items:
            if match_reason(cv_item, other) is None:
                continue
            matched_other.add(other.id)
            reason = backs(cv_item, other)
            if reason is None:
                disagreements.append(Disagreement(cvEvidenceId=cv_item.id, otherEvidenceId=other.id))
                continue
            backing[cv_item.id].append(Backing(
                evidenceId=other.id, sourceType=other.sourceType,
                trustLevel=trust_level_for(other.sourceType), matchedBy=reason,
            ))

    claims = []
    for item in cv_items:
        own = trust_level_for(item.sourceType)
        levels = [own] + [b.trustLevel for b in backing[item.id]]
        claims.append(ClaimBacking(
            evidenceId=item.id, claim=item.claim, ownTrustLevel=own,
            effectiveTrustLevel=max(levels, key=TRUST_RANK.__getitem__), backedBy=backing[item.id],
        ))
    suggestions = [
        Suggestion(evidenceId=item.id, claim=item.claim, category=item.category,
                   sourceType=item.sourceType, trustLevel=trust_level_for(item.sourceType))
        for item in others if item.id not in matched_other
    ]
    return MissingFromCvResponse(claims=claims, suggestions=suggestions, disagreements=disagreements)
