"""Offline tests for the AI-step evals (evals/metrics.py, evals/run.py).

The AI step is a fake function; no key and no network.
Run from the repo root: python -m unittest discover -s tests -v
"""

import asyncio
import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import patch

from evals import run
from evals.metrics import StepScore, inflated_count, match_count, quotes_match, ratio, summary_line
from services.criterion_linking import _Link, _Links
from services.decode import _Criterion, _Decoded
from services.evidence_extraction import _Claim, _Extraction, _Profile
from services.structured_ai import AIStepError


EMPTY_PROFILE = _Profile(educationLevel=None, major=None, graduationYear=None, location=None, englishLevel=None)


def fake_call(result):
    async def call(*_args, **_kwargs):
        if isinstance(result, BaseException):
            raise result
        return result
    return call


class MetricsTests(unittest.TestCase):
    def test_quote_matching_is_normalised_whole_token_containment(self) -> None:
        self.assertTrue(quotes_match("Built a REST API", "built a rest api with FastAPI."))
        self.assertTrue(quotes_match("Python, SQL, Git", "SQL"))
        self.assertFalse(quotes_match("SQL", "PostgreSQL"))
        self.assertFalse(quotes_match("", "anything"))
        self.assertTrue(quotes_match("يجب إجادة Excel", "يجب اجادة excel"))

    def test_matching_is_one_to_one(self) -> None:
        self.assertEqual(match_count(["Python", "Python", "Python"], ["Python"]), 1)
        self.assertEqual(match_count(["Python", "SQL"], ["SQL", "Python", "Docker"]), 2)
        self.assertEqual(match_count([], ["x"]), 0)

    def test_precision_recall_f1_and_rates(self) -> None:
        score = StepScore("cv")
        score.add_case("synthetic", predicted=4, expected=5, matched=3, quotes_total=5, quotes_passed=4)
        score.add_case("private", predicted=1, expected=0, matched=0, quotes_total=1, quotes_passed=1)
        score.add_case("synthetic", expected=2, invalid=True)
        score.add_case("synthetic", expected=2, error=True)
        self.assertAlmostEqual(score.precision, 3 / 5)
        self.assertAlmostEqual(score.recall, 3 / 9)
        self.assertAlmostEqual(score.f1, 2 * (3 / 5) * (3 / 9) / (3 / 5 + 3 / 9))
        self.assertAlmostEqual(score.quote_pass_rate, 5 / 6)
        self.assertAlmostEqual(score.invalid_rate, 1 / 3)   # errors are excluded
        self.assertEqual(score.sources, {"synthetic": 3, "private": 1})

    def test_empty_denominators_are_not_applicable(self) -> None:
        score = StepScore("decode")
        self.assertIsNone(score.precision)
        self.assertIsNone(score.recall)
        self.assertIsNone(score.f1)
        self.assertIsNone(score.invalid_rate)
        self.assertIsNone(ratio(1, 0))
        score.add_case("synthetic", predicted=2, expected=2, matched=0)
        self.assertEqual(score.f1, 0.0)


