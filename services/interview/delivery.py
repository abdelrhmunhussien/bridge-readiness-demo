"""Pure delivery-signal math: no AI, clock, network, or hidden state.

Mirrors the discipline in ``services/scoring.py``: the numbers are reproducible
from the inputs and nothing outside the inputs is consulted.

What this module measures is *observable behaviour*, not internal state:
speaking rate, silence share, restart/filler density, and whether the head was
turned away from the camera. It deliberately does not infer confidence,
nervousness, honesty, or emotion. Those labels are unvalidated, culturally
loaded, and legally hazardous even in a practice product.

Known limits, stated rather than hidden:
- Filler lists are conservative and only cover English and Egyptian Arabic.
  Accent, dialect and code-switching will under- or over-count.
- Timing comes from the client. A clipped microphone can produce implausible
  rates; ``reliability`` flags that instead of silently scoring it.
- Speech rate is not a quality signal. Slow and deliberate is often better than
  fast. The report must present these as observations, never as a grade.
"""

from models.interview import AudioSignals, DeliveryProfile, FaceSignals
from services.scoring import _normalize


# Single tokens, matched after normalisation. Kept deliberately small: words like
# "actually", "like" and "right" are frequently meaningful, so they are excluded
# rather than inflating a candidate's filler count.
_FILLER_WORDS = frozenset({
    "um", "uh", "erm", "er", "ah", "hmm", "basically", "literally",
    "امم", "اا", "ااا", "يعني", "بص",
})

# Multi-token fillers, matched as token n-grams so they cannot overlap-count.
_FILLER_PHRASES: tuple[tuple[str, ...], ...] = (
    ("you", "know"),
    ("i", "mean"),
    ("sort", "of"),
    ("kind", "of"),
)

# Above this, timing data is almost certainly broken rather than the candidate
# speaking quickly. Human conversational maxima are far below it.
_IMPLAUSIBLE_WPM = 400.0
_MIN_WORDS_FOR_RELIABILITY = 5
_MIN_DURATION_MS_FOR_RELIABILITY = 3_000
_MIN_FACE_PRESENCE = 0.70
_MIN_STT_CONFIDENCE = 0.50


def tokens(text: str) -> list[str]:
    """Normalise to comparable word tokens, reusing the scorer's folding rules.

    ``_normalize`` casefolds, strips Arabic harakat/tatweel, folds alef/ya
    variants, and drops punctuation while preserving C++/C#-style tokens.
    """
    return _normalize(text).split()


def word_count(text: str) -> int:
    return len(tokens(text))


def count_fillers(text: str) -> int:
    """Count non-overlapping filler tokens and phrases in one pass."""
    words = tokens(text)
    count = 0
    index = 0
    while index < len(words):
        if words[index] in _FILLER_WORDS:
            count += 1
            index += 1
            continue
        phrase = next(
            (item for item in _FILLER_PHRASES if tuple(words[index:index + len(item)]) == item),
            None,
        )
        if phrase is not None:
            count += 1
            index += len(phrase)
        else:
            index += 1
    return count


def speech_rate_wpm(text: str, speech_duration_ms: int) -> float | None:
    """Words per minute over *speech* time only, so pauses do not deflate it."""
    if speech_duration_ms <= 0:
        return None
    return round(word_count(text) / (speech_duration_ms / 60_000.0), 1)


def pause_ratio(pause_durations_ms: list[int], total_duration_ms: int) -> float | None:
    """Share of the answer that was silence. Clamped to 0–1 and rounded to 3dp."""
    if total_duration_ms <= 0:
        return None
    ratio = sum(pause_durations_ms) / total_duration_ms
    return round(max(0.0, min(1.0, ratio)), 3)


def filler_rate(text: str) -> float:
    """Filler tokens per 100 words. Comparable across short and long answers."""
    words = word_count(text)
    if words == 0:
        return 0.0
    return round(100.0 * count_fillers(text) / words, 1)


def _reliability(
    *,
    words: int,
    total_duration_ms: int,
    wpm: float | None,
    face: FaceSignals | None,
    stt_confidence: float | None,
) -> str:
    # Order matters: "we cannot measure this" outranks "the capture was poor".
    if words < _MIN_WORDS_FOR_RELIABILITY or total_duration_ms < _MIN_DURATION_MS_FOR_RELIABILITY:
        return "insufficient_data"
    if wpm is not None and wpm > _IMPLAUSIBLE_WPM:
        return "low_quality_capture"
    if face is not None and face.facePresentRatio is not None and face.facePresentRatio < _MIN_FACE_PRESENCE:
        return "low_quality_capture"
    if stt_confidence is not None and stt_confidence < _MIN_STT_CONFIDENCE:
        return "low_quality_capture"
    return "ok"


def build_delivery_profile(
    transcript: str,
    audio: AudioSignals,
    face: FaceSignals | None = None,
) -> DeliveryProfile:
    """Assemble deterministic delivery observations for one answer.

    Face values are passed through only when the capture was good enough to
    trust; otherwise they are withheld (``None``) rather than reported as a bad
    score. Withholding is the honest failure mode.
    """
    words = word_count(transcript)
    wpm = speech_rate_wpm(transcript, audio.speechDurationMs)
    reliability = _reliability(
        words=words,
        total_duration_ms=audio.totalDurationMs,
        wpm=wpm,
        face=face,
        stt_confidence=audio.sttConfidence,
    )

    face_trustworthy = (
        reliability == "ok"
        and face is not None
        and face.facePresentRatio is not None
        and face.facePresentRatio >= _MIN_FACE_PRESENCE
    )

    return DeliveryProfile(
        speechRateWpm=wpm,
        pauseRatio=pause_ratio(audio.pauseDurationsMs, audio.totalDurationMs),
        longestPauseMs=max(audio.pauseDurationsMs, default=0),
        fillerRate=filler_rate(transcript),
        offCameraRatio=face.offCameraRatio if face_trustworthy else None,
        blinkRatePerMin=face.blinkRatePerMin if face_trustworthy else None,
        reliability=reliability,
    )
