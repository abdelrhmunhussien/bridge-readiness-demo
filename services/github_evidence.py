"""Public GitHub activity as signed `github` evidence (PROJECT_BRIEF.md "Evidence sources contract").

Two lanes share the client, error mapping and signing: account activity
(`fetch_github_evidence`) and one repository's facts (`fetch_repo_facts`,
`build_repo_items`, rule `repo-facts-v1`), which the plan pre-check also reads.

Code only, no AI. The username is checked against GitHub's format before any
request; only the fixed host api.github.com is contacted, redirects are never
followed, and nothing is stored. GitHub activity proves that public activity
exists, never skill level, mastery or authorship, and the claim wording says so.

Privacy: nothing here logs. The usage middleware logs path, status and timing only.
"""

import os
import re
import time
import uuid
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

try:  # httpx ships with the test client; if it is missing the endpoint returns 503, the app still starts.
    import httpx
except ImportError:  # pragma: no cover
    httpx = None

from models.evidence import EvidenceItem
from services.evidence_signing import sign_evidence


API_BASE = "https://api.github.com"
TIMEOUT_SECONDS = 5.0
MAX_LANGUAGES = 6
RECENT_DAYS = 365
USERNAME = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}")
_LANGUAGE = re.compile(r"[A-Za-z0-9][A-Za-z0-9 +#.'-]{0,49}")

# Tests replace this with httpx.MockTransport so no test ever reaches the network.
TRANSPORT = None


class GithubError(Exception):
    """A fixed failure code; the route maps it to a fixed public message."""

    def __init__(self, code: str, retry_after: int | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.retry_after = retry_after


def valid_username(raw: str) -> str | None:
    """The trimmed username when it matches GitHub's format, else None."""
    if not isinstance(raw, str):
        return None
    candidate = raw.strip()
    return candidate if USERNAME.fullmatch(candidate) else None


def make_client():
    if httpx is None:
        raise GithubError("unavailable")
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
               "User-Agent": "bridge-evidence"}
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return httpx.AsyncClient(base_url=API_BASE, headers=headers, timeout=TIMEOUT_SECONDS,
                             follow_redirects=False, transport=TRANSPORT)


def _retry_after(response) -> int | None:
    header = response.headers.get("retry-after", "")
    if header.isdigit():
        return max(1, min(3600, int(header)))
    reset = response.headers.get("x-ratelimit-reset", "")
    if reset.isdigit():
        return max(1, min(3600, int(reset) - int(time.time())))
    return None


async def _get_json(client, path: str, params: dict | None = None, missing_ok: bool = False):
    """Parsed JSON, or None for 404 / 204 when ``missing_ok`` (an absent folder, an empty repo)."""
    try:
        response = await client.get(path, params=params)
    except httpx.TimeoutException:
        raise GithubError("timeout") from None
    except httpx.HTTPError:
        raise GithubError("unusable") from None
    status = response.status_code
    if missing_ok and status in (204, 404):
        return None
    if status == 404 or 300 <= status < 400:
        raise GithubError("not_found")
    if status in (403, 429):
        raise GithubError("rate_limited", _retry_after(response))
    if status != 200:
        raise GithubError("unusable")
    try:
        return response.json()
    except ValueError:
        raise GithubError("unusable") from None


def _push_date(repo: dict) -> date | None:
    value = repo.get("pushed_at")
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).date()
    except ValueError:
        return None


def _item(category: str, claim: str, quote: str, source_ref: str) -> EvidenceItem:
    return sign_evidence(EvidenceItem(
        id=str(uuid.uuid4()), claim=claim, category=category, sourceType="github",
        sourceRef=source_ref, quote=quote, trustLevel="verified", userApproved=False,
    ))


