"""Deterministic progression-coach plan from the draft market-skills map.

The coach is a learning guide, never a score. It returns a small, fixed shape:
core skills first, one lane at a time, then the skills and proof artifact for
that lane. All content comes from ``data/coach_plan.json`` and is checked
against ``data/market_skills.json``. Posting counts are computed live from the
role catalogue exactly as ``GET /api/skills/map`` does (the file snapshot is never
read). No AI call and no free-text parsing (PROJECT_BRIEF.md "Coach guide contract").
"""

from __future__ import annotations

import json
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from data.opportunities import load_role_catalogue
from services.market_skills import Counts, checked_counts, load_market_skills


DATA_DIR = Path(__file__).resolve().parents[1] / "data"
MARKET_PATH = DATA_DIR / "market_skills.json"
COACH_PATH = DATA_DIR / "coach_plan.json"
SOURCE_MAP = "data/market_skills.json"


class CoachDataError(RuntimeError):
    """The coach data is missing or inconsistent; never fall back to invention."""


class _Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class CoachText(_Model):
    en: str = Field(min_length=1)
    ar: str = Field(min_length=1)


class CoachSkill(_Model):
    id: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    label: str = Field(min_length=1)
    label_ar: str = Field(min_length=1)
    demand: Literal["high", "medium"]
    scope: Literal["cross-role", "role-specific"]
    checked_postings: int = Field(ge=0)
    total_checked_postings: int = Field(ge=0)
    note: str = Field(min_length=1)


class CoachLayer(_Model):
    id: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    label: str = Field(min_length=1)
    label_ar: str = Field(min_length=1)
    description: str = Field(min_length=1)
    description_ar: str = Field(min_length=1)
    skills: list[CoachSkill] = Field(min_length=3, max_length=7)
    proof_artifact: CoachText


class CoachPlan(_Model):
    version: int = Field(ge=1)
    generated_on: date
    review_status: Literal["draft"]
    affects_scoring: bool
    source_map: str = Field(min_length=1)
    total_checked_postings: int = Field(ge=0)
    source_count: int = Field(ge=1)
    core: CoachLayer
    lanes: list[CoachLayer] = Field(min_length=1)
    disclaimer: CoachText
    methodology_note: CoachText


def _read_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise CoachDataError(f"Could not read {path.name}.") from exc
    if not isinstance(value, dict):
        raise CoachDataError(f"{path.name} must contain a JSON object.")
    return value


@lru_cache(maxsize=1)
def _load_sources() -> tuple[dict, dict]:
    market = _read_json(MARKET_PATH)
    coach = _read_json(COACH_PATH)
    if market.get("reviewStatus") != "draft" or market.get("affectsScoring") is not False:
        raise CoachDataError("The market map is not in the expected draft state.")
    return market, coach


def clear_coach_cache() -> None:
    """Reload the public data files on the next call (tests and local resets)."""
    _load_sources.cache_clear()


