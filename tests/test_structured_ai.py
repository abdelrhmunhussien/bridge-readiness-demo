"""Retry rule for call_structured: one retry on fast transient failures only.

Fake client; no network, no key, no real sleeping.
Run from the repo root: python -m unittest discover -s tests -v
"""

import asyncio
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from openai import APIConnectionError, APIStatusError, APITimeoutError
from pydantic import BaseModel

from services import structured_ai
from services.ai_provider import get_ai_provider_config
from services.structured_ai import AIStepError, call_structured


REQUEST = httpx.Request("POST", "https://provider.invalid/v1/responses")


class Out(BaseModel):
    value: str


def ok():
    return SimpleNamespace(status="completed", output=[], output_parsed=Out(value="ok"))


def status_error(code: int, retry_after: str | None = None) -> APIStatusError:
    headers = {"retry-after": retry_after} if retry_after is not None else {}
    return APIStatusError("error", response=httpx.Response(code, request=REQUEST, headers=headers), body=None)


class FakeClient:
    """Plays a script of outcomes (exceptions or responses), one per attempt."""

    def __init__(self, *outcomes) -> None:
        self.outcomes = list(outcomes)
        self.calls = 0
        self.timeouts: list[float] = []
        self.responses = SimpleNamespace(parse=self._parse)

    def with_options(self, *, timeout: float, max_retries: int):
        assert max_retries == 0
        self.timeouts.append(timeout)
        return self

    async def _parse(self, **_kwargs):
        self.calls += 1
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome


class RetryTests(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, {"AI_PROVIDER": "openai"})
        env.start()
        self.addCleanup(env.stop)
        sleep = patch.object(structured_ai.asyncio, "sleep", new=AsyncMock())
        self.sleep = sleep.start()
        self.addCleanup(sleep.stop)

    def run_call(self, client: FakeClient, timeout: float = 30.0):
        return asyncio.run(call_structured("system", "user", Out, client=client, timeout_seconds=timeout))

    def assert_fails(self, client: FakeClient, code: str, timeout: float = 30.0) -> None:
        with self.assertRaises(AIStepError) as caught:
            self.run_call(client, timeout)
        self.assertEqual(caught.exception.code, code)

    def test_fast_transient_failure_is_retried_once_and_succeeds(self) -> None:
        for first in (status_error(503), status_error(500), status_error(502), status_error(504),
                      status_error(429), APIConnectionError(request=REQUEST)):
            with self.subTest(first=type(first).__name__):
                self.sleep.reset_mock()
                client = FakeClient(first, ok())
                self.assertEqual(self.run_call(client).value, "ok")
                self.assertEqual(client.calls, 2)
                self.sleep.assert_awaited_once_with(structured_ai.RETRY_DELAY_SECONDS)

    def test_second_transient_failure_gives_provider_error(self) -> None:
        client = FakeClient(status_error(503), status_error(503))
        self.assert_fails(client, "provider_error")
        self.assertEqual(client.calls, 2)

    def test_timeout_is_never_retried(self) -> None:
        client = FakeClient(APITimeoutError(request=REQUEST), ok())
        self.assert_fails(client, "timeout")
        self.assertEqual(client.calls, 1)

    def test_client_errors_and_bad_output_are_not_retried(self) -> None:
        cases = [
            (status_error(400), "provider_error"),
            (status_error(401), "provider_error"),
            (SimpleNamespace(status="incomplete", output=[], output_parsed=None), "incomplete_output"),
            (SimpleNamespace(status="completed", output=[], output_parsed=None), "invalid_output"),
        ]
        for first, code in cases:
            with self.subTest(code=code):
                client = FakeClient(first, ok())
                self.assert_fails(client, code)
                self.assertEqual(client.calls, 1)

    def test_retry_after_header(self) -> None:
        client = FakeClient(status_error(429, "2"), ok())
        self.assertEqual(self.run_call(client).value, "ok")
        self.sleep.assert_awaited_once_with(2.0)
        # A provider asking for a long wait gets no retry.
        client = FakeClient(status_error(429, "10"), ok())
        self.assert_fails(client, "provider_error")
        self.assertEqual(client.calls, 1)

    def test_no_retry_when_too_little_time_is_left(self) -> None:
        client = FakeClient(status_error(503), ok())
        self.assert_fails(client, "provider_error", timeout=5.0)
        self.assertEqual(client.calls, 1)

    def test_both_attempts_share_one_deadline(self) -> None:
        client = FakeClient(status_error(503), ok())
        self.run_call(client, timeout=30.0)
        first, second = client.timeouts
        self.assertLessEqual(first, 30.0)
        self.assertLess(second, first)