def build_items(login: str, repos: list[dict], today: date) -> list[EvidenceItem]:
    """Deterministic claims from the API data. Wording proves activity, never mastery."""
    source_ref = f"https://github.com/{login}"
    own = [r for r in repos if isinstance(r, dict) and r.get("fork") is not True]
    if not own:
        return []
    items = [_item(
        "project", "Has public GitHub repositories (activity confirmed by BRIDGE)",
        f"{len(own)} public {'repository' if len(own) == 1 else 'repositories'} that are not forks", source_ref,
    )]

    counts: Counter = Counter()
    latest: dict[str, date] = {}
    for repo in own:
        language = repo.get("language")
        if not isinstance(language, str) or not _LANGUAGE.fullmatch(language.strip()):
            continue
        language = language.strip()
        counts[language] += 1
        pushed = _push_date(repo)
        if pushed and (language not in latest or pushed > latest[language]):
            latest[language] = pushed
    for language, count in sorted(counts.items(), key=lambda pair: (-pair[1], pair[0].casefold()))[:MAX_LANGUAGES]:
        quote = f"{language}: {count} public {'repository' if count == 1 else 'repositories'}"
        if language in latest:
            quote += f", latest push {latest[language].isoformat()}"
        items.append(_item(
            "skill", f"Public GitHub repositories in {language} (activity confirmed by BRIDGE)", quote, source_ref,
        ))

    since = today - timedelta(days=RECENT_DAYS)
    recent = sum(1 for repo in own if (pushed := _push_date(repo)) and pushed >= since)
    if recent:
        items.append(_item(
            "project", "Recent public GitHub activity (activity confirmed by BRIDGE)",
            f"{recent} public {'repository' if recent == 1 else 'repositories'} pushed since {since.isoformat()}",
            source_ref,
        ))

    stars = sum(r["stargazers_count"] for r in own
                if isinstance(r.get("stargazers_count"), int) and r["stargazers_count"] > 0)
    if stars:
        items.append(_item(
            "achievement", "Public GitHub repositories have received stars (count confirmed by BRIDGE)",
            f"{stars} {'star' if stars == 1 else 'stars'} across public repositories", source_ref,
        ))
    return items


async def fetch_github_evidence(raw_username: str, today: date | None = None) -> tuple[str, list[EvidenceItem]]:
    """Return (login, signed items). Raises GithubError; never makes a request for a bad username."""
    username = valid_username(raw_username)
    if username is None:
        raise GithubError("invalid_username")
    today = today or datetime.now(timezone.utc).date()
    async with make_client() as client:
        user = await _get_json(client, f"/users/{username}")
        if not isinstance(user, dict):
            raise GithubError("unusable")
        repos = await _get_json(client, f"/users/{username}/repos",
                                {"type": "owner", "sort": "pushed", "per_page": "100"})
    if not isinstance(repos, list):
        raise GithubError("unusable")
    login = user.get("login")
    login = login if isinstance(login, str) and USERNAME.fullmatch(login) else username
    return login, build_items(login, repos, today)


# --- One repository (PROJECT_BRIEF.md "POST /api/evidence/github-repo", rule repo-facts-v1) ---

REPO_RULE_VERSION = "repo-facts-v1"
MAX_REPO_LANGUAGES = 3
MIN_LANGUAGE_SHARE = 0.10
_REPO_URL = re.compile(
    r"https://github\.com/(?P<owner>[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})"
    r"/(?P<repo>[A-Za-z0-9._-]{1,100})/?"
)
_TEST_DIRS = frozenset({"test", "tests", "__tests__", "spec", "specs"})
_TEST_FILE = re.compile(
    r"(?:test_[^/]+\.py|[^/]+_test\.py|[^/]+_test\.go|[^/]+\.(?:test|spec)\.(?:js|jsx|ts|tsx))", re.IGNORECASE
)
_WORKFLOW_FILE = re.compile(r"[^/]+\.ya?ml", re.IGNORECASE)
_FILE_NAME = re.compile(r"[A-Za-z0-9._ -]{1,100}")