def _text(value: object, name: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise CoachDataError(f"{name} must be a non-empty string.")
    return value.strip()


def _text_pair(value: object, name: str) -> CoachText:
    if not isinstance(value, dict):
        raise CoachDataError(f"{name} must contain en and ar text.")
    return CoachText(en=_text(value.get("en"), f"{name}.en"), ar=_text(value.get("ar"), f"{name}.ar"))


def _ids(value: object, name: str, *, minimum: int, maximum: int) -> list[str]:
    if not isinstance(value, list) or not (minimum <= len(value) <= maximum):
        raise CoachDataError(f"{name} must contain {minimum}-{maximum} skill ids.")
    ids = [item for item in value if isinstance(item, str) and item]
    if len(ids) != len(value) or len(set(ids)) != len(ids):
        raise CoachDataError(f"{name} must contain unique, non-empty skill ids.")
    return ids


def _skill(
    skill_id: str,
    market_skill: dict,
    label_ar: object,
    counts: Counts,
    *,
    name: str,
) -> CoachSkill:
    label_ar_text = _text(label_ar, f"skillLabelsAr.{skill_id}")
    return CoachSkill(
        id=skill_id,
        label=_text(market_skill.get("label"), f"{name}.{skill_id}.label"),
        label_ar=label_ar_text,
        demand=market_skill.get("demand"),
        scope=market_skill.get("scope"),
        checked_postings=counts.by_skill.get(skill_id, 0),
        total_checked_postings=counts.total,
        note=_text(market_skill.get("note"), f"{name}.{skill_id}.note"),
    )


def _layer(
    raw: dict,
    *,
    category: dict | None,
    skills_by_id: dict[str, dict],
    labels_ar: dict,
    counts: Counts,
    minimum: int,
    maximum: int,
) -> CoachLayer:
    layer_id = _text(raw.get("id"), "layer.id")
    name = f"layer.{layer_id}"
    skill_ids = _ids(raw.get("skillIds"), f"{name}.skillIds", minimum=minimum, maximum=maximum)
    if category is not None:
        category_skills = set(category.get("skillIds") or [])
        missing = [skill_id for skill_id in skill_ids if skill_id not in category_skills]
        if missing:
            raise CoachDataError(f"{name} has skills outside its market category: {missing}.")

    skills: list[CoachSkill] = []
    for skill_id in skill_ids:
        market_skill = skills_by_id.get(skill_id)
        if market_skill is None:
            raise CoachDataError(f"{name} references unknown skill {skill_id}.")
        if category is None and market_skill.get("scope") != "cross-role":
            raise CoachDataError(f"Core skill {skill_id} must be cross-role.")
        skills.append(_skill(skill_id, market_skill, labels_ar.get(skill_id), counts, name=name))

    return CoachLayer(
        id=layer_id,
        label=_text(raw.get("labelEn"), f"{name}.labelEn"),
        label_ar=_text(raw.get("labelAr"), f"{name}.labelAr"),
        description=_text(raw.get("descriptionEn"), f"{name}.descriptionEn"),
        description_ar=_text(raw.get("descriptionAr"), f"{name}.descriptionAr"),
        skills=skills,
        proof_artifact=_text_pair(raw.get("proofArtifact"), f"{name}.proofArtifact"),
    )


def build_coach_plan() -> CoachPlan:
    """Build the current coach plan, or raise ``CoachDataError``. Deterministic."""
    market, coach = _load_sources()

    if coach.get("reviewStatus") != "draft" or coach.get("affectsScoring") is not False:
        raise CoachDataError("The coach plan must stay a draft and must not affect scoring.")
    if coach.get("sourceMap") != SOURCE_MAP:
        raise CoachDataError(f"sourceMap must be {SOURCE_MAP}.")

    categories = {
        category.get("id"): category
        for category in market.get("categories", [])
        if isinstance(category, dict) and isinstance(category.get("id"), str)
    }
    skills_by_id = {
        skill.get("id"): skill
        for skill in market.get("skills", [])
        if isinstance(skill, dict) and isinstance(skill.get("id"), str)
    }
    counts = checked_counts(load_market_skills(), load_role_catalogue())
    labels_ar = coach.get("skillLabelsAr")
    if not isinstance(labels_ar, dict):
        raise CoachDataError("skillLabelsAr must be a JSON object.")

    core = _layer(
        coach.get("core") or {},
        category=None,
        skills_by_id=skills_by_id,
        labels_ar=labels_ar,
        counts=counts,
        minimum=5,
        maximum=7,
    )
    if core.id != "core":
        raise CoachDataError("The core layer id must be core.")

    raw_lanes = coach.get("lanes")
    if not isinstance(raw_lanes, list) or not raw_lanes:
        raise CoachDataError("lanes must be a non-empty list.")
    lanes: list[CoachLayer] = []
    lane_ids: list[str] = []
    for raw_lane in raw_lanes:
        if not isinstance(raw_lane, dict):
            raise CoachDataError("Each lane must be an object.")
        lane_id = _text(raw_lane.get("id"), "lane.id")
        category = categories.get(lane_id)
        if category is None:
            raise CoachDataError(f"Lane {lane_id} has no market category.")
        lane_ids.append(lane_id)
        lanes.append(_layer(
            raw_lane,
            category=category,
            skills_by_id=skills_by_id,
            labels_ar=labels_ar,
            counts=counts,
            minimum=3,
            maximum=5,
        ))
    if len(set(lane_ids)) != len(lane_ids):
        raise CoachDataError("Lane ids must be unique.")

    expected_lanes = {
        category_id for category_id in categories if category_id != "core-human"
    }
    if set(lane_ids) != expected_lanes:
        missing = sorted(expected_lanes - set(lane_ids))
        extra = sorted(set(lane_ids) - expected_lanes)
        raise CoachDataError(f"Lanes must cover every non-core category (missing={missing}, extra={extra}).")

    sources = market.get("sources")
    if not isinstance(sources, list) or not sources:
        raise CoachDataError("sources must be a non-empty list.")

    try:
        generated_on = date.fromisoformat(_text(coach.get("generatedOn"), "generatedOn"))
    except ValueError as exc:
        raise CoachDataError("generatedOn must be an ISO date.") from exc

    version = coach.get("version")
    if not isinstance(version, int) or version < 1:
        raise CoachDataError("version must be a positive integer.")

    return CoachPlan(
        version=version,
        generated_on=generated_on,
        review_status="draft",
        affects_scoring=False,
        source_map=SOURCE_MAP,
        total_checked_postings=counts.total,
        source_count=len(sources),
        core=core,
        lanes=lanes,
        disclaimer=_text_pair(coach.get("disclaimer"), "disclaimer"),
        methodology_note=_text_pair(coach.get("methodologyNote"), "methodologyNote"),
    )
