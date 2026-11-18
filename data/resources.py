"""Curated external learning resources; deliberately empty until human-checked.

BRIDGE does not host courses. Plans link only to resources in this list
(AGENTS.md section 5). The AI must never generate or alter a URL; code selects
resources by ``skills`` and ``level`` and copies the URL from here.

For each entry a human opens the link, confirms it is free or clearly priced,
current, and relevant, and records the check date.
"""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, HttpUrl


class Resource(BaseModel):
    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    title: str = Field(min_length=1)
    provider: str = Field(min_length=1)
    url: HttpUrl
    language: Literal["en", "ar"]
    level: Literal["beginner", "intermediate", "advanced"]
    format: Literal["video", "article", "course", "docs", "exercise"]
    skills: list[str] = Field(min_length=1, description="Criterion-style skill tags, e.g. 'rest-apis'")
    cost: Literal["free", "paid", "freemium"]
    checked_on: date
    checked_by: str = Field(min_length=1)


CURATED_RESOURCES: list[Resource] = []


def find_resources(skill: str, level: str | None = None) -> list[Resource]:
    """Resources tagged with ``skill`` (and ``level`` when given), in curation order."""
    return [
        r.model_copy(deep=True) for r in CURATED_RESOURCES
        if skill in r.skills and (level is None or r.level == level)
    ]
