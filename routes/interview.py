"""Interview Gym endpoints: scenarios, one-answer analysis, demo fixtures.

Run the standalone demo app from the repository root:
    python -m uvicorn routes.interview:app --host 127.0.0.1 --port 8000

Or mount ``router`` in an existing backend. Nothing here persists user data:
the request is scored in memory and the transcript is returned in the response.
"""

import hashlib

from fastapi import APIRouter, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from models.evidence import EvidenceItem
from models.interview import (
    AnalyzeTurnRequest, AudioSignals, CompetencyResult, EvidenceStatus, FaceSignals,
    JudgeKind, ScenarioSessionView, ScenarioSpec, ScenarioSummary, TranscribeResponse, TurnReport,
)
from services.evidence_signing import SigningKeyError, ensure_signing_key, sign_evidence
from services.interview.delivery import build_delivery_profile
from services.interview.judge import judge_answer
from services.interview.report import build_turn_report
from services.interview.scenario import (
    ScenarioInvalid, ScenarioNotFound, list_scenarios, load_scenario,
    session_view,
)
from services.interview.transcribe import (
    MAX_UPLOAD_BYTES as _MAX_UPLOAD_BYTES, TranscribeError, transcribe, validate_upload,
)
from services.quote_check import quote_found, substantial, tidy


router = APIRouter()


@router.get("/api/interview/scenarios", response_model=list[ScenarioSummary])
async def get_scenarios() -> list[ScenarioSummary]:
    return list_scenarios()


@router.get("/api/interview/scenarios/{scenario_id}", response_model=ScenarioSessionView)
async def get_scenario(scenario_id: str) -> ScenarioSessionView:
    try:
        return session_view(load_scenario(scenario_id))
    except ScenarioNotFound:
        raise HTTPException(404, "Unknown scenario.") from None
    except ScenarioInvalid:
        raise HTTPException(500, "Scenario configuration is invalid.") from None


@router.get("/api/interview/demo/{kind}", response_model=AnalyzeTurnRequest)
async def get_demo_fixture(kind: str) -> AnalyzeTurnRequest:
    """Synthetic answer used when the microphone or venue network fails.

    It is clearly labelled demo content, not real candidate data. Exposing it
    keeps the stage fallback identical to the fixtures the tests exercise.
    """
    try:
        return get_demo_fallback(kind)
    except ValueError:
        raise HTTPException(404, "Unknown demo fixture.") from None


@router.post("/api/interview/transcribe", response_model=TranscribeResponse)
async def transcribe_answer(file: UploadFile = File(...)) -> TranscribeResponse:
    """Transcribe one recorded answer and return timings ready for ``/analyze``.

    This never fabricates a transcript: when speech-to-text is unavailable the
    request fails with a stable code so the UI can offer typed input or the demo
    fixture instead.
    """
    if file.content_type and not file.content_type.lower().startswith(("audio/", "video/", "application/octet-stream")):
        raise HTTPException(415, "Send an audio recording.")
    # Read at most one byte past the limit so an oversized upload is never held in full.
    data = await file.read(_MAX_UPLOAD_BYTES + 1)
    try:
        validate_upload(size=len(data), content_type=file.content_type)
        return await transcribe(
            data,
            filename=file.filename or "answer.webm",
            content_type=file.content_type or "audio/webm",
        )
    except TranscribeError as error:
        status = {
            "empty_audio": 422,
            "no_speech": 422,
            "too_large": 413,
            "unsupported_type": 415,
            "configuration_error": 503,
            "timeout": 504,
            "provider_error": 502,
        }.get(error.code, 502)
        raise HTTPException(status, str(error)) from None


@router.post("/api/interview/analyze", response_model=TurnReport)
async def analyze_turn(payload: AnalyzeTurnRequest) -> TurnReport:
    """Score one answer: deterministic delivery plus rubric-anchored content.

    Provider failure is not a request failure. ``judge`` states which path
    produced the bands, so a degraded answer is visible rather than hidden.
    """
    try:
        scenario = load_scenario(payload.scenarioId)
    except ScenarioNotFound:
        raise HTTPException(404, "Unknown scenario.") from None
    except ScenarioInvalid:
        raise HTTPException(500, "Scenario configuration is invalid.") from None

    try:
        scenario.question(payload.questionId)
    except KeyError:
        raise HTTPException(404, "Unknown question for this scenario.") from None

    delivery = build_delivery_profile(payload.transcript, payload.audio, payload.face)
    competencies, judge = await judge_answer(
        scenario, payload.questionId, payload.transcript,
    )
    report = build_turn_report(
        scenario=scenario,
        question_id=payload.questionId,
        transcript=payload.transcript,
        delivery=delivery,
        competencies=competencies,
        judge=judge,
        asked_language=payload.askedLanguage,
    )
    # Evidence comes from the judged content only; ``delivery`` is never passed in.
    evidence, status = interview_evidence(
        scenario=scenario, question_id=payload.questionId, transcript=payload.transcript,
        competencies=competencies, judge=judge,
    )
    return report.model_copy(update={"evidence": evidence, "evidenceStatus": status})


# --- Interview answer -> evidence (PROJECT_BRIEF.md "Trust layer contract") ----

# interview-evidence-v2 (2026-11-19): "mixed" answers also qualify, but only for the
# competencies the AI banded. v1 accepted only judge == "llm".
INTERVIEW_EVIDENCE_RULES = "interview-evidence-v2"
_MIN_EVIDENCE_BAND = 3


