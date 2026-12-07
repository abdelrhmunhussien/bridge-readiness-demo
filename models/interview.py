"""Pydantic v2 contracts for the Interview Gym MVP.

Public field names are camelCase to match the frontend, like ``models/schemas.py``.

Nothing in this module computes a score. Content bands come from
``services/interview/judge.py``; delivery signals come from
``services/interview/delivery.py``. Keeping the contracts declarative means the
demo route can validate a request before any provider call happens.

Design boundaries that must not drift:
- Content and delivery are separate axes and are never summed into one number.
- There is no emotion, confidence, nervousness, or hireability field. Adding one
  is a product and fairness regression, not a feature.
- ``evidenceQuote`` must be a verbatim substring of ``transcript``. The judge
  validates this so a band can never cite words the candidate did not say.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from models.evidence import EvidenceItem


Band = Annotated[int, Field(ge=1, le=4)]
Ratio = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
NonNegativeFloat = Annotated[float, Field(ge=0, allow_inf_nan=False)]
NonNegativeInt = Annotated[int, Field(ge=0)]

Language = Literal["ar", "en", "mixed"]
Reliability = Literal["ok", "low_quality_capture", "insufficient_data"]
JudgeKind = Literal["llm", "heuristic", "mixed"]
EvidenceStatus = Literal["proposed", "not_eligible", "unavailable"]


def _require_text(value: str) -> str:
    if not value.strip():
        raise ValueError("Text must not be blank.")
    return value


class CompetencySpec(BaseModel):
    """One scored dimension, with four anchored bands and a practice drill."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9_]+$")
    labelEn: str
    labelAr: str
    weight: Annotated[float, Field(gt=0, le=1, allow_inf_nan=False)]
    bands: dict[Band, str]
    # Language-specific evidence markers used by the deterministic fallback judge.
    # They are coverage hints, not proof that an answer is good. The LLM judge
    # receives them as rubric context but is not required to match them literally.
    requiredEvidence: list[str] = Field(default_factory=list)
    requiredEvidenceAr: list[str] = Field(default_factory=list)
    # Clarity/structure is observable in any answer, so it is scored even when a
    # question targets other competencies. Everything else is question-specific.
    alwaysAssessed: bool = False
    drillEn: str
    drillAr: str

    @field_validator("labelEn", "labelAr", "drillEn", "drillAr")
    @classmethod
    def non_blank(cls, value: str) -> str:
        return _require_text(value)

    @model_validator(mode="after")
    def complete_bands(self) -> "CompetencySpec":
        # All four anchor texts are mandatory. A missing anchor is what makes a
        # rubric untestable: the judge has nothing to compare against.
        if set(self.bands) != {1, 2, 3, 4}:
            raise ValueError("Every competency needs bands 1, 2, 3 and 4.")
        if any(not anchor.strip() for anchor in self.bands.values()):
            raise ValueError("Band anchors must not be blank.")
        return self

    def band_anchor(self, band: int) -> str:
        return self.bands[band]


class QuestionSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9_]+$")
    textEn: str
    textAr: str
    targetCompetencies: list[str]

    @field_validator("textEn", "textAr")
    @classmethod
    def non_blank(cls, value: str) -> str:
        return _require_text(value)


class PersonaSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: str
    tone: str
    patience: Literal["low", "medium", "high"]

    @field_validator("role", "tone")
    @classmethod
    def non_blank(cls, value: str) -> str:
        return _require_text(value)


class TimeBudget(BaseModel):
    model_config = ConfigDict(extra="forbid")

    totalS: Annotated[int, Field(gt=0)]
    perAnswerS: Annotated[int, Field(gt=0)]


