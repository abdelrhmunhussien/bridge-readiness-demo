"""Code-only pre-check of a plan project before mentor review (PROJECT_BRIEF.md "POST /api/plan/precheck").

Rule version precheck-v1. Deterministic, no AI. Reads repository facts from
services/github_evidence.py and the human-written rubric from data/tracks.py.
It creates no evidence and changes no trust level, score or plan step: code never
marks a rubric line "pass"; only a mentor does, through /api/mentor-review.
"""

import re

from models.precheck import PrecheckCheck
from services.github_evidence import RepoFacts

# A line naming any of these needs a mentor's judgement, whatever the repository holds.
_JUDGEMENT = re.compile(
    r"\b(?:architecture|architectural|design|quality|clean|readab\w*|maintainab\w*|idiomatic|structure\w*|"
    r"secur\w*|performan\w*|style)\b",
    re.IGNORECASE,
)
# Facts BRIDGE can confirm, as (fact, pattern, label used in reasons).
_FACTS = (
    ("readme", re.compile(r"\breadme\b", re.IGNORECASE), "a README"),
    ("tests", re.compile(r"\b(?:tests?|testing|unit-tests?)\b", re.IGNORECASE), "tests"),
    ("ci", re.compile(r"\b(?:ci|continuous integration|github actions|workflows?|pipelines?)\b", re.IGNORECASE),
     "CI workflow files"),
)
_ABSENT = {
    "readme": "No README was found at the repository root.",
    "tests": "No tests folder or test files were found at the repository root.",
    "ci": "No CI workflow files were found in .github/workflows.",
}
_PRESENT = {
    "readme": "A README was found at the repository root; a mentor checks that it meets this line.",
    "tests": "Tests were found at the repository root; BRIDGE does not run them, so a mentor checks this line.",
    "ci": "CI workflow files were found; BRIDGE does not check that they run or pass, so a mentor checks this line.",
}
NO_COMMITS = "This account has no commits in this repository."


def _has(facts: RepoFacts, fact: str) -> bool:
    return {"readme": facts.has_readme, "tests": facts.has_tests, "ci": facts.has_ci}[fact]


def repo_checks(facts: RepoFacts, username_given: bool) -> list[PrecheckCheck]:
    checks = [
        PrecheckCheck(id="repo-not-fork", kind="repo", label="The repository is not a fork",
                      status="fail" if facts.fork else "pass",
                      reason=("This repository is a fork, so it is not counted as this account's own work."
                              if facts.fork else "GitHub reports this repository is not a fork.")),
        PrecheckCheck(id="repo-not-empty", kind="repo", label="The repository has files",
                      status="fail" if facts.empty else "pass",
                      reason="This repository has no files yet." if facts.empty
                      else "The repository root has files."),
    ]
    if not username_given:
        commits = PrecheckCheck(id="repo-account-commits", kind="repo", label="The learner's account has commits",
                                status="needs_human",
                                reason="No GitHub account was given; a mentor confirms whose work this is.")
    elif facts.account_commits > 0:
        commits = PrecheckCheck(id="repo-account-commits", kind="repo", label="The learner's account has commits",
                                status="pass",
                                reason=f"GitHub's contributor list attributes {facts.account_commits} "
                                       f"{'commit' if facts.account_commits == 1 else 'commits'} to this account.")
    else:
        commits = PrecheckCheck(id="repo-account-commits", kind="repo", label="The learner's account has commits",
                                status="fail", reason=NO_COMMITS)
    return checks + [commits]


def rubric_check(index: int, line: str, facts: RepoFacts) -> PrecheckCheck:
    named = [fact for fact, pattern, _ in _FACTS if pattern.search(line)]
    missing = [fact for fact in named if not _has(facts, fact)]
    if _JUDGEMENT.search(line):
        status, reason = "needs_human", "This line needs a mentor's judgement."
        if missing:
            reason += " " + " ".join(_ABSENT[fact] for fact in missing)
    elif missing:
        status, reason = "fail", " ".join(_ABSENT[fact] for fact in missing)
    elif named:
        status, reason = "needs_human", " ".join(_PRESENT[fact] for fact in named)
    else:
        status, reason = "needs_human", "BRIDGE cannot check this line automatically; a mentor checks it."
    return PrecheckCheck(id=f"rubric-{index}", kind="rubric", label=line, status=status, reason=reason)


def run_precheck(facts: RepoFacts, rubric: list[str], username_given: bool) -> tuple[list[PrecheckCheck], bool]:
    """(checks, readyForMentor). Ready when no check fails."""
    checks = repo_checks(facts, username_given)
    checks += [rubric_check(index, line, facts) for index, line in enumerate(rubric, start=1)]
    return checks, all(check.status != "fail" for check in checks)