def interview_evidence(
    *,
    scenario: ScenarioSpec,
    question_id: str,
    transcript: str,
    competencies: list[CompetencyResult],
    judge: JudgeKind,
) -> tuple[list[EvidenceItem], EvidenceStatus]:
    """Turn content bands into signed ``recorded_answer`` items, by code only.

    Deliberately takes no delivery, audio or face input: those signals can never
    create evidence. Only competencies the AI banded against the anchors qualify:
    all of them when ``judge == "llm"``, only those with ``judgedBy == "llm"`` when
    ``judge == "mixed"``, none when ``judge == "heuristic"``. The keyword fallback
    is not an assessment of skill. Each item needs band >= 3 and a
    substantial quote found verbatim in the transcript. The trust level is set by
    ``sign_evidence`` from the source type (``demonstrated``), never by the AI.
    Items start unapproved; the learner approves them like any other item.
    """
    if judge == "llm":
        ai_banded = competencies
    elif judge == "mixed":
        ai_banded = [result for result in competencies if result.judgedBy == "llm"]
    else:
        return [], "not_eligible"
    question = scenario.question(question_id)
    candidates: list[EvidenceItem] = []
    for result in ai_banded:
        quote = tidy(result.evidenceQuote)
        if result.band < _MIN_EVIDENCE_BAND or not quote:
            continue
        if not (substantial(quote) and quote_found(quote, transcript)):
            continue
        digest = hashlib.sha256(
            f"{scenario.id}|{question.id}|{result.id}|{transcript}".encode("utf-8")
        ).hexdigest()[:16]
        candidates.append(EvidenceItem(
            id=f"interview-{digest}",
            claim=(f"{result.labelEn}: band {result.band} of 4 in BRIDGE interview practice "
                   f"({question.textEn})")[:1000],
            category="skill",
            sourceType="recorded_answer",
            sourceRef=f"interview:{scenario.id}/{question.id}/{result.id}"[:300],
            quote=quote[:2000],
            trustLevel="demonstrated",
            userApproved=False,
        ))
    if not candidates:
        return [], "not_eligible"
    try:
        ensure_signing_key()
    except SigningKeyError:
        # The practice report still works; only the evidence offer is withheld.
        return [], "unavailable"
    return [sign_evidence(item) for item in candidates], "proposed"


# --- Demo fixtures ---------------------------------------------------------
# LIVE-DEMO FALLBACK: if the microphone or the venue network fails, POST one of
# these to the SAME endpoint. They are clearly synthetic practice answers, not
# real candidate data and not claims about any real person.
#
# Print one from the repository root:
#   python -c 'from routes.interview import get_demo_fallback; print(get_demo_fallback("strong").model_dump_json())'

_WEAK_TRANSCRIPT = (
    "Um, I worked on a project with my team. It was, uh, good and we finished it. "
    "I learned a lot from the experience."
)

_STRONG_TRANSCRIPT = (
    "I led a four-person team building a clinic booking system for a local NGO in Cairo. "
    "I ran the interviews with the clinic staff myself, cut the booking steps from seven to three, "
    "and shipped it in six weeks. Missed appointments dropped by about thirty percent in the "
    "first month. I learned that the hard part was the handover, not the code, so I wrote a "
    "one-page guide and trained two staff members to run it without me. Because of that, the "
    "system was still in use three months later."
)

_ARABIC_TRANSCRIPT = (
    "اخترت هذا الدور لأنني بنيت مع فريقي نظام حجز مواعيد لعيادة محلية في القاهرة، "
    "وأدركت أن المشكلة الأساسية كانت في تنظيم البيانات وليس في الواجهة. هدفي أن أتعلم "
    "كيف تُبنى الأنظمة الخلفية في فريق حقيقي، وسأضيف إلى الفريق خبرتي في الحديث مع "
    "المستخدمين. تعلمت أن الخطة بدون قياس لا تتغير، ولذلك أقيس كل خطوة."
)


def get_demo_fallback(kind: str = "strong") -> AnalyzeTurnRequest:
    """Return a fresh synthetic request for manual demo bypass.

    ``kind`` is ``weak``, ``strong`` or ``arabic``. Timings are plausible and
    internally consistent; the spoken rate is roughly 95–105 wpm.
    """
    fixtures = {
        "weak": (18, 22_000, 30_000, [2_500, 1_800], "en", "project_you_led"),
        "strong": (85, 45_000, 52_000, [2_100, 1_500, 900], "en", "project_you_led"),
        "arabic": (43, 30_000, 36_000, [1_900, 1_200], "ar", "arabic_motivation"),
    }
    transcript = {"weak": _WEAK_TRANSCRIPT, "strong": _STRONG_TRANSCRIPT,
                  "arabic": _ARABIC_TRANSCRIPT}.get(kind)
    if transcript is None:
        raise ValueError("Demo kind must be 'weak', 'strong' or 'arabic'.")
    _words, speech_ms, total_ms, pauses, language, question_id = fixtures[kind]
    return AnalyzeTurnRequest(
        scenarioId="tech_intern_panel",
        questionId=question_id,
        transcript=transcript,
        audio=AudioSignals(
            totalDurationMs=total_ms,
            speechDurationMs=speech_ms,
            pauseDurationsMs=pauses,
            sttConfidence=0.92,
        ),
        face=FaceSignals(
            facePresentRatio=0.94,
            offCameraRatio=0.12 if kind == "strong" else 0.41,
        ),
        askedLanguage=language,
    )


# Keep a standalone app runnable for the demo while exporting the router for
# integration. Mirrors routes/analyze_readiness.py.
app = FastAPI(title="BRIDGE Interview Gym API", debug=False)
app.include_router(router)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _error: RequestValidationError) -> JSONResponse:
    # Never echo answer text or face aggregates back in a validation error.
    return JSONResponse(
        status_code=422,
        content={"detail": "Invalid interview request. Check the scenario, question, and signals."},
    )
