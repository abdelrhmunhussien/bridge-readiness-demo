"""One schema-constrained provider call, following the existing service pattern.

Same rules as services/opportunity_parser.py and services/report_generator.py:
the provider chosen by AI_PROVIDER only, strict structured output generated from
a Pydantic model, a 30-second overall deadline, no retries, and sanitised error
codes. Untrusted text always goes in the user message, never the system prompt.
"""

import asyncio
from typing import Literal, TypeVar

from openai import APIError, APITimeoutError, AsyncOpenAI
from pydantic import BaseModel, ValidationError

from services.ai_provider import (
    ProviderConfigurationError, create_ai_client, get_ai_provider_config,
)


TIMEOUT_SECONDS = 30.0
T = TypeVar("T", bound=BaseModel)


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

    try:
        response = await asyncio.wait_for(
            client.with_options(timeout=timeout_seconds, max_retries=0).responses.parse(
                model=model,
                input=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                ],
                text_format=schema,
                max_output_tokens=max_output_tokens,
                **config.response_options,
            ),
            timeout=timeout_seconds,
        )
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
