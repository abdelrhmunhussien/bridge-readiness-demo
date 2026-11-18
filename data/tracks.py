"""Human-written learning tracks, one per skill tag; deliberately empty until checked.

Fill-in guide: data/TRACKS_TEMPLATE.md. Contract: PROJECT_BRIEF.md "Learning tracks".
Every track needs a named checker and a check date; every resource link is opened by
that person. The AI never writes or changes tracks, projects, rubrics or links.
"""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator

TAG = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"


def _text(value: str) -> str:
    if not value.strip():
        raise ValueError("must not be blank")
    return value.strip()


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class TrackResource(_Model):
    title: str
    provider: str
    url: HttpUrl
    language: Literal["en", "ar"]
    format: Literal["video", "article", "course", "docs", "exercise"]
    free: bool

    _blank = field_validator("title", "provider")(_text)

    @field_validator("url")
    @classmethod
    def https_only(cls, value: HttpUrl) -> HttpUrl:
        if value.scheme != "https":
            raise ValueError("resource links must use https")
        return value


class Project(_Model):
    briefEn: str
    briefAr: str
    artifact: Literal["repo", "demo", "write-up"]
    rubric: list[str] = Field(min_length=3, max_length=5)
    estimatedHours: int = Field(ge=1, le=80)

    _blank = field_validator("briefEn", "briefAr")(_text)


class Checkpoint(_Model):
    afterDays: int = Field(ge=1, le=90)
    checkEn: str
    checkAr: str

    _blank = field_validator("checkEn", "checkAr")(_text)


class SubSkill(_Model):
    id: str = Field(pattern=TAG)
    titleEn: str
    titleAr: str
    level: Literal["beginner", "intermediate", "advanced"]
    project: Project
    resources: list[TrackResource] = Field(min_length=1, max_length=3)
    checkpoints: list[Checkpoint] = Field(default_factory=list)
    mentorCheckpoint: bool = False

    _blank = field_validator("titleEn", "titleAr")(_text)


class Track(_Model):
    skill: str = Field(pattern=TAG)
    titleEn: str
    titleAr: str
    whyEn: str
    whyAr: str
    checkedBy: str
    checkedOn: date
    subSkills: list[SubSkill] = Field(min_length=1, max_length=6)

    _blank = field_validator("titleEn", "titleAr", "whyEn", "whyAr", "checkedBy")(_text)


TRACKS: list[Track] = []


def tracks_for(skills: list[str]) -> list[Track]:
    """Checked tracks for the requested tags, in request order, without duplicates."""
    by_skill = {track.skill: track for track in TRACKS}
    seen: set[str] = set()
    out = []
    for skill in skills:
        if skill in by_skill and skill not in seen:
            seen.add(skill)
            out.append(by_skill[skill].model_copy(deep=True))
    return out
