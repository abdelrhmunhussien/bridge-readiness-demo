"""Scenario loading from ``data/scenarios`` with validation at the boundary.

Scenario files are trusted repository content, not user input, but the id still
comes from the client. It is matched against a strict pattern and the resolved
path is checked to stay inside the scenario directory, so a crafted id cannot
read arbitrary files.
"""

import json
import re
from functools import lru_cache
from pathlib import Path

from pydantic import ValidationError

from models.interview import (
    CompetencyView, QuestionView, ScenarioSessionView, ScenarioSpec,
    ScenarioSummary,
)


SCENARIO_DIR = Path(__file__).resolve().parents[2] / "data" / "scenarios"
_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


class ScenarioNotFound(ValueError):
    """Unknown or invalid scenario id. Safe to map to a public 404."""


class ScenarioInvalid(ValueError):
    """A bundled scenario does not match the contract. A repository defect."""


def _scenario_path(scenario_id: str) -> Path:
    if not _ID_PATTERN.fullmatch(scenario_id):
        raise ScenarioNotFound("Unknown scenario.")
    path = (SCENARIO_DIR / f"{scenario_id}.json").resolve()
    # Defence in depth: the pattern already excludes separators and traversal.
    if path.parent != SCENARIO_DIR.resolve():
        raise ScenarioNotFound("Unknown scenario.")
    return path


@lru_cache(maxsize=32)
def _load_cached(scenario_id: str) -> ScenarioSpec:
    path = _scenario_path(scenario_id)
    if not path.is_file():
        raise ScenarioNotFound("Unknown scenario.")
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ScenarioInvalid(f"{path.name} is not valid JSON.") from error
    try:
        return ScenarioSpec.model_validate(raw)
    except ValidationError as error:
        raise ScenarioInvalid(f"{path.name} does not match the scenario contract.") from error


def load_scenario(scenario_id: str) -> ScenarioSpec:
    """Return a validated scenario. Callers get a copy, so mutation is local."""
    return _load_cached(scenario_id).model_copy(deep=True)


def list_scenarios() -> list[ScenarioSummary]:
    """Summaries for the picker. Invalid files are skipped so one bad seed cannot
    break the whole demo; ``tests/test_interview.py`` asserts every bundled file
    validates."""
    summaries: list[ScenarioSummary] = []
    for path in sorted(SCENARIO_DIR.glob("*.json")):
        try:
            scenario = load_scenario(path.stem)
        except (ScenarioNotFound, ScenarioInvalid):
            continue
        summaries.append(
            ScenarioSummary(
                id=scenario.id,
                titleEn=scenario.titleEn,
                titleAr=scenario.titleAr,
                language=scenario.language,
                targetRole=scenario.targetRole,
                seniority=scenario.seniority,
                pressure=scenario.pressure,
                questionCount=len(scenario.questions),
                competencyCount=len(scenario.competencies),
            )
        )
    return summaries


def session_view(scenario: ScenarioSpec) -> ScenarioSessionView:
    """Strip the rubric before sending a scenario to the browser."""
    return ScenarioSessionView(
        id=scenario.id,
        titleEn=scenario.titleEn,
        titleAr=scenario.titleAr,
        language=scenario.language,
        persona=scenario.persona,
        targetRole=scenario.targetRole,
        seniority=scenario.seniority,
        pressure=scenario.pressure,
        budget=scenario.budget,
        competencies=[
            CompetencyView(id=item.id, labelEn=item.labelEn, labelAr=item.labelAr)
            for item in scenario.competencies
        ],
        questions=[
            QuestionView(
                id=item.id,
                textEn=item.textEn,
                textAr=item.textAr,
                targetCompetencies=item.targetCompetencies,
            )
            for item in scenario.questions
        ],
    )


def assessed_competencies(scenario: ScenarioSpec, question_id: str):
    """Competencies scored for one question: its targets plus always-assessed ones."""
    question = scenario.question(question_id)
    wanted = list(question.targetCompetencies)
    for item in scenario.competencies:
        if item.alwaysAssessed and item.id not in wanted:
            wanted.append(item.id)
    # Preserve rubric order so the report is deterministic.
    order = {item.id: index for index, item in enumerate(scenario.competencies)}
    return [scenario.competency(item_id) for item_id in sorted(set(wanted), key=order.get)]
