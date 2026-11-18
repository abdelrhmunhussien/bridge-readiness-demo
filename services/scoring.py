"""Pure, conservative demo scoring: no AI, network, clock, or hidden state.

Category scores are percentages, not weighted contributions. Text matching is
literal after Unicode normalization, not semantic translation or verification
of claims. Curate short, atomic skill/criterion phrases for explainable results.
Unspecified matching criteria earn a neutral 50, not assumed perfect readiness.
"""

import re
import unicodedata

from models.schemas import Opportunity, ScoreBreakdown, StudentProfile


_WEIGHTS = {
    "documentReadiness": 0.20,
    "skillsMatch": 0.25,
    "experienceRelevance": 0.25,
    "eligibilityMatch": 0.20,
    "communicationReadiness": 0.10,
}
_ENGLISH_LEVELS = {"basic": 25, "intermediate": 50, "advanced": 75, "fluent": 100}
_ARABIC_FOLD = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي"})
_DOCUMENT_ALIASES = {
    "cv": ("cv", "resume", "résumé", "curriculum vitae", "سيرة ذاتية", "السيرة الذاتية"),
    "transcript": ("transcript", "academic transcript", "كشف درجات", "كشف الدرجات", "بيان درجات"),
    "portfolio": ("portfolio", "ملف اعمال", "ملف الاعمال"),
    "recommendationLetter": (
        "recommendationLetter", "recommendation letter", "letter of recommendation",
        "خطاب توصية", "رسالة توصية",
    ),
    "pitchDeck": ("pitchDeck", "pitch deck", "عرض تقديمي للمشروع"),
}


def _normalize(text: str) -> str:
    """Fold case, Arabic harakat/tatweel and alef variants; retain C++/C# tokens."""
    text = unicodedata.normalize("NFKC", text).casefold().translate(_ARABIC_FOLD)
    text = re.sub(r"[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed]", "", text)
    return " ".join(re.findall(r"[^\W_]+(?:[+#]+)?", text))


def _unique(values: list[str]) -> list[str]:
    return sorted({normalized for value in values if (normalized := _normalize(value))})


def _bounded(value: float) -> float:
    return round(max(0.0, min(100.0, value)), 2)


def _percentage(matched: int, count: int, *, empty: float = 50.0) -> float:
    return _bounded(100.0 * matched / count) if count else empty


def _phrase_coverage(targets: list[str], evidence: list[str]) -> float:
    """Fraction of distinct target phrases found within individual evidence items.

    Whole-token phrases avoid matching 'Java' to 'JavaScript' or 'C' to 'C++'.
    No fuzzy synonyms, negation inference, or cross-language translation occurs.
    This measures keyword evidence, not proof that an experience meets a criterion.
    """
    targets = _unique(targets)
    evidence = [f" {item} " for item in _unique(evidence)]
    matched = sum(any(f" {target} " in item for item in evidence) for target in targets)
    return _percentage(matched, len(targets))


def _document_readiness(profile: StudentProfile, opportunity: Opportunity) -> float:
    # Equal credit per unique required document. Alias duplicates count once.
    # Unknown documents earn zero because the profile cannot evidence them.
    # No listed documents means no document gap, so this category earns 100.
    aliases = {
        _normalize(alias): field
        for field, names in _DOCUMENT_ALIASES.items()
        for alias in names
    }
    required = {aliases.get(name, name) for name in _unique(opportunity.requiredDocuments)}
    available = profile.documents.model_dump()
    return _percentage(sum(available.get(name, False) for name in required), len(required), empty=100.0)


