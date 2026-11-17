"""One schema-constrained provider call, following the existing service pattern.

Same rules as services/opportunity_parser.py and services/report_generator.py:
the provider chosen by AI_PROVIDER only, strict structured output generated from
a Pydantic model, a 30-second overall deadline, and sanitised error codes.
Untrusted text always goes in the user message, never the system prompt.

Retry rule (AGENTS.md section 9): at most one retry, only after a fast transient
failure (connection error, 429, 500, 502, 503, 504), only if enough of the same
overall deadline is left. Never after a timeout, a refusal or a bad output. Both
attempts share one deadline, so the call never runs longer than ``timeout_seconds``
and stays inside the 65-second proxy limit.
"""

import asyncio
from typing import Literal, TypeVar

from openai import APIConnectionError, APIError, APIStatusError, APITimeoutError, AsyncOpenAI
from pydantic import BaseModel, ValidationError

from services.ai_provider import (
    ProviderConfigurationError, create_ai_client, get_ai_provider_config,
)


TIMEOUT_SECONDS = 30.0
RETRY_DELAY_SECONDS = 1.0
MAX_RETRY_AFTER_SECONDS = 3.0      # a provider asking us to wait longer gets no retry
MIN_RETRY_BUDGET_SECONDS = 10.0    # time that must remain for the second attempt
_RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})
T = TypeVar("T", bound=BaseModel)


class _Transient(Exception):
    """Internal: a fast failure that may be retried once."""

    def __init__(self, delay: float | None) -> None:
        super().__init__("transient")
        self.delay = delay


def _retry_after(error: APIStatusError) -> float | None:
    """Seconds from a numeric Retry-After header; None when absent or unusable."""
    try:
        value = float(error.response.headers.get("retry-after", ""))
    except (AttributeError, TypeError, ValueError):
        return None
    return value if value >= 0 else None


class AIStepError(ValueError):
    """Sanitised failure. ``code`` is one of: configuration_error, provider_error,
    timeout, incomplete_output, refused, invalid_output."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


async def call_structured(
    system_prompt: str,
    user_content: str,
    schema: type[T],
    *,
    model_kind: Literal["opportunity", "report"] = "opportunity",
    max_output_tokens: int = 4000,
    client: AsyncOpenAI | None = None,
    timeout_seconds: float = TIMEOUT_SECONDS,
) -> T:
    owns_client = client is None
    try:
        config = get_ai_provider_config(require_api_key=owns_client)
        model = config.opportunity_model if model_kind == "opportunity" else config.report_model
        if client is None:
            client = create_ai_client(config)
    except ProviderConfigurationError:
        raise AIStepError("configuration_error") from None

    loop = asyncio.get_running_loop()
    deadline = loop.time() + timeout_seconds

    async def attempt():
        remaining = deadline - loop.time()
        if remaining <= 0:
            raise asyncio.TimeoutError()
        try:
            return await asyncio.wait_for(
                client.with_options(timeout=remaining, max_retries=0).responses.parse(
                    model=model,
                    input=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                    ],
                    text_format=schema,
                    max_output_tokens=max_output_tokens,
                    **config.response_options,
                ),
                timeout=remaining,
            )
        except APITimeoutError:
            raise  # subclass of APIConnectionError, but a timeout is never retried
        except APIConnectionError:
            raise _Transient(None) from None
        except APIStatusError as error:
            if error.status_code in _RETRYABLE_STATUS:
                raise _Transient(_retry_after(error)) from None
            raise

    try:
        try:
            response = await attempt()
        except _Transient as transient:
            delay = RETRY_DELAY_SECONDS if transient.delay is None else max(transient.delay, RETRY_DELAY_SECONDS)
            if delay > MAX_RETRY_AFTER_SECONDS or deadline - loop.time() - delay < MIN_RETRY_BUDGET_SECONDS:
                raise AIStepError("provider_error") from None
            await asyncio.sleep(delay)
            try:
                response = await attempt()
            except _Transient:
                raise AIStepError("provider_error") from None
        if response.status != "completed":
            raise AIStepError("incomplete_output")
        for item in response.output:
            if item.type == "message" and any(part.type == "refusal" for part in item.content):
                raise AIStepError("refused")
        parsed = response.output_parsed
        if not isinstance(parsed, schema):
            raise AIStepError("invalid_output")
        return parsed
    except (asyncio.TimeoutError, APITimeoutError):
        raise AIStepError("timeout") from None
    except APIError:
        raise AIStepError("provider_error") from None
    except ValidationError:
        raise AIStepError("invalid_output") from None
    finally:
        if owns_client and client is not None:
            await client.close()
