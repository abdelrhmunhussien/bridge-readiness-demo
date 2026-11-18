"""Assemble a single-answer report from judged content and measured delivery.

This module only arranges already-computed values. It never calls a model and
never changes a band, so the report is reproducible from the judge output plus
``services/interview/delivery.py``.

Content and delivery stay separate in the response. ``readinessEvidence`` is one
short deterministic line intended for the readiness screen; it summarises, it
does not re-score.
"""

import unicodedata

from models.interview import (
    CompetencyResult, DeliveryProfile, JudgeKind, Language, NextDrill,
    ScenarioSpec, TurnReport,
)


def detect_language(transcript: str) -> Language:
    """Script-based hint, not a language classifier.

    Code-switching is normal in Egyptian speech, so a text containing both
    scripts is reported as ``mixed`` rather than forced into one bucket.
    """
    arabic = sum(
        1 for char in transcript
        if char.isalpha() and "ARABIC" in unicodedata.name(char, "")
    )
    latin = sum(1 for char in transcript if char.isascii() and char.isalpha())
    total = arabic + latin
    if total == 0:
        return "en"
    if arabic == 0:
        return "en"
    if latin == 0:
        return "ar"
    share = arabic / total
    if 0.15 <= share <= 0.85:
        return "mixed"
    return "ar" if share > 0.85 else "en"


def _weighted_band(scenario: ScenarioSpec, results: list[CompetencyResult]) -> float:
    weights = {item.id: item.weight for item in scenario.competencies}
    denominator = sum(weights.get(item.id, 0.0) for item in results)
    if denominator <= 0:
        return 1.0
    total = sum(item.band * weights.get(item.id, 0.0) for item in results)
    # Weights are renormalised over the assessed subset: a question cannot be
    # penalised for competencies it never intended to probe.
    return round(total / denominator, 2)


def _next_drill(scenario: ScenarioSpec, results: list[CompetencyResult]) -> NextDrill:
    order = {item.id: index for index, item in enumerate(scenario.competencies)}
    weights = {item.id: item.weight for item in scenario.competencies}
    worst = min(
        results,
        key=lambda item: (item.band, -weights.get(item.id, 0.0), order.get(item.id, 0)),
    )
    competency = scenario.competency(worst.id)
    return NextDrill(
        competencyId=competency.id,
        labelEn=competency.labelEn,
        labelAr=competency.labelAr,
        instructionEn=competency.drillEn,
        instructionAr=competency.drillAr,
    )


def _delivery_parts(delivery: DeliveryProfile, arabic: bool) -> list[str]:
    parts: list[str] = []
    if delivery.speechRateWpm is not None:
        parts.append(
            f"{delivery.speechRateWpm:.0f} كلمة/دقيقة" if arabic
            else f"{delivery.speechRateWpm:.0f} wpm"
        )
    if delivery.fillerRate is not None:
        parts.append(
            f"{delivery.fillerRate:.1f} حشو لكل 100 كلمة" if arabic
            else f"{delivery.fillerRate:.1f} fillers per 100 words"
        )
    if delivery.offCameraRatio is not None:
        parts.append(
            f"{round(delivery.offCameraRatio * 100)}% خارج الكادر" if arabic
            else f"{round(delivery.offCameraRatio * 100)}% off-camera"
        )
    return parts


def _readiness_evidence(
    overall: float,
    results: list[CompetencyResult],
    delivery: DeliveryProfile,
    language: Language,
) -> str:
    arabic = language in {"ar", "mixed"}
    parts = _delivery_parts(delivery, arabic)
    if delivery.reliability != "ok" or not parts:
        # Withholding is the honest outcome when the capture could not support a
        # reading. This never becomes a zero or a penalty.
        if arabic:
            return f"التقييم {overall:.1f} من 4 عبر {len(results)} مهارات. قراءة الأداء غير متاحة لجودة التسجيل."
        return (
            f"Band {overall:.1f}/4 across {len(results)} competencies. "
            "Delivery reading withheld because capture quality was insufficient."
        )

    if arabic:
        return (
            f"التقييم {overall:.1f} من 4 عبر {len(results)} مهارات. "
            f"الأداء: {'، '.join(parts)}."
        )
    return (
        f"Band {overall:.1f}/4 across {len(results)} competencies. "
        f"Delivery: {', '.join(parts)}."
    )


def build_turn_report(
    *,
    scenario: ScenarioSpec,
    question_id: str,
    transcript: str,
    delivery: DeliveryProfile,
    competencies: list[CompetencyResult],
    judge: JudgeKind,
    asked_language: str | None = None,
) -> TurnReport:
    """Combine judged bands with measured delivery into the public report shape."""
    if not competencies:
        raise ValueError("A report needs at least one judged competency.")

    question = scenario.question(question_id)
    language = detect_language(transcript)
    shown = asked_language or ("ar" if scenario.language == "ar" else "en")
    question_text = question.textAr if shown == "ar" else question.textEn
    overall = _weighted_band(scenario, competencies)

    return TurnReport(
        scenarioId=scenario.id,
        questionId=question.id,
        questionText=question_text,
        transcript=transcript,
        language=language,
        judge=judge,
        overallBand=overall,
        competencies=competencies,
        delivery=delivery,
        nextDrill=_next_drill(scenario, competencies),
        readinessEvidence=_readiness_evidence(overall, competencies, delivery, language),
    )
