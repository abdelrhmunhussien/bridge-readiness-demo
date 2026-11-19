"""Measure each AI step against labelled cases and print one line of numbers per step.

Run from the repository root (a real provider call; it costs tokens):

    export AI_PROVIDER=groq GROQ_API_KEY=...        # or AI_PROVIDER=openai OPENAI_API_KEY=...
    python -m evals.run                              # every step, every case
    python -m evals.run --step cv --step decode      # some steps
    python -m evals.run --source private --json      # only real cases, machine-readable

Steps: ``cv`` (CV claim extraction), ``linkedin`` (LinkedIn extraction), ``linking``
(evidence-to-criterion links) and ``decode`` (job-posting decode). For each step:

- f1, precision, recall: of the items code keeps (claims, links or criteria) against
  the labelled items. Claims and criteria match by quote (evals/metrics.py); links
  match by (criterionId, evidenceId).
- quote_pass: share of the AI's raw proposals whose quote passes the verbatim check.
- invalid: share of cases whose AI output was unusable (invalid, incomplete, refused).
- errors: cases lost to provider errors or timeouts (not counted as invalid).
- inflated (cv, linkedin): kept claims that use a word from the case's
  ``forbiddenClaimWords`` (e.g. "proficient") that their own quote does not contain;
  "raw" counts the AI's proposals before code's never-inflate guard. Must be 0.

Cases:
- ``evals/cases/*.json``: SYNTHETIC cases only, each with ``"synthetic": true``.
- ``data/private/evals/*.json`` (gitignored): real, consented cases, each with
  ``"consented": true``; others are skipped. Never commit real CVs or postings.
Case text is never printed; only case ids and numbers.

Without an API key for the selected provider the runner exits with code 2 and a message.
"""

import argparse
import asyncio
import json
import os
import sys
from datetime import date
from pathlib import Path
from typing import Awaitable, Callable
from unittest.mock import patch

from evals.metrics import StepScore, inflated_count, match_count, summary_line


ROOT = Path(__file__).resolve().parent.parent
SYNTHETIC_DIR = ROOT / "evals" / "cases"
PRIVATE_DIR = ROOT / "data" / "private" / "evals"
STEPS = ("cv", "linkedin", "linking", "decode")
_OUTPUT_FAILURES = {"invalid_output", "incomplete_output", "refused"}


class CaseError(ValueError):
    pass


def load_cases(directory: Path, source: str) -> list[dict]:
    """Read every *.json case in a folder. Synthetic cases must say so; private
    cases must record consent. Raises CaseError for a malformed synthetic case."""
    if not directory.is_dir():
        return []
    cases = []
    for path in sorted(directory.glob("*.json")):
        case = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(case, dict) or case.get("step") not in STEPS:
            raise CaseError(f"{path.name}: 'step' must be one of {', '.join(STEPS)}.")
        if source == "synthetic" and case.get("synthetic") is not True:
            raise CaseError(f"{path.name}: cases in evals/cases must be marked \"synthetic\": true.")
        if source == "private" and case.get("consented") is not True:
            print(f"skipped {path.name}: no \"consented\": true", file=sys.stderr)
            continue
        case.setdefault("id", path.stem)
        case["_source"] = source
        cases.append(case)
    return cases


class _Recorder:
    """Wraps call_structured so the raw AI proposal is visible before code filters it."""

    def __init__(self, call: Callable[..., Awaitable]) -> None:
        self.call = call
        self.last = None

    async def __call__(self, *args, **kwargs):
        self.last = None
        self.last = await self.call(*args, **kwargs)
        return self.last


def _evidence(rows: list[dict]):
    from models.evidence import EvidenceItem

    return [EvidenceItem(
        id=row["id"], claim=row["claim"], category=row.get("category", "skill"), sourceType="cv",
        sourceRef="eval", quote=row["quote"], trustLevel="claimed", userApproved=True,
    ) for row in rows]


async def _score_extraction(case, recorder, linkedin: bool) -> dict:
    from services.evidence_extraction import extract_cv_evidence, extract_linkedin_evidence
    from services.quote_check import quote_found, tidy

    text = case["text"]
    if linkedin:
        result = await extract_linkedin_evidence(text, "eval", _evidence(case.get("existingEvidence", [])))
    else:
        result = await extract_cv_evidence(text, "eval")
    raw = [tidy(claim.quote) for claim in recorder.last.claims]
    expected = [row["quote"] for row in case["expected"]]
    predicted = [item.quote for item in result.evidence]
    forbidden = case.get("forbiddenClaimWords", [])
    return dict(predicted=len(predicted), expected=len(expected), matched=match_count(predicted, expected),
                quotes_total=len(raw), quotes_passed=sum(bool(q) and quote_found(q, text) for q in raw),
                inflated=inflated_count([(item.claim, item.quote) for item in result.evidence], forbidden),
                raw_inflated=inflated_count([(c.claim, c.quote) for c in recorder.last.claims], forbidden))


