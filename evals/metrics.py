"""Scoring math for the AI-step evals. Pure functions, no AI call, unit-tested offline.

Matching rule: a predicted quote matches an expected quote when, after the shared
normalisation (services/scoring.py::_normalize, the same one the verbatim quote
check uses), one is a whole-token run inside the other. Each expected item can be
matched at most once (greedy, in order), so duplicates never inflate recall.
"""

from dataclasses import dataclass, field

from services.scoring import _normalize


def quotes_match(predicted: str, expected: str) -> bool:
    a, b = _normalize(predicted), _normalize(expected)
    if not a or not b:
        return False
    return f" {a} " in f" {b} " or f" {b} " in f" {a} "


def match_count(predicted: list[str], expected: list[str]) -> int:
    """One-to-one greedy matches between predicted and expected quotes."""
    unused = list(expected)
    matched = 0
    for quote in predicted:
        for index, target in enumerate(unused):
            if quotes_match(quote, target):
                matched += 1
                del unused[index]
                break
    return matched


def ratio(numerator: int, denominator: int) -> float | None:
    """None (shown as n/a) when there is nothing to divide by."""
    return numerator / denominator if denominator else None


@dataclass
class StepScore:
    """Micro-averaged totals for one AI step across all of its cases."""

    step: str
    cases: int = 0
    predicted: int = 0       # items kept by code (what the user would see)
    expected: int = 0        # labelled items
    matched: int = 0         # predicted items that match a labelled item
    quotes_total: int = 0    # raw AI proposals with a quote
    quotes_passed: int = 0   # ... whose quote passes the verbatim check
    invalid: int = 0         # cases where the AI output was unusable (invalid, incomplete, refused)
    errors: int = 0          # cases lost to provider, configuration or timeout errors
    inflated: int = 0        # kept claims using a forbidden proficiency word their quote lacks
    raw_inflated: int = 0    # ... the same count over the AI's raw proposals, before code's guard
    sources: dict[str, int] = field(default_factory=dict)

    def add_case(self, source: str, *, predicted: int = 0, expected: int = 0, matched: int = 0,
                 quotes_total: int = 0, quotes_passed: int = 0, invalid: bool = False,
                 error: bool = False, inflated: int = 0, raw_inflated: int = 0) -> None:
        self.cases += 1
        self.sources[source] = self.sources.get(source, 0) + 1
        self.predicted += predicted
        self.expected += expected
        self.matched += matched
        self.quotes_total += quotes_total
        self.quotes_passed += quotes_passed
        self.invalid += int(invalid)
        self.errors += int(error)
        self.inflated += inflated
        self.raw_inflated += raw_inflated

    @property
    def precision(self) -> float | None:
        return ratio(self.matched, self.predicted)

    @property
    def recall(self) -> float | None:
        return ratio(self.matched, self.expected)

    @property
    def f1(self) -> float | None:
        p, r = self.precision, self.recall
        if p is None or r is None:
            return None
        return 0.0 if p + r == 0 else 2 * p * r / (p + r)

    @property
    def quote_pass_rate(self) -> float | None:
        return ratio(self.quotes_passed, self.quotes_total)

    @property
    def invalid_rate(self) -> float | None:
        # Over cases that reached the model; provider errors say nothing about output quality.
        return ratio(self.invalid, self.cases - self.errors)

    def as_dict(self) -> dict:
        return {
            "step": self.step, "cases": self.cases, "sources": dict(self.sources),
            "f1": self.f1, "precision": self.precision, "recall": self.recall,
            "quotePassRate": self.quote_pass_rate, "invalidRate": self.invalid_rate,
            "errors": self.errors, "inflated": self.inflated, "rawInflated": self.raw_inflated,
        }


def fmt(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.2f}"


def summary_line(score: StepScore) -> str:
    return (f"{score.step:<9} f1={fmt(score.f1)}  precision={fmt(score.precision)}  "
            f"recall={fmt(score.recall)}  quote_pass={fmt(score.quote_pass_rate)}  "
            f"invalid={fmt(score.invalid_rate)}  cases={score.cases}  errors={score.errors}"
            + (f"  inflated={score.inflated} (raw {score.raw_inflated})" if score.step in ("cv", "linkedin") else ""))


def inflated_count(claims: list[tuple[str, str]], forbidden: list[str]) -> int:
    """Claims that use a forbidden word (whole token, normalised) absent from their own quote."""
    count = 0
    for claim, quote in claims:
        claim_tokens, quote_tokens = set(_normalize(claim).split()), set(_normalize(quote).split())
        words = {_normalize(word) for word in forbidden}
        count += any(word in claim_tokens and word not in quote_tokens for word in words if word)
    return count
