"""Run from the repo root: python -m unittest discover -s tests -v.

Synthetic fixtures and a mocked provider only; no API key and no paid calls.
"""

import asyncio
import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

import routes.interview as interview_route
from models.interview import (
    AudioSignals, CompetencyResult, FaceSignals, TranscribeResponse,
)
from routes.interview import app, get_demo_fallback
from services import usage
from services.ai_provider import ProviderConfigurationError
from services.interview import delivery, judge
from services.interview import transcribe as transcribe_mod
from services.interview.report import build_turn_report, detect_language
from services.interview.scenario import (
    ScenarioNotFound, assessed_competencies, list_scenarios, load_scenario,
    session_view,
)


class _FakeTranscriptions:
    def __init__(self, response):
        self._response = response
        self.calls: list[dict] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        return self._response


class _FakeClient:
    """Minimal stand-in for AsyncOpenAI; records the transcription call."""

    def __init__(self):
        self._segments = [
            SimpleNamespace(start=0.0, end=1.2, text=" I led"),
            SimpleNamespace(start=1.3, end=3.0, text=" a team"),
            SimpleNamespace(start=3.8, end=5.0, text=" of four."),
        ]
        self._response = SimpleNamespace(
            text=" I led a team of four. ",
            language="english",
            duration=5.0,
            segments=self._segments,
        )
        self.transcriptions = _FakeTranscriptions(self._response)
        self.audio = SimpleNamespace(transcriptions=self.transcriptions)

    def with_options(self, **_kwargs):
        return self

    async def close(self):
        pass


class DeliveryTests(unittest.TestCase):
    def test_word_count_folds_arabic_diacritics(self):
        self.assertEqual(delivery.word_count("أَنَا أَدْرُسُ"), 2)

    def test_speech_rate_uses_speech_time_only(self):
        # Six words in six seconds of speech is 60 wpm, regardless of pauses.
        self.assertEqual(delivery.speech_rate_wpm("one two three four five six", 6_000), 60.0)
        self.assertIsNone(delivery.speech_rate_wpm("one", 0))

    def test_fillers_count_in_both_languages(self):
        self.assertEqual(delivery.count_fillers("um I mean this is, uh, fine"), 3)
        self.assertEqual(delivery.count_fillers("يعني بص امم هذا جيد"), 3)

    def test_pause_ratio_is_clamped(self):
        self.assertEqual(delivery.pause_ratio([1_000, 500], 3_000), 0.5)
        self.assertEqual(delivery.pause_ratio([9_000], 3_000), 1.0)

    def test_short_answer_is_insufficient_not_zero(self):
        profile = delivery.build_delivery_profile(
            "hello there friend",
            AudioSignals(totalDurationMs=2_000, speechDurationMs=1_500),
        )
        self.assertEqual(profile.reliability, "insufficient_data")

    def test_poor_face_capture_withholds_the_reading(self):
        transcript = get_demo_fallback("strong").transcript
        profile = delivery.build_delivery_profile(
            transcript,
            AudioSignals(totalDurationMs=52_000, speechDurationMs=45_000,
                         pauseDurationsMs=[2_100], sttConfidence=0.92),
            FaceSignals(facePresentRatio=0.40, offCameraRatio=0.90),
        )
        self.assertEqual(profile.reliability, "low_quality_capture")
        # A bad camera must not become a bad score.
        self.assertIsNone(profile.offCameraRatio)


class JudgeTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_scenario("tech_intern_panel")

    def test_every_heuristic_quote_exists_in_the_transcript(self):
        for kind in ("weak", "strong", "arabic"):
            request = get_demo_fallback(kind)
            results = judge.heuristic_judge(
                self.scenario, request.questionId, request.transcript,
            )
            self.assertTrue(results)
            for result in results:
                self.assertTrue(
                    judge.quote_in_transcript(result.evidenceQuote, request.transcript),
                    f"{kind}/{result.id} quote is not a verbatim substring",
                )

    def test_quote_validation_collapses_whitespace_but_not_words(self):
        self.assertTrue(judge.quote_in_transcript("I  led", "I led a team"))
        self.assertFalse(judge.quote_in_transcript("I directed", "I led a team"))

    def test_always_assessed_competency_is_included(self):
        ids = [item.id for item in assessed_competencies(self.scenario, "project_you_led")]
        self.assertIn("evidence_specificity", ids)
        self.assertIn("english_fluency", ids)
        self.assertNotIn("motivation_fit", ids)


