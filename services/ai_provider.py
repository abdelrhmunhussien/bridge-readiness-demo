"""Server-side AI provider selection for schema-constrained generation."""

import os
from dataclasses import dataclass
from typing import Literal

from openai import AsyncOpenAI


ProviderName = Literal["openai", "groq"]
GROQ_BASE_URL = "https://api.groq.com/openai/v1"


class ProviderConfigurationError(ValueError):
    """Configuration failure that is safe for services to map to public errors."""


@dataclass(frozen=True)
class AIProviderConfig:
    name: ProviderName
    api_key: str | None
    base_url: str | None
    opportunity_model: str
    report_model: str

    @property
    def response_options(self) -> dict[str, bool]:
        # Groq's Responses API currently rejects the OpenAI `store` parameter.
        return {} if self.name == "groq" else {"store": False}


def get_ai_provider_config(*, require_api_key: bool = True) -> AIProviderConfig:
    """Resolve exactly one provider; never switch providers when configuration fails."""
    raw_provider = os.getenv("AI_PROVIDER", "openai").strip().lower()
    if raw_provider not in {"openai", "groq"}:
        raise ProviderConfigurationError("AI_PROVIDER must be 'openai' or 'groq'.")

    if raw_provider == "groq":
        key_name = "GROQ_API_KEY"
        api_key = os.getenv(key_name, "").strip()
        opportunity_model = (
            os.getenv("GROQ_OPPORTUNITY_MODEL") or "openai/gpt-oss-20b"
        ).strip()
        report_model = (
            os.getenv("GROQ_REPORT_MODEL") or "openai/gpt-oss-20b"
        ).strip()
        base_url = GROQ_BASE_URL
    else:
        key_name = "OPENAI_API_KEY"
        api_key = os.getenv(key_name, "").strip()
        opportunity_model = (
            os.getenv("OPENAI_OPPORTUNITY_MODEL") or "gpt-4o-mini"
        ).strip()
        report_model = (os.getenv("OPENAI_REPORT_MODEL") or "gpt-4o-mini").strip()
        base_url = None

    if require_api_key and not api_key:
        raise ProviderConfigurationError(f"{key_name} is not configured.")
    if not opportunity_model or not report_model:
        raise ProviderConfigurationError("Configure non-blank AI model names.")

    return AIProviderConfig(
        name=raw_provider,
        api_key=api_key or None,
        base_url=base_url,
        opportunity_model=opportunity_model,
        report_model=report_model,
    )


def create_ai_client(config: AIProviderConfig) -> AsyncOpenAI:
    """Create an OpenAI-compatible async client for the selected provider."""
    if not config.api_key:
        raise ProviderConfigurationError("The selected provider API key is not configured.")
    kwargs: dict[str, str] = {"api_key": config.api_key}
    if config.base_url:
        kwargs["base_url"] = config.base_url
    return AsyncOpenAI(**kwargs)