def failed_generation_error(text: str, code: str = "json_validate_failed", status: int = 400) -> APIStatusError:
    # The SDK stores the inner "error" object as ``body``.
    body = {"message": "Failed to validate JSON", "type": "invalid_request_error",
            "code": code, "failed_generation": text}
    return APIStatusError("error", response=httpx.Response(status, request=REQUEST), body=body)


class Items(BaseModel):
    items: list[Out]
    tags: list[str]


class FailedGenerationTests(unittest.TestCase):
    """Groq 400 json_validate_failed: the rejected text is schema-validated, never trusted."""

    def setUp(self) -> None:
        env = patch.dict(os.environ, {"AI_PROVIDER": "groq"})
        env.start()
        self.addCleanup(env.stop)
        sleep = patch.object(structured_ai.asyncio, "sleep", new=AsyncMock())
        sleep.start()
        self.addCleanup(sleep.stop)

    def run_call(self, client, schema=Out):
        return asyncio.run(call_structured("system", "user", schema, client=client))

    def assert_fails(self, client, code, schema=Out):
        with self.assertRaises(AIStepError) as caught:
            self.run_call(client, schema)
        self.assertEqual(caught.exception.code, code)

    def test_near_valid_json_is_recovered_through_schema_validation(self) -> None:
        text = '{"items": [{"value": "a"}, ",", {"value": "b"}], "tags": ["x", "y"]}'
        client = FakeClient(failed_generation_error(text))
        result = self.run_call(client, Items)
        self.assertEqual([item.value for item in result.items], ["a", "b"])
        self.assertEqual(result.tags, ["x", "y"])  # string lists are left alone
        self.assertEqual(client.calls, 1)  # a recovery is not a retry

    def test_recovered_text_that_breaks_the_schema_is_invalid_output(self) -> None:
        for text in ('{"unexpected": "shape"}', "not json", '{"value": 3}', "[]"):
            with self.subTest(text=text):
                client = FakeClient(failed_generation_error(text), ok())
                self.assert_fails(client, "invalid_output")
                self.assertEqual(client.calls, 1)

    def test_other_400_errors_stay_provider_errors(self) -> None:
        for error in (failed_generation_error('{"value": "x"}', code="invalid_request"),
                      failed_generation_error('{"value": "x"}', status=422),
                      failed_generation_error("   ")):
            with self.subTest(error=error.status_code):
                client = FakeClient(error, ok())
                self.assert_fails(client, "provider_error")
                self.assertEqual(client.calls, 1)

    def test_payload_too_large_is_not_retried(self) -> None:
        client = FakeClient(status_error(413), ok())
        self.assert_fails(client, "provider_error")
        self.assertEqual(client.calls, 1)


class ProviderOptionTests(unittest.TestCase):
    def options(self, env):
        with patch.dict(os.environ, env, clear=True):
            return get_ai_provider_config(require_api_key=False).response_options

    def test_reasoning_effort_only_for_groq_gpt_oss(self) -> None:
        self.assertEqual(self.options({"AI_PROVIDER": "groq"}), {"reasoning": {"effort": "low"}})
        self.assertEqual(self.options({"AI_PROVIDER": "groq", "GROQ_REPORT_MODEL": "llama-3.3-70b-versatile"}), {})
        self.assertEqual(self.options({"AI_PROVIDER": "openai"}), {"store": False})


if __name__ == "__main__":
    unittest.main()