async def _score_linking(case, recorder) -> dict:
    from data.requirement_sets import Criterion, RequirementSet
    from services.criterion_linking import clear_link_cache, propose_links
    from services.quote_check import quote_found, tidy

    requirement_set = RequirementSet(
        role_id=f"eval-{case['id']}", version=1, changed_on=date.today(), change_note="eval",
        criteria=[Criterion(id=row["id"], label=row["label"], weight=1.0) for row in case["criteria"]],
    )
    evidence = _evidence(case["evidence"])
    by_id = {item.id: item for item in evidence}
    clear_link_cache()  # always measure a fresh AI call
    links = await propose_links(requirement_set, evidence)
    predicted = {(link.criterionId, link.evidenceId) for link in links}
    expected = {(row["criterionId"], row["evidenceId"]) for row in case["expected"]}
    raw = recorder.last.links if recorder.last is not None else []
    passed = sum(1 for link in raw if link.evidenceId in by_id
                 and quote_found(tidy(link.quote), by_id[link.evidenceId].quote))
    return dict(predicted=len(predicted), expected=len(expected), matched=len(predicted & expected),
                quotes_total=len(raw), quotes_passed=passed)


async def _score_decode(case, recorder) -> dict:
    from services.decode import decode_posting
    from services.quote_check import quote_found, tidy

    text = case["text"].strip()
    result = await decode_posting(text)
    raw = [tidy(item.quote) for item in recorder.last.criteria]
    expected = [row["quote"] for row in case["expected"]]
    predicted = [item.quote for item in result.draft.criteria]
    return dict(predicted=len(predicted), expected=len(expected), matched=match_count(predicted, expected),
                quotes_total=len(raw), quotes_passed=sum(bool(q) and quote_found(q, text) for q in raw))


_MODULE_FOR_STEP = {
    "cv": "services.evidence_extraction",
    "linkedin": "services.evidence_extraction",
    "linking": "services.criterion_linking",
    "decode": "services.decode",
}


async def run_case(case: dict, score: StepScore, call: Callable[..., Awaitable]) -> None:
    """Run one case through the real service code with ``call`` as the AI step."""
    from services.structured_ai import AIStepError

    step = case["step"]
    recorder = _Recorder(call)
    with patch(f"{_MODULE_FOR_STEP[step]}.call_structured", new=recorder):
        try:
            if step in ("cv", "linkedin"):
                numbers = await _score_extraction(case, recorder, linkedin=step == "linkedin")
            elif step == "linking":
                numbers = await _score_linking(case, recorder)
            else:
                numbers = await _score_decode(case, recorder)
        except AIStepError as error:
            expected = len(case.get("expected", []))
            if error.code in _OUTPUT_FAILURES:
                score.add_case(case["_source"], expected=expected, invalid=True)
            else:
                score.add_case(case["_source"], expected=expected, error=True)
            return
    score.add_case(case["_source"], **numbers)


async def run_all(cases: list[dict], steps: list[str], call, delay: float = 0.0) -> dict[str, StepScore]:
    scores = {step: StepScore(step) for step in steps}
    for case in cases:
        if case["step"] not in scores:
            continue
        await run_case(case, scores[case["step"]], call)
        if delay:
            await asyncio.sleep(delay)
    return scores


def provider_ready() -> str | None:
    """None when a key is set for the selected provider, else a message for the user."""
    from services.ai_provider import ProviderConfigurationError, get_ai_provider_config

    try:
        config = get_ai_provider_config(require_api_key=True)
    except ProviderConfigurationError as error:
        return (f"Evals call the live AI provider and need an API key: {error} "
                "Set AI_PROVIDER and its API key (see evals/run.py), then run again.")
    return None if config.api_key else "No API key is set for the selected provider."


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Measure each BRIDGE AI step against labelled cases.")
    parser.add_argument("--step", action="append", choices=STEPS, help="repeat to pick steps (default: all)")
    parser.add_argument("--source", choices=("all", "synthetic", "private"), default="all")
    parser.add_argument("--delay", type=float, default=0.0, help="seconds to wait between cases (rate limits)")
    parser.add_argument("--json", action="store_true", help="print JSON instead of text lines")
    args = parser.parse_args(argv)

    problem = provider_ready()
    if problem:
        print(problem, file=sys.stderr)
        return 2
    # Extraction signs items; a throwaway key is fine for a local eval process.
    if len(os.environ.get("EVIDENCE_SIGNING_KEY", "")) < 32:
        os.environ["BRIDGE_ALLOW_EPHEMERAL_KEY"] = "true"

    try:
        cases = []
        if args.source in ("all", "synthetic"):
            cases += load_cases(SYNTHETIC_DIR, "synthetic")
        if args.source in ("all", "private"):
            cases += load_cases(PRIVATE_DIR, "private")
    except (CaseError, json.JSONDecodeError) as error:
        print(f"Bad case file: {error}", file=sys.stderr)
        return 2
    if not cases:
        print("No cases found.", file=sys.stderr)
        return 2

    from services.structured_ai import call_structured

    scores = asyncio.run(run_all(cases, list(args.step or STEPS), call_structured, args.delay))
    if args.json:
        print(json.dumps([score.as_dict() for score in scores.values()], indent=2))
    else:
        for score in scores.values():
            print(summary_line(score))
    return 0


if __name__ == "__main__":
    sys.exit(main())