NOTE_MESSAGES = {
    "fork": "This repository is a fork, so it is not counted as this account's own work.",
    "no_commits_by_account": "This account has no commits in this repository.",
    "empty_repository": "This repository has no files yet.",
}


def parse_repo_url(raw: str) -> tuple[str, str] | None:
    """(owner, repo) when the link is exactly https://github.com/{owner}/{repo}[/], else None."""
    if not isinstance(raw, str):
        return None
    match = _REPO_URL.fullmatch(raw.strip())
    if match is None:
        return None
    repo = match["repo"]
    if repo in (".", "..") or repo.lower().endswith(".git"):
        return None
    return match["owner"], repo


@dataclass(frozen=True)
class RepoFacts:
    """What BRIDGE confirmed about one public repository. Facts only, no judgement."""

    full_name: str
    fork: bool
    empty: bool
    pushed_on: date | None
    languages: list[tuple[str, int]]          # (language, percent of bytes), main ones, largest first
    tests_dir: str | None                     # name of a root tests folder, when present
    test_files: int                           # root files named like tests
    workflow_files: int                       # .yml/.yaml files in .github/workflows
    readme: str | None                        # root README file name, when present
    account: str                              # account checked against contributors
    account_commits: int                      # GitHub's contribution count for that account (0 when absent)

    @property
    def has_tests(self) -> bool:
        return self.tests_dir is not None or self.test_files > 0

    @property
    def has_ci(self) -> bool:
        return self.workflow_files > 0

    @property
    def has_readme(self) -> bool:
        return self.readme is not None

    @property
    def source_ref(self) -> str:
        return f"https://github.com/{self.full_name}"


def _main_languages(raw) -> list[tuple[str, int]]:
    if not isinstance(raw, dict):
        return []
    sizes = {name.strip(): size for name, size in raw.items()
             if isinstance(name, str) and _LANGUAGE.fullmatch(name.strip())
             and isinstance(size, int) and not isinstance(size, bool) and size > 0}
    total = sum(sizes.values())
    if not total:
        return []
    ranked = sorted(sizes.items(), key=lambda pair: (-pair[1], pair[0].casefold()))
    return [(name, round(100 * size / total)) for name, size in ranked
            if size / total >= MIN_LANGUAGE_SHARE][:MAX_REPO_LANGUAGES]


def _entries(listing) -> list[tuple[str, str]]:
    """(name, type) pairs with safe names from a contents listing."""
    if not isinstance(listing, list):
        return []
    return [(entry["name"], entry.get("type")) for entry in listing
            if isinstance(entry, dict) and isinstance(entry.get("name"), str) and _FILE_NAME.fullmatch(entry["name"])]


def facts_from_api(repo: dict, languages, root, workflows, contributors, account: str) -> RepoFacts:
    """Pure: RepoFacts from already-fetched API payloads (tests call this directly)."""
    full_name = repo.get("full_name")
    if not isinstance(full_name, str) or parse_repo_url(f"https://github.com/{full_name}") is None:
        raise GithubError("unusable")
    entries = _entries(root)
    tests_dir = next((name for name, kind in entries if kind == "dir" and name.casefold() in _TEST_DIRS), None)
    test_files = sum(1 for name, kind in entries if kind == "file" and _TEST_FILE.fullmatch(name))
    readme = next((name for name, kind in entries if kind == "file" and name.casefold().startswith("readme")), None)
    workflow_files = sum(1 for name, kind in _entries(workflows) if kind == "file" and _WORKFLOW_FILE.fullmatch(name))
    commits = 0
    for person in contributors if isinstance(contributors, list) else []:
        if (isinstance(person, dict) and isinstance(person.get("login"), str)
                and person["login"].casefold() == account.casefold()
                and isinstance(person.get("contributions"), int) and person["contributions"] > 0):
            commits, account = person["contributions"], person["login"]
            break
    return RepoFacts(
        full_name=full_name, fork=repo.get("fork") is True, empty=not entries, pushed_on=_push_date(repo),
        languages=_main_languages(languages), tests_dir=tests_dir, test_files=test_files,
        workflow_files=workflow_files, readme=readme, account=account, account_commits=commits,
    )


