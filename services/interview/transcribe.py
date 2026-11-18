"""Speech-to-text for one answer, with timings derived on the server.

The browser sends an audio blob; the provider returns text and segments. Pause
and speech durations are derived here, not trusted from the client, so the
delivery numbers in the report come from a single testable function.

Known limit: Whisper-style segments absorb some leading and trailing silence, so
server-derived pauses under-count real hesitation. The client may send its own
VAD timings to ``/api/interview/analyze`` instead; this endpoint provides a
conservative floor and a transcript that is safe to display.

Nothing is persisted and no audio or transcript is logged.
"""

import asyncio
import os

from openai import APIError, APITimeoutError, AsyncOpenAI

from models.interview import AudioSignals, TranscribeResponse, TranscriptSegment
from services.ai_provider import (
    ProviderConfigurationError, create_ai_client, get_ai_provider_config,
)


_TIMEOUT_SECONDS = 30.0  # AGENTS.md: 30 s deadlines inside the 65 s proxy limit
MAX_UPLOAD_BYTES = _MAX_BYTES = 25 * 1024 * 1024  # Whisper's documented upload ceiling.
_MIN_PAUSE_MS = 250
_ACCEPTED_TYPES = (
    "audio/webm", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mpeg",
    "audio/mp4", "audio/m4a", "video/webm", "application/octet-stream",
)


class TranscribeError(ValueError):
    """Sanitised error with a stable code for the route to map."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _default_model(provider: str) -> str:
    # Groq exposes whisper-large-v3-turbo; OpenAI exposes whisper-1. Both return
    # verbose_json with segments through the OpenAI-compatible SDK.
    return "whisper-large-v3-turbo" if provider == "groq" else "whisper-1"


def derive_timings(segments: list[tuple[float, float]]) -> tuple[int, int, list[int]]:
    """Return (total_ms, speech_ms, pause_durations_ms) from segment seconds.

    Pure and order-tolerant. Gaps shorter than ``_MIN_PAUSE_MS`` are treated as
    natural word spacing rather than hesitation, so a normal answer does not
    accumulate dozens of 80 ms "pauses".
    """
    ordered = sorted((max(0.0, start), max(0.0, end)) for start, end in segments)
    if not ordered:
        return 0, 0, []

    total_ms = round(max(end for _start, end in ordered) * 1000)
    speech_ms = round(sum(max(0.0, end - start) for start, end in ordered) * 1000)
    pauses: list[int] = []
    for (_prev_start, prev_end), (next_start, _next_end) in zip(ordered, ordered[1:]):
        gap_ms = round((next_start - prev_end) * 1000)
        if gap_ms >= _MIN_PAUSE_MS:
            pauses.append(gap_ms)
    return total_ms, min(speech_ms, total_ms), pauses


async def transcribe(
    audio: bytes,
    *,
    filename: str = "answer.webm",
    content_type: str = "audio/webm",
    client: AsyncOpenAI | None = None,
    model: str | None = None,
) -> TranscribeResponse:
    """Transcribe one answer and derive timings.

    Raises ``TranscribeError`` with a code the route can map to a public status.
    The caller must have already validated size and content type.
    """
    if not audio:
        raise TranscribeError("empty_audio", "The recording is empty.")

    owns_client = client is None
    try:
        config = get_ai_provider_config(require_api_key=owns_client)
        selected_model = (model or os.getenv("TRANSCRIBE_MODEL") or _default_model(config.name)).strip()
        if not selected_model:
            raise ProviderConfigurationError("Configure a transcription model.")
        if client is None:
            client = create_ai_client(config)
    except ProviderConfigurationError:
        raise TranscribeError(
            "configuration_error",
            "Speech-to-text is not configured. Type the answer or use a demo fixture.",
        ) from None

    try:
        response = await asyncio.wait_for(
            client.with_options(timeout=_TIMEOUT_SECONDS, max_retries=0).audio.transcriptions.create(
                model=selected_model,
                file=(filename, audio, content_type),
                response_format="verbose_json",
            ),
            timeout=_TIMEOUT_SECONDS,
        )
    except (asyncio.TimeoutError, APITimeoutError):
        raise TranscribeError("timeout", "Transcription timed out. Try a shorter answer.") from None
    except APIError:
        raise TranscribeError(
            "provider_error", "Transcription is temporarily unavailable."
        ) from None
    finally:
        if owns_client:
            await client.close()

    transcript = (getattr(response, "text", "") or "").strip()
    if not transcript:
        raise TranscribeError("no_speech", "No speech was detected in the recording.")

    raw_segments = getattr(response, "segments", None) or []
    pairs: list[tuple[float, float]] = []
    segments: list[TranscriptSegment] = []
    for index, segment in enumerate(raw_segments):
        start = float(getattr(segment, "start", 0.0) or 0.0)
        end = float(getattr(segment, "end", start) or start)
        text = (getattr(segment, "text", "") or "").strip()
        pairs.append((start, end))
        segments.append(
            TranscriptSegment(
                index=index,
                startMs=round(start * 1000),
                endMs=round(max(start, end) * 1000),
                text=text,
            )
        )

    total_ms, speech_ms, pauses = derive_timings(pairs)
    if total_ms == 0:
        # Minimal compatibility for providers that return duration but no segments.
        duration_s = float(getattr(response, "duration", 0.0) or 0.0)
        total_ms = round(max(0.0, duration_s) * 1000)
        speech_ms = total_ms

    return TranscribeResponse(
        transcript=transcript,
        language=getattr(response, "language", None),
        durationMs=total_ms,
        segments=segments,
        audio=AudioSignals(
            totalDurationMs=total_ms,
            speechDurationMs=speech_ms,
            pauseDurationsMs=pauses,
            # Whisper does not report a calibrated confidence. Leave it absent
            # rather than inventing a number the reliability gate would trust.
            sttConfidence=None,
        ),
    )


def validate_upload(*, size: int, content_type: str | None) -> None:
    """Reject oversized or clearly unsupported uploads before any provider call."""
    if size <= 0:
        raise TranscribeError("empty_audio", "The recording is empty.")
    if size > _MAX_BYTES:
        raise TranscribeError("too_large", "Recordings must be 25 MB or smaller.")
    base = (content_type or "").split(";")[0].strip().lower()
    if base and base not in _ACCEPTED_TYPES:
        raise TranscribeError("unsupported_type", "Send a webm, wav, mp3, m4a or ogg recording.")