class ScenarioTests(unittest.TestCase):
    def test_every_bundled_scenario_validates(self):
        summaries = list_scenarios()
        self.assertTrue(summaries)
        for summary in summaries:
            self.assertEqual(load_scenario(summary.id).id, summary.id)

    def test_ids_cannot_escape_the_scenario_directory(self):
        for bad in ("../schemas", "..%2f..%2fetc%2fpasswd", "", "TECH"):
            with self.assertRaises(ScenarioNotFound):
                load_scenario(bad)

    def test_session_view_never_ships_the_rubric(self):
        payload = json.dumps(session_view(load_scenario("tech_intern_panel")).model_dump())
        # Anchors and drills are what a candidate could game; the browser must not see them.
        self.assertNotIn("bands", payload)
        self.assertNotIn("drillEn", payload)
        self.assertNotIn("requiredEvidence", payload)


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.scenario = load_scenario("tech_intern_panel")

    def test_language_detection_handles_code_switching(self):
        self.assertEqual(detect_language("I led a team"), "en")
        self.assertEqual(detect_language("أنا قدت فريق"), "ar")
        self.assertEqual(detect_language("I led فريق"), "mixed")

    def test_next_drill_targets_the_weakest_assessed_competency(self):
        results = [
            CompetencyResult(id="evidence_specificity", labelEn="Evidence",
                             labelAr="الأدلة", band=4, evidenceQuote="x", why="y"),
            CompetencyResult(id="english_fluency", labelEn="Clarity",
                             labelAr="الوضوح", band=2, evidenceQuote="x", why="y"),
        ]
        report = build_turn_report(
            scenario=self.scenario, question_id="project_you_led",
            transcript="I led a team and shipped it.",
            delivery=delivery.build_delivery_profile(
                "I led a team and shipped it in six weeks.",
                AudioSignals(totalDurationMs=20_000, speechDurationMs=16_000,
                             pauseDurationsMs=[1_000]),
            ),
            competencies=results, judge="heuristic",
        )
        self.assertEqual(report.nextDrill.competencyId, "english_fluency")
        self.assertEqual(report.overallBand, 3.33)  # (4*0.30 + 2*0.15) / (0.30 + 0.15)
        self.assertIn("3.3", report.readinessEvidence)

    def test_withheld_delivery_is_stated_not_scored(self):
        report = build_turn_report(
            scenario=self.scenario, question_id="project_you_led",
            transcript="I led a team and shipped it.",
            delivery=delivery.build_delivery_profile(
                "I led a team and shipped it.",
                AudioSignals(totalDurationMs=1_000, speechDurationMs=800),
            ),
            competencies=[CompetencyResult(
                id="evidence_specificity", labelEn="Evidence", labelAr="الأدلة",
                band=3, evidenceQuote="I led a team", why="ok",
            )],
            judge="heuristic",
        )
        self.assertEqual(report.delivery.reliability, "insufficient_data")
        self.assertIn("withheld", report.readinessEvidence)


class TranscribeTests(unittest.TestCase):
    def test_derive_timings_ignores_word_spacing(self):
        # A 100 ms gap is normal spacing; the 800 ms gap is a pause.
        total, speech, pauses = transcribe_mod.derive_timings(
            [(0.0, 1.2), (1.3, 3.0), (3.8, 5.0)]
        )
        self.assertEqual(total, 5000)
        self.assertEqual(speech, 4100)
        self.assertEqual(pauses, [800])

    def test_derive_timings_survives_empty_and_unordered_input(self):
        self.assertEqual(transcribe_mod.derive_timings([]), (0, 0, []))
        self.assertEqual(transcribe_mod.derive_timings([(-1.0, 2.0)]), (2000, 2000, []))

    def test_transcription_returns_analyze_ready_audio(self):
        fake = _FakeClient()
        result = asyncio.run(transcribe_mod.transcribe(b"audio-bytes", client=fake))
        self.assertEqual(result.transcript, "I led a team of four.")
        self.assertEqual(result.durationMs, 5000)
        self.assertEqual(result.audio.speechDurationMs, 4100)
        self.assertEqual(result.audio.pauseDurationsMs, [800])
        # Whisper reports no calibrated confidence; do not invent one.
        self.assertIsNone(result.audio.sttConfidence)

    def test_upload_validation(self):
        with self.assertRaises(transcribe_mod.TranscribeError):
            transcribe_mod.validate_upload(size=0, content_type="audio/webm")
        with self.assertRaises(transcribe_mod.TranscribeError):
            transcribe_mod.validate_upload(size=26 * 1024 * 1024, content_type="audio/webm")
        with self.assertRaises(transcribe_mod.TranscribeError):
            transcribe_mod.validate_upload(size=10, content_type="text/plain")