def _requirement_met(profile: StudentProfile, requirement: str) -> bool:
    """Evaluate only explicit, supported atomic eligibility conditions.

    Supported labels (colon separated): educationLevel/education/المستوى التعليمي,
    major/التخصص, location/الموقع, englishLevel/english/مستوى الانجليزية.
    English levels are minimum thresholds, with Arabic level aliases supported.
    Graduation-year comparisons accept graduationYear/سنة التخرج and =, >=, <=,
    >, <. Bare exact education or major values are also accepted.

    Everything else earns zero, including nationality, age, GPA, years of work,
    compound requirements and unrecognized prose. The profile lacks reliable
    structured evidence for these. Zero means 'not demonstrated', not ineligible.
    A location match never establishes citizenship. Do not infer it from location.
    """
    raw = unicodedata.normalize("NFKC", requirement).strip()
    year_rule = re.fullmatch(
        r"(?:graduationYear|graduation year|سنة التخرج)\s*(>=|<=|=|>|<)\s*(\d{4})",
        raw, flags=re.IGNORECASE,
    )
    if year_rule:
        operator, year_text = year_rule.groups()
        actual, expected = profile.graduationYear, int(year_text)
        return {
            "=": actual == expected, ">=": actual >= expected, "<=": actual <= expected,
            ">": actual > expected, "<": actual < expected,
        }[operator]

    label, separator, value = raw.partition(":")
    value = _normalize(value)
    if separator:
        label = _normalize(label)
        fields = {
            "educationlevel": profile.educationLevel, "education": profile.educationLevel,
            "المستوي التعليمي": profile.educationLevel,
            "major": profile.major, "التخصص": profile.major,
            "location": profile.location, "الموقع": profile.location,
        }
        if label in fields:
            return bool(value) and value == _normalize(fields[label])
        if label in {"englishlevel", "english", "مستوي الانجليزية"}:
            arabic_levels = {"اساسي": "basic", "متوسط": "intermediate", "متقدم": "advanced", "بطلاقة": "fluent"}
            level = arabic_levels.get(value, value)
            return level in _ENGLISH_LEVELS and _ENGLISH_LEVELS[profile.englishLevel] >= _ENGLISH_LEVELS[level]
        return False

    value = _normalize(raw)
    return bool(value) and value in {_normalize(profile.educationLevel), _normalize(profile.major)}


def _eligibility_match(profile: StudentProfile, opportunity: Opportunity) -> float:
    # Equal credit per distinct minimum requirement. Preserve operators: stripping
    # punctuation would incorrectly merge graduationYear >= 2026 and <= 2026.
    requirements = sorted({
        " ".join(unicodedata.normalize("NFKC", item).casefold().split())
        for item in opportunity.minimumRequirements if item.strip()
    })
    return _percentage(sum(_requirement_met(profile, item) for item in requirements), len(requirements))


def _communication_readiness(profile: StudentProfile, opportunity: Opportunity) -> float:
    # Application evidence: a CV and at least one nonblank experience/achievement.
    # English opportunities: 50% declared English level, 25% CV, 25% evidence.
    # Arabic opportunities: 50% CV, 50% evidence. The profile has no Arabic level;
    # do not invent one or penalize English proficiency for Arabic-language text.
    has_evidence = bool(_unique(profile.experiences + profile.achievements))
    if opportunity.language == "ar":
        return float(50 * profile.documents.cv + 50 * has_evidence)
    return _bounded(0.5 * _ENGLISH_LEVELS[profile.englishLevel] + 25 * profile.documents.cv + 25 * has_evidence)


def calculate_score(profile: StudentProfile, opportunity: Opportunity) -> ScoreBreakdown:
    """Return reproducible 0–100 category scores and their weighted total.

    This is a readiness heuristic, not an acceptance probability or eligibility
    decision. Inputs are not modified. Nothing outside these inputs is consulted.
    """
    # Jobs expose a source-backed skill set. Use it first so broad field tags
    # cannot dilute or replace the actual required skills. Non-job opportunities
    # keep the existing field-tag-first behavior.
    skills_targets = (
        opportunity.requiredSkills if _unique(opportunity.requiredSkills)
        else opportunity.fieldTags if _unique(opportunity.fieldTags)
        else opportunity.selectionCriteria
    )
    experience_targets = (
        opportunity.fieldTags + opportunity.requiredSkills + opportunity.selectionCriteria
    )
    scores = {
        "documentReadiness": _document_readiness(profile, opportunity),
        "skillsMatch": _phrase_coverage(skills_targets, profile.skills),
        # Experience/achievements cover broad domains, required skills, and
        # selection criteria. Duplicate targets/evidence cannot inflate the
        # percentage; preferred skills are not hidden mandatory requirements.
        "experienceRelevance": _phrase_coverage(
            experience_targets,
            profile.experiences + profile.achievements,
        ),
        "eligibilityMatch": _eligibility_match(profile, opportunity),
        "communicationReadiness": _communication_readiness(profile, opportunity),
    }
    # Nice-to-have items and general description never become mandatory criteria.
    # Sum the displayed category values so the returned breakdown is reproducible.
    total = _bounded(sum(scores[category] * weight for category, weight in _WEIGHTS.items()))
    return ScoreBreakdown(**scores, total=total)