async def fetch_repo_facts(raw_url: str, raw_username: str) -> RepoFacts:
    """Fetch one public repository's facts. Raises GithubError; bad input never makes a request."""
    parsed = parse_repo_url(raw_url)
    if parsed is None:
        raise GithubError("invalid_repo_url")
    owner, name = parsed
    # Required, never defaulted to the owner: items always describe the learner's own account.
    if not isinstance(raw_username, str) or not raw_username.strip():
        raise GithubError("missing_username")
    account = valid_username(raw_username)
    if account is None:
        raise GithubError("invalid_username")
    base = f"/repos/{owner}/{name}"
    async with make_client() as client:
        repo = await _get_json(client, base)
        # A private repository is "not found", even when the token could read it.
        if not isinstance(repo, dict) or repo.get("private") is not False:
            raise GithubError("not_found" if isinstance(repo, dict) else "unusable")
        languages = await _get_json(client, f"{base}/languages")
        root = await _get_json(client, f"{base}/contents/", missing_ok=True)
        workflows = None
        if any(entry == (".github", "dir") for entry in _entries(root)):
            workflows = await _get_json(client, f"{base}/contents/.github/workflows", missing_ok=True)
        contributors = await _get_json(client, f"{base}/contributors", {"per_page": "100"}, missing_ok=True)
    return facts_from_api(repo, languages, root, workflows, contributors, account)


def repo_notes(facts: RepoFacts) -> list[str]:
    """Note codes that suppress every item, in a fixed order."""
    if facts.fork:
        return ["fork"]
    if facts.empty:
        return ["empty_repository"]
    if facts.account_commits == 0:
        return ["no_commits_by_account"]
    return []


def _plural(count: int, one: str, many: str) -> str:
    return f"{count} {one if count == 1 else many}"


def build_repo_items(facts: RepoFacts) -> list[EvidenceItem]:
    """Signed items for confirmed facts only. Wording proves presence, never quality or authorship."""
    if repo_notes(facts):
        return []
    repo, ref = facts.full_name, facts.source_ref
    quote = f"{repo} is public and not a fork"
    if facts.pushed_on:
        quote += f"; last push {facts.pushed_on.isoformat()}"
    items = [_item("project", f"Public GitHub repository {repo} exists and is not a fork (confirmed by BRIDGE)",
                   quote, ref)]
    for language, percent in facts.languages:
        items.append(_item("skill", f"Repository {repo} uses {language} (language data confirmed by BRIDGE)",
                           f"{language}: {percent}% of the repository's code by size", ref))
    if facts.has_tests:
        where = (f"{facts.tests_dir} folder at the repository root" if facts.tests_dir
                 else f"{_plural(facts.test_files, 'test file', 'test files')} at the repository root")
        items.append(_item("project",
                           f"Repository {repo} contains tests (presence confirmed by BRIDGE, not that tests pass)",
                           where, ref))
    if facts.has_ci:
        items.append(_item("project",
                           f"Repository {repo} has CI workflow files "
                           "(presence confirmed by BRIDGE, not that they run or pass)",
                           f"{_plural(facts.workflow_files, 'workflow file', 'workflow files')} in .github/workflows",
                           ref))
    if facts.has_readme:
        items.append(_item("project", f"Repository {repo} has a README (presence confirmed by BRIDGE, not its quality)",
                           f"{facts.readme} at the repository root", ref))
    items.append(_item("project",
                       f"GitHub attributes commits in {repo} to account {facts.account} (count confirmed by BRIDGE)",
                       f"{facts.account}: {_plural(facts.account_commits, 'commit', 'commits')} "
                       "in GitHub's contributor list", ref))
    return items
