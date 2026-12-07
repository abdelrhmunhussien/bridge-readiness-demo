"""Deterministic mentor matching (AGENTS.md section 7; PROJECT_BRIEF.md "Mentor list and matching").

No AI call and no free text. The caller sends the candidate's gaps (criterion ids) and
skills; code compares them with each mentor's topics and expertise tags. Only mentors who
accept requests are matched. Language and style count only when the mentor's value is
known: an unknown value never excludes a mentor. No numeric score leaves this module.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from data.mentors import Mentor, MentorStyle
from services.scoring import _normalize


STYLE_REASONS = {
    "direct": "Gives direct critique.",
    "encouraging": "Uses an encouraging style.",
    "structured": "Runs structured sessions.",
    "open": "Runs open-ended sessions.",
}

# Fragments that the import split out of longer labels ("go-to-market", "new market",
# "business development"). Alone they say nothing about a skill, so they never match by
# themselves, in either direction. Longer phrases that contain them still match.
GENERIC_TERMS = frozenset({
    "a", "an", "and", "e", "s", "go", "to", "of", "for", "the", "in", "on", "new", "making", "driven",
    "general", "building", "existence", "room", "virtual", "company", "business", "market",
    "management", "development", "model", "system", "service", "structure",
})


@dataclass
class MatchResult:
    mentor: Mentor
    reasons: list[str] = field(default_factory=list)
    matched_keywords: list[str] = field(default_factory=list)
    matched_criterion_ids: list[str] = field(default_factory=list)


def _unique(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        key = _normalize(value)
        if key and key not in seen:
            seen.add(key)
            result.append(value.strip())
    return result


def _contains(longer: str, shorter: str) -> bool:
    """Whole-word containment: 'fundraising' is in 'startup fundraising'; 'java' is not in 'javascript'."""
    return f" {shorter} " in f" {longer} "


def _term_match(need: str, candidate: str) -> int:
    """2 = the whole skill is in the mentor's term; 1 = only part of the skill is; 0 = no match."""
    if not need or not candidate:
        return 0
    if need == candidate:
        return 0 if need in GENERIC_TERMS else 2
    if need not in GENERIC_TERMS and _contains(candidate, need):
        return 2
    return 1 if candidate not in GENERIC_TERMS and _contains(need, candidate) else 0


def _topic_terms(mentor: Mentor) -> list[tuple[str, set[str]]]:
    """(label, normalized terms) for each topic, then each expertise tag not covered by a topic."""
    rows: list[tuple[str, set[str]]] = []
    for topic in mentor.topics:
        terms = {_normalize(topic.id), _normalize(topic.label), *(_normalize(k) for k in topic.keywords)}
        rows.append((topic.label, {t for t in terms if t}))
    covered = {_normalize(topic.id) for topic in mentor.topics}
    for item in mentor.expertise:
        tag = _normalize(item.skill)
        if tag and tag not in covered:
            rows.append((item.skill, {tag}))
    return rows


def _criteria(mentor: Mentor) -> dict[str, str]:
    """Normalized criterion id -> label of the topic that names it (expertise tags count too)."""
    found: dict[str, str] = {}
    for topic in mentor.topics:
        for criterion in topic.criterion_ids:
            found.setdefault(_normalize(criterion), topic.label)
    for item in mentor.expertise:
        found.setdefault(_normalize(item.skill), item.skill)
    return found


def match_mentors(
    mentors: list[Mentor],
    *,
    skills: list[str] | None = None,
    criterion_ids: list[str] | None = None,
    role_id: str | None = None,
    criterion_labels: dict[str, str] | None = None,
    language: str | None = None,
    style: MentorStyle | None = None,
    limit: int = 3,
) -> list[MatchResult]:
    """The top ``limit`` (at most 3) mentors, in a fixed order, with reasons; several skills are each covered first."""
    criteria = _unique(criterion_ids or [])
    criterion_keys = {_normalize(c) for c in criteria}
    needs = [s for s in _unique(skills or []) if _normalize(s) not in criterion_keys]
    if not criteria and not needs:
        raise ValueError("Provide at least one skill or criterion.")
    labels = criterion_labels or {}
    limit = max(0, min(limit, 3))

    rows: list[tuple[tuple, MatchResult]] = []
    for mentor in mentors:
        if not mentor.accepting_requests:
            continue
        if language is not None and mentor.languages and language not in mentor.languages:
            continue  # a known, different language excludes; an unknown one never does

        mentor_criteria = _criteria(mentor)
        matched_criteria = [c for c in criteria if _normalize(c) in mentor_criteria]
        topics = _topic_terms(mentor)
        matched_skills: list[str] = []
        matched_labels: list[str] = []
        whole = 0  # skills matched in full, e.g. "software architecture" by a "Software Architecture" topic
        for need in needs:
            key = _normalize(need)
            best: tuple[int, str] | None = None
            for label, terms in topics:
                strength = max((_term_match(key, term) for term in terms), default=0)
                if strength and (best is None or strength > best[0]):
                    best = (strength, label)
                    if strength == 2:
                        break
            if best:
                matched_skills.append(need)
                whole += best[0] == 2
                if best[1] not in matched_labels:
                    matched_labels.append(best[1])
        if not matched_criteria and not matched_skills:
            continue

        role_matched = bool(role_id) and role_id in mentor.role_ids
        language_matched = language is not None and language in mentor.languages
        style_matched = style is not None and style in mentor.styles

        reasons = [f"Topic linked to {labels.get(c, mentor_criteria[_normalize(c)])}." for c in matched_criteria[:2]]
        reasons += [f"Says they can help with {label} (self-reported)." for label in matched_labels[:3]]
        if role_matched:
            reasons.append("Lists your target role among the roles they support.")
        if language_matched:
            reasons.append("Mentors in Arabic." if language == "ar" else "Mentors in English.")
        if style_matched and style is not None:
            reasons.append(STYLE_REASONS[style])

        order = (
            -len(matched_criteria), -len(matched_skills), -whole, -int(role_matched),
            -int(language_matched), -int(style_matched), mentor.display_name.casefold(), mentor.id,
        )
        rows.append((order, MatchResult(
            mentor=mentor, reasons=list(dict.fromkeys(reasons)),
            matched_keywords=matched_skills, matched_criterion_ids=matched_criteria,
        )))

    rows.sort(key=lambda row: row[0])
    return [result for _, result in _cover(rows, criteria + needs, limit)]


def _cover(rows: list[tuple[tuple, MatchResult]], terms: list[str], limit: int) -> list[tuple[tuple, MatchResult]]:
    """Pick up to ``limit`` rows so every requested term gets a mentor before any term gets a second.

    ``rows`` is already in rank order. Take the top row, then, for each term not yet covered
    (in request order), the best-ranked row that matches it; then fill by rank. The picks are
    returned in rank order, so the result is deterministic.
    """
    def covers(result: MatchResult) -> set[str]:
        return set(result.matched_criterion_ids) | set(result.matched_keywords)

    picked: list[int] = []
    covered: set[str] = set()

    def take(index: int) -> None:
        picked.append(index)
        covered.update(covers(rows[index][1]))

    if rows and limit > 0:
        take(0)
    for term in terms:
        if len(picked) >= limit:
            break
        if term in covered:
            continue
        index = next((i for i, (_, r) in enumerate(rows) if i not in picked and term in covers(r)), None)
        if index is not None:
            take(index)
    for index in range(len(rows)):
        if len(picked) >= limit:
            break
        if index not in picked:
            take(index)
    return [rows[i] for i in sorted(picked)]
