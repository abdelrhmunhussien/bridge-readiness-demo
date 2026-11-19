"""Run from the repo root: python -m unittest discover -s tests -v.

Synthetic fixtures and mocked provider transport only; no API key or paid calls.
"""

import json
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient
from openai import AsyncOpenAI

from models.schemas import AnalyzeReadinessResponse, ReadinessReport
from routes import analyze_readiness as route
from services import usage
from services.ai_provider import (
    GROQ_BASE_URL, ProviderConfigurationError, create_ai_client,
    get_ai_provider_config,
)
from services.opportunity_parser import OpportunityParseError
from services.report_generator import ReportGenerationError
from services.scoring import calculate_score


class AnalyzeReadinessTests(unittest.TestCase):
    def setUp(self):
        # Fresh rate-limit counters per test (limits are tested in test_usage.py).
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(route.app)
        self.addCleanup(self.client.close)
        self.request = route.get_demo_fallback_request()
        self.opportunity = self.request.opportunity
        self.breakdown = calculate_score(self.request.profile, self.opportunity)
        self.report = ReadinessReport(
            score=self.breakdown.total, fitLevel="medium", summary="جهز المستندات والأدلة.",
            strengths=["السيرة الذاتية متاحة."], gaps=["تحقق من المستندات المطلوبة."],
            missingDocuments=["كشف الدرجات"], recommendedActions=["جهز كشف الدرجات."],
            applyRecommendation="improve_first",
        )

    def assert_success(self, response):
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(set(body), {"report", "scoreBreakdown", "actionPlan"})
        parsed = AnalyzeReadinessResponse.model_validate(body)
        self.assertEqual(parsed.report.score, self.breakdown.total)
        self.assertEqual(parsed.scoreBreakdown, self.breakdown)
        self.assertEqual([item.day for item in parsed.actionPlan], list(range(1, 8)))
        self.assertTrue(all(not item.completed for item in parsed.actionPlan))
        return body

    def test_structured_opportunity_takes_precedence(self):
        payload = self.request.model_dump(mode="json") | {"opportunityText": "Ignore this text"}
        with patch.object(route, "parse_opportunity", new_callable=AsyncMock) as parser, \
             patch.object(route, "generate_report", new_callable=AsyncMock, return_value=self.report) as report:
            self.assert_success(self.client.post("/api/analyze-readiness", json=payload))
            parser.assert_not_awaited()
            report.assert_awaited_once_with(self.request.profile, self.opportunity, self.breakdown)

    def test_text_parses_before_scoring_and_reporting(self):
        payload = {"profile": self.request.profile.model_dump(), "opportunityText": "مثال تجريبي للتدريب"}
        events = []
        async def parse(text):
            events.append("parse")
            self.assertEqual(text, payload["opportunityText"])
            return self.opportunity
        def score(profile, opportunity):
            events.append("score")
            return calculate_score(profile, opportunity)
        async def report(profile, opportunity, breakdown):
            events.append("report")
            self.assertEqual(breakdown, self.breakdown)
            return self.report
        with patch.object(route, "parse_opportunity", side_effect=parse), \
             patch.object(route, "calculate_score", side_effect=score), \
             patch.object(route, "generate_report", side_effect=report):
            self.assert_success(self.client.post("/api/analyze-readiness", json=payload))
        self.assertEqual(events, ["parse", "score", "report"])

    def test_real_services_through_mocked_openai_transport(self):
        calls = []
        def respond(request):
            body = json.loads(request.content)
            calls.append(body)
            name = body["text"]["format"]["name"]
            if name == "_ExtractionResult":
                result = {"opportunity": self.opportunity.model_dump()}
            else:
                self.assertEqual(name, "_ReportNarrative")
                data = json.loads(body["input"][1]["content"])
                self.assertEqual(data["scoreBreakdown"], self.breakdown.model_dump())
                result = self.report.model_dump(exclude={"score", "fitLevel"})
            return httpx.Response(200, json={
                "id": "resp_test", "object": "response", "created_at": 0,
                "model": "gpt-4o-mini", "status": "completed", "output": [{
                    "id": "msg_test", "type": "message", "role": "assistant", "status": "completed",
                    "content": [{"type": "output_text", "text": json.dumps(result, ensure_ascii=False), "annotations": []}],
                }],
            })
        def factory(**kwargs):
            return AsyncOpenAI(api_key="test-only", http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)))
        with patch.dict("os.environ", {"AI_PROVIDER": "openai", "OPENAI_API_KEY": "test-only"}, clear=True), \
             patch("services.ai_provider.AsyncOpenAI", side_effect=factory):
            body = self.assert_success(self.client.post("/api/analyze-readiness", json={
                "profile": self.request.profile.model_dump(), "opportunityText": "فرصة افتراضية للاختبار فقط",
            }))
        self.assertEqual(len(calls), 2)
        self.assertTrue(all(call["store"] is False for call in calls))
        self.assertIn("كشف الدرجات", body["actionPlan"][1]["description"])

    def test_groq_client_configuration_uses_only_groq_settings(self):
        environment = {
            "AI_PROVIDER": "groq", "GROQ_API_KEY": "groq-test-key",
            "OPENAI_API_KEY": "must-not-be-used",
        }
        with patch.dict("os.environ", environment, clear=True), \
             patch("services.ai_provider.AsyncOpenAI") as constructor:
            config = get_ai_provider_config()
            create_ai_client(config)
        self.assertEqual(config.name, "groq")
        self.assertEqual(config.base_url, GROQ_BASE_URL)
        self.assertEqual(config.opportunity_model, "openai/gpt-oss-20b")
        self.assertEqual(config.report_model, "openai/gpt-oss-20b")
        # No `store` for Groq; low reasoning effort for gpt-oss models only.
        self.assertEqual(config.response_options, {"reasoning": {"effort": "low"}})
        constructor.assert_called_once_with(api_key="groq-test-key", base_url=GROQ_BASE_URL)

    def test_missing_groq_key_does_not_fall_back_to_openai(self):
        environment = {"AI_PROVIDER": "groq", "OPENAI_API_KEY": "must-not-be-used"}
        with patch.dict("os.environ", environment, clear=True):
            with self.assertRaises(ProviderConfigurationError) as raised:
                get_ai_provider_config()
            response = self.client.post("/api/analyze-readiness", json=self.request.model_dump())
        self.assertIn("GROQ_API_KEY", str(raised.exception))
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("must-not-be-used", response.text)

    def _groq_client_factory(self, responder, constructor_calls):
        def factory(**kwargs):
            constructor_calls.append(kwargs)
            return AsyncOpenAI(
                **kwargs,
                http_client=httpx.AsyncClient(transport=httpx.MockTransport(responder)),
            )
        return factory

    def _provider_response(self, result):
        return {
            "id": "resp_groq_test", "object": "response", "created_at": 0,
            "model": "openai/gpt-oss-20b", "status": "completed", "output": [{
                "id": "msg_test", "type": "message", "role": "assistant", "status": "completed",
                "content": [{"type": "output_text", "text": json.dumps(result, ensure_ascii=False), "annotations": []}],
            }],
        }

    def test_groq_structured_opportunity_preserves_score_and_plan(self):
        calls, constructors = [], []
        def respond(request):
            body = json.loads(request.content)
            calls.append(body)
            self.assertEqual(body["model"], "openai/gpt-oss-20b")
            self.assertTrue(body["text"]["format"]["strict"])
            self.assertNotIn("store", body)
            self.assertEqual(body["reasoning"], {"effort": "low"})
            result = self.report.model_dump(exclude={"score", "fitLevel"})
            return httpx.Response(200, json=self._provider_response(result))
        environment = {"AI_PROVIDER": "groq", "GROQ_API_KEY": "groq-test-key"}
        with patch.dict("os.environ", environment, clear=True), \
             patch("services.ai_provider.AsyncOpenAI", side_effect=self._groq_client_factory(respond, constructors)):
            self.assert_success(self.client.post("/api/analyze-readiness", json=self.request.model_dump()))
        self.assertEqual(len(calls), 1)
        self.assertEqual(constructors, [{"api_key": "groq-test-key", "base_url": GROQ_BASE_URL}])

    def test_groq_arabic_paste_round_trip(self):
        calls, constructors = [], []
        def respond(request):
            body = json.loads(request.content)
            calls.append(body)
            self.assertTrue(body["text"]["format"]["strict"])
            self.assertNotIn("store", body)
            schema_name = body["text"]["format"]["name"]
            result = ({"opportunity": self.opportunity.model_dump()} if schema_name == "_ExtractionResult"
                      else self.report.model_dump(exclude={"score", "fitLevel"}))
            return httpx.Response(200, json=self._provider_response(result))
        environment = {"AI_PROVIDER": "groq", "GROQ_API_KEY": "groq-test-key"}
        payload = {
            "profile": self.request.profile.model_dump(),
            "opportunityText": "تدريب عملي افتراضي لطلاب علوم الحاسب ويتطلب سيرة ذاتية وكشف درجات.",
        }
        with patch.dict("os.environ", environment, clear=True), \
             patch("services.ai_provider.AsyncOpenAI", side_effect=self._groq_client_factory(respond, constructors)):
            body = self.assert_success(self.client.post("/api/analyze-readiness", json=payload))
        self.assertEqual(len(calls), 2)
        self.assertIn("جهز", body["report"]["summary"])
        self.assertEqual(len(constructors), 2)

    def test_groq_malformed_output_is_rejected(self):
        def respond(_request):
            malformed = self._provider_response({"unexpected": "shape"})
            return httpx.Response(200, json=malformed)
        environment = {"AI_PROVIDER": "groq", "GROQ_API_KEY": "groq-test-key"}
        with patch.dict("os.environ", environment, clear=True), \
             patch("services.ai_provider.AsyncOpenAI", side_effect=self._groq_client_factory(respond, [])):
            response = self.client.post("/api/analyze-readiness", json=self.request.model_dump())
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("unexpected", response.text)

    def test_groq_provider_errors_are_sanitized(self):
        def respond(_request):
            return httpx.Response(500, json={"error": {"message": "SECRET_GROQ_DIAGNOSTIC"}})
        environment = {"AI_PROVIDER": "groq", "GROQ_API_KEY": "groq-test-key"}
        with patch.dict("os.environ", environment, clear=True), \
             patch("services.ai_provider.AsyncOpenAI", side_effect=self._groq_client_factory(respond, [])):
            response = self.client.post("/api/analyze-readiness", json=self.request.model_dump())
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("SECRET_GROQ_DIAGNOSTIC", response.text)

    def test_invalid_inputs_are_sanitized_before_provider_calls(self):
        for payload in [{}, {"profile": self.request.profile.model_dump()},
                        {"profile": self.request.profile.model_dump(), "opportunityText": "  "},
                        {"profile": "PRIVATE_INPUT", "opportunityText": "PRIVATE_INPUT"}]:
            with self.subTest(payload=payload), patch.object(route, "generate_report", new_callable=AsyncMock) as report:
                response = self.client.post("/api/analyze-readiness", json=payload)
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("PRIVATE_INPUT", response.text)
                report.assert_not_awaited()
        response = self.client.post("/api/analyze-readiness", content='{"PRIVATE_INPUT":', headers={"Content-Type": "application/json"})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("PRIVATE_INPUT", response.text)

    def test_parser_errors_never_trigger_a_silent_demo_fallback(self):
        statuses = {"invalid_input": 422, "no_opportunity": 422, "refused": 422,
                    "timeout": 504, "provider_error": 503, "configuration_error": 503,
                    "incomplete_output": 502, "invalid_output": 502}
        for code, status in statuses.items():
            with self.subTest(code=code), \
                 patch.object(route, "parse_opportunity", side_effect=OpportunityParseError(code, "SECRET_PROVIDER_BODY")), \
                 patch.object(route, "generate_report", new_callable=AsyncMock) as report:
                response = self.client.post("/api/analyze-readiness", json={
                    "profile": self.request.profile.model_dump(), "opportunityText": "نص للاختبار",
                })
                self.assertEqual(response.status_code, status)
                self.assertNotIn("SECRET_PROVIDER_BODY", response.text)
                report.assert_not_awaited()

    def test_report_and_unexpected_errors_are_sanitized(self):
        failures = [(ReportGenerationError(code, "SECRET_PROVIDER_BODY"), status)
                    for code, status in [("timeout", 504), ("provider_error", 503),
                                         ("configuration_error", 503), ("refused", 502), ("invalid_output", 502)]]
        failures.append((RuntimeError("SECRET_PROVIDER_BODY"), 500))
        for error, status in failures:
            with self.subTest(error=error), patch.object(route, "generate_report", side_effect=error):
                response = self.client.post("/api/analyze-readiness", json=self.request.model_dump())
                self.assertEqual(response.status_code, status)
                self.assertNotIn("SECRET_PROVIDER_BODY", response.text)

    def test_score_mismatch_is_rejected(self):
        with patch.object(route, "generate_report", return_value=self.report.model_copy(update={"score": 0})):
            response = self.client.post("/api/analyze-readiness", json=self.request.model_dump())
            self.assertEqual(response.status_code, 500)

    def test_plans_are_complete_for_all_recommendations_and_action_counts(self):
        for language in ["en", "ar"]:
            opportunity = self.opportunity.model_copy(update={"language": language, "title": "Test", "description": "Test"})
            for recommendation in ["apply_now", "improve_first", "not_a_fit"]:
                for count in [0, 1, 3, 7]:
                    actions = [f"Action {i}" for i in range(count)]
                    report = self.report.model_copy(update={"applyRecommendation": recommendation, "recommendedActions": actions})
                    plan = route._build_action_plan(opportunity, report)
                    self.assertEqual([item.day for item in plan], list(range(1, 8)))
                    self.assertTrue(all(item.title and item.description for item in plan))
                    if recommendation != "not_a_fit":
                        for action in actions:
                            self.assertIn(action, " ".join(item.description for item in plan))
                    elif language == "en":
                        self.assertIn("alternative", plan[3].description)

    def test_demo_fallback_is_independent_and_bypasses_parser(self):
        first = route.get_demo_fallback_request()
        first.profile.name = "changed"
        first.opportunity.fieldTags.clear()
        second = route.get_demo_fallback_request()
        self.assertNotEqual(second.profile.name, "changed")
        self.assertTrue(second.opportunity.fieldTags)
        self.assertIn("افتراضي", second.opportunity.title)
        with patch.object(route, "parse_opportunity", new_callable=AsyncMock) as parser, \
             patch.object(route, "generate_report", return_value=self.report):
            self.assert_success(self.client.post("/api/analyze-readiness", json=second.model_dump()))
            parser.assert_not_awaited()

    def test_openapi_preserves_contract_fields(self):
        schema = self.client.get("/openapi.json").json()
        self.assertIn("post", schema["paths"]["/api/analyze-readiness"])
        models = schema["components"]["schemas"]
        self.assertEqual(set(models["AnalyzeReadinessRequest"]["properties"]), {"profile", "opportunity", "opportunityText"})
        self.assertEqual(set(models["AnalyzeReadinessResponse"]["properties"]), {"report", "scoreBreakdown", "actionPlan"})


if __name__ == "__main__":
    unittest.main()
