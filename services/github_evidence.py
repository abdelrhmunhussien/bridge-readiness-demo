"""Public GitHub activity as signed `github` evidence (PROJECT_BRIEF.md "Evidence sources contract").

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


async def _get_json(client, path: str, params: dict | None = None):
    try:
        response = await client.get(path, params=params)
    except httpx.TimeoutException:
        raise GithubError("timeout") from None
    except httpx.HTTPError:
        raise GithubError("unusable") from None
    status = response.status_code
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
