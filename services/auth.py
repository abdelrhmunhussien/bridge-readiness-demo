"""Supabase access-token verification and role checks (PROJECT_BRIEF.md "Auth contract").

FastAPI never handles passwords. The browser signs in with Supabase; the Next.js
server forwards the access token as ``Authorization: Bearer <token>``.

Trust rules:
- The signature, issuer, audience, expiry and subject are all checked.
- The role comes only from ``app_metadata.bridge_role``. Users can edit their own
  ``user_metadata`` but not ``app_metadata``, so ``user_metadata`` is never read.
- Unknown or missing roles become ``learner`` (least privilege).
- Errors are fixed strings; token contents and verification details are never
  returned or logged.

Config: ``SUPABASE_URL`` (required to enable sign-in). Keys come from the project's
JWKS (RS256/ES256). Legacy projects may set ``SUPABASE_JWT_SECRET`` for HS256 instead.
"""

import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Literal

import jwt
from fastapi import Depends, HTTPException, Request


Role = Literal["learner", "mentor", "company"]
ROLES: tuple[Role, ...] = ("learner", "mentor", "company")

SIGN_IN_REQUIRED = "Sign in to continue."
NOT_ALLOWED = "Your account does not have access to this."
NOT_CONFIGURED = "Sign-in is not configured."

_AUDIENCE = "authenticated"
_ASYMMETRIC = ["RS256", "ES256"]
_LEEWAY_SECONDS = 30


@dataclass(frozen=True)
class CurrentUser:
    user_id: str
    role: Role


class AuthNotConfigured(RuntimeError):
    pass


class InvalidToken(ValueError):
    pass


def _supabase_url() -> str:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    local = url.startswith(("http://127.0.0.1", "http://localhost"))
    if not (url.startswith("https://") or local):
        raise AuthNotConfigured()
    return url


@lru_cache(maxsize=4)
def _jwks_client(jwks_url: str) -> jwt.PyJWKClient:
    # Caches keys in memory; refetches on an unknown key id (key rotation).
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=600, timeout=5)


def _signing_key(token: str, base_url: str) -> tuple[object, list[str]]:
    secret = os.environ.get("SUPABASE_JWT_SECRET", "")
    if secret:
        if len(secret.encode("utf-8")) < 32:
            raise AuthNotConfigured()
        return secret, ["HS256"]
    try:
        key = _jwks_client(f"{base_url}/auth/v1/.well-known/jwks.json").get_signing_key_from_jwt(token)
    except jwt.PyJWKClientConnectionError as error:
        raise AuthNotConfigured() from error
    except jwt.PyJWTError as error:
        raise InvalidToken() from error
    return key.key, _ASYMMETRIC


def role_from_claims(claims: dict) -> Role:
    app_metadata = claims.get("app_metadata")
    role = app_metadata.get("bridge_role") if isinstance(app_metadata, dict) else None
    return role if role in ROLES else "learner"


def verify_token(token: str) -> CurrentUser:
    """Raise AuthNotConfigured or InvalidToken; never returns a partially checked user."""
    base_url = _supabase_url()
    key, algorithms = _signing_key(token, base_url)
    try:
        claims = jwt.decode(
            token, key, algorithms=algorithms, audience=_AUDIENCE, issuer=f"{base_url}/auth/v1",
            leeway=_LEEWAY_SECONDS, options={"require": ["exp", "sub", "aud", "iss"]},
        )
    except jwt.PyJWTError as error:
        raise InvalidToken() from error
    subject = claims.get("sub")
    if not isinstance(subject, str) or not subject:
        raise InvalidToken()
    return CurrentUser(user_id=subject, role=role_from_claims(claims))


def _bearer(request: Request) -> str | None:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    return token.strip()


def _unauthorised() -> HTTPException:
    return HTTPException(status_code=401, detail=SIGN_IN_REQUIRED, headers={"WWW-Authenticate": "Bearer"})


async def current_user(request: Request) -> CurrentUser:
    """FastAPI dependency: the signed-in user, or 401/503."""
    try:
        _supabase_url()
    except AuthNotConfigured:
        raise HTTPException(status_code=503, detail=NOT_CONFIGURED) from None
    token = _bearer(request)
    if token is None:
        raise _unauthorised()
    try:
        return verify_token(token)
    except AuthNotConfigured:
        raise HTTPException(status_code=503, detail=NOT_CONFIGURED) from None
    except InvalidToken:
        raise _unauthorised() from None


def require_role(*allowed: Role):
    """FastAPI dependency factory: 403 unless the user's role is in ``allowed``."""
    if not allowed or set(allowed) - set(ROLES):
        raise ValueError("require_role needs one or more known roles")

    async def dependency(user: CurrentUser = Depends(current_user)) -> CurrentUser:
        if user.role not in allowed:
            raise HTTPException(status_code=403, detail=NOT_ALLOWED)
        return user

    return dependency