class ScenarioSpec(BaseModel):
    """A simulated interview: persona, rubric, questions and drill library."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9_]+$")
    titleEn: str
    titleAr: str
    language: Language
    persona: PersonaSpec
    targetRole: str
    seniority: Literal["entry", "mid", "senior", "not_specified"]
    pressure: Literal["supportive", "neutral", "challenging", "hostile"]
    competencies: list[CompetencySpec]
    questions: list[QuestionSpec]
    probes: dict[str, list[str]] = Field(default_factory=dict)
    budget: TimeBudget

    @model_validator(mode="after")
    def coherent_scenario(self) -> "ScenarioSpec":
        competency_ids = [item.id for item in self.competencies]
        if len(competency_ids) != len(set(competency_ids)):
            raise ValueError("Competency ids must be unique.")
        if not self.competencies or not self.questions:
            raise ValueError("A scenario needs at least one competency and one question.")
        # Weights are relative, but they should total 1 so the displayed
        # overall band is readable without hidden renormalisation.
        if abs(sum(item.weight for item in self.competencies) - 1.0) > 0.01:
            raise ValueError("Competency weights must sum to 1.0.")
        known = set(competency_ids)
        for question in self.questions:
            if not question.targetCompetencies:
                raise ValueError(f"Question {question.id} targets no competency.")
            unknown = set(question.targetCompetencies) - known
            if unknown:
                raise ValueError(f"Question {question.id} targets unknown competencies: {sorted(unknown)}")
        return self

    def competency(self, competency_id: str) -> CompetencySpec:
        for item in self.competencies:
            if item.id == competency_id:
                return item
        raise KeyError(competency_id)

    def question(self, question_id: str) -> QuestionSpec:
        for item in self.questions:
            if item.id == question_id:
                return item
        raise KeyError(question_id)


class AudioSignals(BaseModel):
    """Timing data measured on the client, in milliseconds.

    The client measures what it can observe directly (recording duration, speech
    segments, silences). The server derives rates from these numbers so a rate is
    reproducible and unit-testable. ``sttConfidence`` is optional because not
    every speech provider reports one; absence is not evidence of poor speech.
    """

    model_config = ConfigDict(extra="forbid")

    totalDurationMs: NonNegativeInt
    speechDurationMs: NonNegativeInt
    pauseDurationsMs: list[NonNegativeInt] = Field(default_factory=list)
    sttConfidence: Ratio | None = None

    @model_validator(mode="after")
    def durations_are_consistent(self) -> "AudioSignals":
        if self.speechDurationMs > self.totalDurationMs:
            raise ValueError("speechDurationMs cannot exceed totalDurationMs.")
        if sum(self.pauseDurationsMs) > self.totalDurationMs:
            raise ValueError("Pause durations cannot exceed totalDurationMs.")
        return self


class FaceSignals(BaseModel):
    """Aggregates computed on-device. Raw frames never leave the browser.

    These are observations, not inferences. ``offCameraRatio`` says the head was
    turned away; it does not claim distraction or dishonesty. Anything not
    measurable is ``None`` rather than a guessed value. There are deliberately no
    smile, blink, gaze or expression fields (AGENTS.md: no face, expression or
    emotion analysis); extra fields are rejected.
    """

    model_config = ConfigDict(extra="forbid")

    facePresentRatio: Ratio | None = None
    offCameraRatio: Ratio | None = None


class AnalyzeTurnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scenarioId: str
    questionId: str
    transcript: str
    audio: AudioSignals
    face: FaceSignals | None = None
    # Which language variant of the question the candidate actually saw. The
    # report echoes that variant so the card matches the screen.
    askedLanguage: Literal["ar", "en"] | None = None

    @field_validator("transcript")
    @classmethod
    def transcript_present(cls, value: str) -> str:
        # An empty answer is a valid practice outcome, but it is handled by the
        # caller as a skip rather than scored. Reject it here to keep bands honest.
        return _require_text(value)


class DeliveryProfile(BaseModel):
    """Deterministic observations about how the answer was delivered."""

    speechRateWpm: float | None = None
    pauseRatio: float | None = None
    longestPauseMs: int | None = None
    fillerRate: float | None = None
    offCameraRatio: float | None = None
    reliability: Reliability


class CompetencyResult(BaseModel):
    id: str
    labelEn: str
    labelAr: str
    band: Band
    evidenceQuote: str
    why: str
    # Which judge banded this competency: "llm" (the AI, against the anchors, quote
    # checked) or "heuristic" (keyword fallback). Decides interview-evidence-v2
    # eligibility in a "mixed" answer; never changes a band or the report.
    judgedBy: Literal["llm", "heuristic"] = "heuristic"


class NextDrill(BaseModel):
    competencyId: str
    labelEn: str
    labelAr: str
    instructionEn: str
    instructionAr: str


class TurnReport(BaseModel):
    scenarioId: str
    questionId: str
    questionText: str
    transcript: str
    language: Language
    judge: JudgeKind
    overallBand: Annotated[float, Field(ge=1, le=4, allow_inf_nan=False)]
    competencies: list[CompetencyResult]
    delivery: DeliveryProfile
    nextDrill: NextDrill
    readinessEvidence: str
    # Signed `recorded_answer` items (trust level `demonstrated`), proposed for the
    # learner's approval. Built by code from content bands only, never from delivery
    # (PROJECT_BRIEF.md "Trust layer contract", interview-evidence-v2).
    evidence: list[EvidenceItem] = Field(default_factory=list)
    evidenceStatus: EvidenceStatus = "not_eligible"


class TranscriptSegment(BaseModel):
    index: int
    startMs: NonNegativeInt
    endMs: NonNegativeInt
    text: str


class TranscribeResponse(BaseModel):
    """Transcript plus the timings the analyze endpoint expects.

    ``audio`` is shaped as ``AudioSignals`` so the browser can forward it
    unchanged, or replace it with its own finer-grained VAD measurement.
    """

    transcript: str
    language: str | None = None
    durationMs: NonNegativeInt
    segments: list[TranscriptSegment] = Field(default_factory=list)
    audio: AudioSignals


class ScenarioSummary(BaseModel):
    """List item for the scenario picker; never includes the rubric."""

    id: str
    titleEn: str
    titleAr: str
    language: Language
    targetRole: str
    seniority: Literal["entry", "mid", "senior", "not_specified"]
    pressure: Literal["supportive", "neutral", "challenging", "hostile"]
    questionCount: int
    competencyCount: int


class CompetencyView(BaseModel):
    """Competency identity without band anchors or drills.

    The rubric is deliberately not sent to the browser: a candidate who can read
    the anchors can practise the rubric instead of the interview, which destroys
    the signal the product exists to measure.
    """

    id: str
    labelEn: str
    labelAr: str


class QuestionView(BaseModel):
    id: str
    textEn: str
    textAr: str
    targetCompetencies: list[str]


class ScenarioSessionView(BaseModel):
    """Everything the interview room needs to run, and nothing it does not."""

    id: str
    titleEn: str
    titleAr: str
    language: Language
    persona: PersonaSpec
    targetRole: str
    seniority: Literal["entry", "mid", "senior", "not_specified"]
    pressure: Literal["supportive", "neutral", "challenging", "hostile"]
    budget: TimeBudget
    competencies: list[CompetencyView]
    questions: list[QuestionView]

