"""The one BRIDGE operator check (badge revocation, market signals).

The caller must send ``X-Bridge-Admin-Secret`` equal to ``BRIDGE_ADMIN_SECRET``,
which must be at least 32 bytes. Unset or shorter → 503; missing or wrong → 403.
There is deliberately no loopback or "local admin" exception: behind the Next.js
proxy every request reaches FastAPI from 127.0.0.1, so a client address proves
nothing. None of the operator paths are in the frontend proxy allowlist.
"""

import hmac
import os

from fastapi import HTTPException, Request

from services.auth import NOT_ALLOWED

ADMIN_HEADER = "x-bridge-admin-secret"
MIN_ADMIN_SECRET_BYTES = 32
ADMIN_NOT_CONFIGURED = "Admin access is not configured."


def require_operator(request: Request, not_configured: str = ADMIN_NOT_CONFIGURED) -> None:
    secret = os.environ.get("BRIDGE_ADMIN_SECRET", "")
    if len(secret.encode("utf-8")) < MIN_ADMIN_SECRET_BYTES:
        raise HTTPException(503, not_configured)
    sent = request.headers.get(ADMIN_HEADER, "")
    if not hmac.compare_digest(sent.encode("utf-8"), secret.encode("utf-8")):
        raise HTTPException(403, NOT_ALLOWED)