class CaseLoadingTests(unittest.TestCase):
    def write(self, folder, name, case):
        Path(folder, name).write_text(json.dumps(case), encoding="utf-8")

    def test_shipped_cases_are_all_synthetic_and_cover_every_step(self) -> None:
        cases = run.load_cases(run.SYNTHETIC_DIR, "synthetic")
        self.assertTrue(all(case["synthetic"] is True for case in cases))
        self.assertEqual({case["step"] for case in cases}, set(run.STEPS))

    def test_unmarked_synthetic_case_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            self.write(folder, "a.json", {"step": "cv", "text": "x", "expected": []})
            with self.assertRaises(run.CaseError):
                run.load_cases(Path(folder), "synthetic")

    def test_private_cases_need_consent_and_missing_folder_is_fine(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            self.write(folder, "a.json", {"step": "cv", "text": "x", "expected": []})
            self.write(folder, "b.json", {"step": "cv", "text": "x", "expected": [], "consented": True})
            with redirect_stderr(io.StringIO()):
                cases = run.load_cases(Path(folder), "private")
        self.assertEqual([case["id"] for case in cases], ["b"])
        self.assertEqual(run.load_cases(Path("/nonexistent/evals"), "private"), [])

    def test_private_eval_folder_is_gitignored(self) -> None:
        ignore = (Path(run.ROOT) / ".gitignore").read_text(encoding="utf-8").splitlines()
        self.assertIn("data/private/", ignore)


class RunnerTests(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "true"})
        env.start()
        self.addCleanup(env.stop)

    def score(self, case, result):
        case = {"_source": "synthetic", "id": "t", **case}
        score = StepScore(case["step"])
        asyncio.run(run.run_case(case, score, fake_call(result)))
        return score

    def test_cv_step_scores_kept_claims_and_raw_quotes(self) -> None:
        text = "Built a REST API with FastAPI. Skills: Python, SQL"
        proposal = _Extraction(profile=EMPTY_PROFILE, claims=[
            _Claim(claim="REST API", category="experience", quote="Built a REST API with FastAPI"),
            _Claim(claim="Python", category="skill", quote="Python"),
            _Claim(claim="Java", category="skill", quote="Java and Kotlin"),   # fails the quote check
        ])
        score = self.score({"step": "cv", "text": text, "expected": [
            {"quote": "Built a REST API with FastAPI"}, {"quote": "Python"}, {"quote": "SQL"}]}, proposal)
        self.assertEqual((score.predicted, score.expected, score.matched), (2, 3, 2))
        self.assertEqual((score.quotes_total, score.quotes_passed), (3, 2))

    def test_cv_step_counts_inflated_claims_before_and_after_the_guard(self) -> None:
        text = "Skills: SQL, Python. Proficient in Excel"
        proposal = _Extraction(profile=EMPTY_PROFILE, claims=[
            _Claim(claim="Proficient in SQL", category="skill", quote="SQL"),            # inflated, deflated by code
            _Claim(claim="Python", category="skill", quote="Python"),
            _Claim(claim="Proficient in Excel", category="skill", quote="Proficient in Excel"),  # stated
        ])
        score = self.score({"step": "cv", "text": text, "forbiddenClaimWords": ["proficient", "skilled"],
                            "expected": [{"quote": "SQL"}]}, proposal)
        self.assertEqual((score.raw_inflated, score.inflated), (1, 0))
        self.assertIn("inflated=0 (raw 1)", summary_line(score))
        self.assertEqual(inflated_count([("Skilled in SQL", "SQL")], ["skilled"]), 1)
        self.assertEqual(inflated_count([("Skilled in SQL", "Skilled in SQL")], ["skilled"]), 0)

    def test_linking_step_scores_pairs(self) -> None:
        case = {"step": "linking",
                # "Relational databases" is not in the quote, so only the AI could link it.
                "criteria": [{"id": "python", "label": "Python"}, {"id": "sql", "label": "Relational databases"}],
                "evidence": [{"id": "e1", "category": "skill", "claim": "Python and SQL", "quote": "Python, SQL, Git"}],
                "expected": [{"criterionId": "python", "evidenceId": "e1"}, {"criterionId": "sql", "evidenceId": "e1"}]}
        proposal = _Links(links=[
            _Link(criterionId="python", evidenceId="e1", quote="Python, SQL"),
            _Link(criterionId="sql", evidenceId="e1", quote="SQL and NoSQL"),    # quote not found
            _Link(criterionId="python", evidenceId="nope", quote="Python, SQL"),  # unknown evidence
        ])
        score = self.score(case, proposal)
        self.assertEqual((score.predicted, score.expected, score.matched), (1, 2, 1))
        self.assertEqual((score.quotes_total, score.quotes_passed), (3, 1))

    def test_decode_step(self) -> None:
        text = "Requirements: must know Python well. Docker is a plus."
        proposal = _Decoded(title=None, company=None, criteria=[
            _Criterion(label="Python", mandatory=True, skills=["python"], quote="must know Python well"),
            _Criterion(label="Go", mandatory=True, skills=[], quote="must know Go"),
        ])
        score = self.score({"step": "decode", "text": text, "expected": [
            {"quote": "must know Python well"}, {"quote": "Docker is a plus"}]}, proposal)
        self.assertEqual((score.precision, score.recall, score.quote_pass_rate), (1.0, 0.5, 0.5))

    def test_unusable_output_counts_as_invalid_and_provider_failure_as_error(self) -> None:
        case = {"step": "decode", "text": "Requirements: Python.", "expected": [{"quote": "Python"}]}
        invalid = self.score(case, AIStepError("invalid_output"))
        self.assertEqual((invalid.invalid, invalid.errors, invalid.expected), (1, 0, 1))
        failed = self.score(case, AIStepError("timeout"))
        self.assertEqual((failed.invalid, failed.errors), (0, 1))
        self.assertIsNone(failed.invalid_rate)

    def test_no_api_key_exits_with_a_clear_message(self) -> None:
        stderr = io.StringIO()
        with patch.dict(os.environ, {"AI_PROVIDER": "groq"}, clear=True), redirect_stderr(stderr), \
             patch.object(run, "run_all") as run_all:
            self.assertEqual(run.main([]), 2)
        run_all.assert_not_called()
        self.assertIn("API key", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