class RouteTests(unittest.TestCase):
    def setUp(self):
        # Fresh rate-limit counters per test (limits are tested in test_usage.py).
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def _analyze(self, kind: str):
        payload = get_demo_fallback(kind).model_dump(mode="json")
        # Force the offline path so CI never touches the network.
        with patch.object(
            judge, "get_ai_provider_config",
            side_effect=ProviderConfigurationError("not configured"),
        ):
            return self.client.post("/api/interview/analyze", json=payload)

    def test_offline_analysis_returns_the_full_report(self):
        response = self._analyze("strong")
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["judge"], "heuristic")
        self.assertEqual(body["scenarioId"], "tech_intern_panel")
        self.assertEqual(set(body["delivery"]), {
            "speechRateWpm", "pauseRatio", "longestPauseMs", "fillerRate",
            "offCameraRatio", "reliability",
        })
        self.assertTrue(body["nextDrill"]["instructionEn"])
        # No affect inference may leak into the contract.
        serialized = json.dumps(body).lower()
        for forbidden in ("confidence", "nervous", "emotion", "hireability"):
            self.assertNotIn(forbidden, serialized)

    def test_strong_answer_outranks_weak_answer(self):
        strong = self._analyze("strong").json()["overallBand"]
        weak = self._analyze("weak").json()["overallBand"]
        self.assertGreater(strong, weak)

    def test_english_and_arabic_both_report(self):
        for kind, language in (("strong", "en"), ("arabic", "ar")):
            body = self._analyze(kind).json()
            self.assertEqual(body["language"], language)
            self.assertTrue(body["transcript"])

    def test_unknown_scenario_and_question_are_404(self):
        payload = get_demo_fallback("strong").model_dump(mode="json")
        bad_scenario = dict(payload, scenarioId="does_not_exist")
        bad_question = dict(payload, questionId="does_not_exist")
        self.assertEqual(self.client.post("/api/interview/analyze", json=bad_scenario).status_code, 404)
        self.assertEqual(self.client.post("/api/interview/analyze", json=bad_question).status_code, 404)

    def test_validation_errors_do_not_echo_answer_text(self):
        payload = get_demo_fallback("strong").model_dump(mode="json")
        payload["audio"]["speechDurationMs"] = payload["audio"]["totalDurationMs"] + 1
        response = self.client.post("/api/interview/analyze", json=payload)
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(payload["transcript"][:20], response.text)

    def test_scenario_endpoint_hides_the_rubric(self):
        response = self.client.get("/api/interview/scenarios/tech_intern_panel")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotIn("bands", response.text)
        self.assertEqual(response.json()["questions"][0]["id"], "why_this_role")

    def test_demo_fixtures_are_served_for_the_stage_fallback(self):
        for kind in ("weak", "strong", "arabic"):
            response = self.client.get(f"/api/interview/demo/{kind}")
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["scenarioId"], "tech_intern_panel")
        self.assertEqual(
            self.client.get("/api/interview/demo/unknown").status_code, 404,
        )

    def test_transcribe_returns_analyze_ready_payload(self):
        payload = TranscribeResponse(
            transcript="I led a team of four.",
            language="english",
            durationMs=5_000,
            segments=[],
            audio=AudioSignals(
                totalDurationMs=5_000, speechDurationMs=3_900,
                pauseDurationsMs=[800],
            ),
        )
        with patch.object(
            interview_route, "transcribe", AsyncMock(return_value=payload),
        ) as fake:
            response = self.client.post(
                "/api/interview/transcribe",
                files={"file": ("answer.webm", b"audio-bytes", "audio/webm")},
            )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["transcript"], "I led a team of four.")
        # The payload can be forwarded straight into /analyze.
        self.assertEqual(body["audio"]["pauseDurationsMs"], [800])
        self.assertEqual(fake.await_args.kwargs["content_type"], "audio/webm")

    def test_transcribe_unavailable_is_503_with_a_usable_code(self):
        with patch.object(
            interview_route, "transcribe",
            AsyncMock(side_effect=transcribe_mod.TranscribeError(
                "configuration_error", "Speech-to-text is not configured.",
            )),
        ):
            response = self.client.post(
                "/api/interview/transcribe",
                files={"file": ("answer.webm", b"audio-bytes", "audio/webm")},
            )
        self.assertEqual(response.status_code, 503)
        self.assertIn("not configured", response.json()["detail"])

    def test_expression_fields_are_rejected(self):
        # AGENTS.md: no face, expression or emotion analysis. Only presence ratios exist.
        for field, value in (("smileRatio", 0.1), ("blinkRatePerMin", 17.0), ("gazeRatio", 0.5)):
            payload = get_demo_fallback("strong").model_dump(mode="json")
            payload["face"][field] = value
            response = self.client.post("/api/interview/analyze", json=payload)
            self.assertEqual(response.status_code, 422, field)

    def test_transcribe_rejects_oversized_upload(self):
        from services.interview import transcribe as stt
        with patch.object(stt, "MAX_UPLOAD_BYTES", 1024), patch.object(stt, "_MAX_BYTES", 1024), \
                patch("routes.interview._MAX_UPLOAD_BYTES", 1024):
            response = self.client.post(
                "/api/interview/transcribe",
                files={"file": ("answer.webm", b"\0" * 4096, "audio/webm")},
            )
        self.assertEqual(response.status_code, 413)

    def test_transcribe_rejects_non_audio_upload(self):
        response = self.client.post(
            "/api/interview/transcribe",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        self.assertEqual(response.status_code, 415)


class CombinedAppTests(unittest.TestCase):
    def test_main_app_mounts_readiness_and_interview(self):
        from routes.analyze_readiness import app as combined

        paths = combined.openapi()["paths"]
        self.assertIn("/api/analyze-readiness", paths)
        self.assertIn("/api/interview/analyze", paths)
        self.assertIn("/api/interview/scenarios/{scenario_id}", paths)


if __name__ == "__main__":
    unittest.main()
