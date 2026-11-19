"""Rate limits for AI-cost endpoints and privacy-safe usage logs.

PROJECT_BRIEF.md "Usage limits and logs". Counters are in memory per process.

Privacy: logs carry method, path, status, duration, whether the endpoint is an
AI endpoint, and a salted hash of the client key. Never bodies, file names,
document or transcript text, tokens, raw IPs or user ids.
"""

import hashlib
import hmac
import json
import logging
import math
import os
import secrets
import sys
import time
from collections import OrderedDict, deque
from datetime import datetime, timezone

from fastapi import Request
from fastapi.responses import JSONResponse

from services.auth import AuthNotConfigured, InvalidToken, verify_token


AI_PATHS = frozenset({
    "/api/evidence/cv",
    "/api/evidence/linkedin-pdf",
    "/api/evidence/github",  # code only, but spends the shared GitHub API quota
    "/api/evidence/github-repo",  # same: code only, spends GitHub API quota
    "/api/plan/precheck",  # same: code only, spends GitHub API quota
    "/api/analyze",
    "/api/analyze-readiness",
    "/api/interview/transcribe",
    "/api/interview/analyze",
    "/api/opportunities/decode",
})

_MINUTE = 60.0
_HOUR = 3600.0
_MAX_CLIENTS = 10_000
_LOG_SALT = secrets.token_bytes(16)  # per process: hashes link requests within one run only
_GLOBAL = "__global__"

logger = logging.getLogger("bridge.usage")
# Uvicorn only shows WARNING+ from other loggers, so give usage lines their own
# stdout handler (Render collects stdout). One JSON object per line.
if not logger.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(_handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False


def _limit(name: str, default: int) -> int:
    try:
        value = int(os.environ.get(name, ""))
    except ValueError:
        return default
    return value if value > 0 else default


class _Windows:
    """Sliding-window timestamps per key, oldest keys evicted beyond _MAX_CLIENTS."""

    def __init__(self) -> None:
        self._hits: "OrderedDict[str, deque[float]]" = OrderedDict()

    def clear(self) -> None:
        self._hits.clear()

    def _recent(self, key: str, now: float) -> deque:
        hits = self._hits.get(key)
        if hits is None:
            hits = deque()
            self._hits[key] = hits
            while len(self._hits) > _MAX_CLIENTS:
                self._hits.popitem(last=False)
        else:
            self._hits.move_to_end(key)
        while hits and now - hits[0] >= _HOUR:
            hits.popleft()
        return hits

    def check(self, key: str, now: float) -> float | None:
        """Record a hit and return None, or return seconds to wait (nothing recorded)."""
        client = self._recent(key, now)
        everyone = self._recent(_GLOBAL, now)
        waits = []
        per_minute = _limit("BRIDGE_RATE_PER_MINUTE", 20)
        last_minute = [t for t in client if now - t < _MINUTE]
        if len(last_minute) >= per_minute:
            waits.append(_MINUTE - (now - last_minute[-per_minute]))
        per_hour = _limit("BRIDGE_RATE_PER_HOUR", 200)
        if len(client) >= per_hour:
            waits.append(_HOUR - (now - client[-per_hour]))
        global_hour = _limit("BRIDGE_RATE_GLOBAL_PER_HOUR", 2000)
        if len(everyone) >= global_hour:
            waits.append(_HOUR - (now - everyone[-global_hour]))
        if waits:
            return max(waits)
        client.append(now)
        everyone.append(now)
        return None


_windows = _Windows()


def reset_usage() -> None:
    """Clear all counters (tests)."""
    _windows.clear()


def client_key(request: Request) -> str:
    """User id when the token verifies; else the proxy-forwarded IP when the shared
    secret matches; else the connecting address. Invalid tokens never fail here:
    the route decides whether sign-in is required."""
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() == "bearer" and token.strip():
        try:
            return "user:" + verify_token(token.strip()).user_id
        except (AuthNotConfigured, InvalidToken):
            pass
    secret = os.environ.get("BRIDGE_PROXY_SECRET", "")
    forwarded = request.headers.get("x-bridge-client-ip", "").strip()
    supplied = request.headers.get("x-bridge-proxy-secret", "")
    if len(secret) >= 32 and forwarded and hmac.compare_digest(supplied.encode(), secret.encode()):
        return "ip:" + forwarded[:64]
    return "ip:" + (request.client.host if request.client else "unknown")


def _hash(key: str) -> str:
    return hashlib.sha256(_LOG_SALT + key.encode("utf-8")).hexdigest()[:16]


def _log(request: Request, status: int, started: float, ai: bool, key: str | None) -> None:
    logger.info(json.dumps({
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "method": request.method,
        "path": request.url.path,
        "status": status,
        "ms": round((time.perf_counter() - started) * 1000),
        "ai": ai,
        "client": _hash(key) if key else None,
    }, separators=(",", ":")))


async def usage_middleware(request: Request, call_next):
    started = time.perf_counter()
    ai = request.method == "POST" and request.url.path in AI_PATHS
    key = client_key(request) if ai else None
    if key is not None:
        wait = _windows.check(key, time.monotonic())
        if wait is not None:
            seconds = max(1, math.ceil(wait))
            _log(request, 429, started, ai, key)
            return JSONResponse(
                status_code=429,
                content={"detail": f"Too many requests. Try again in {seconds} seconds."},
                headers={"Retry-After": str(seconds)},
            )
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        _log(request, status, started, ai, key)
