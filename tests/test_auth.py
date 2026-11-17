"""Auth contract: Supabase token checks, roles and GET /api/me.

Keys are generated per run; no network (the JWKS client is replaced).
Run from the repo root: python -m unittest discover -s tests -v
"""

import os
import time
import unittest
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from routes import analyze_readiness as app_module
from services import auth


BASE = "https://example-project.supabase.co"
ISSUER = f"{BASE}/auth/v1"
RSA_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
EC_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
HS_SECRET = "s" * 40


class _Key:
    def __init__(self, key) -> None:
        self.key = key


class _FakeJwks:
    """Returns the public key that matches the token's algorithm."""
    def get_signing_key_from_jwt(self, token: str) -> _Key:
        alg = jwt.get_unverified_header(token)["alg"]
        return _Key((EC_KEY if alg == "ES256" else RSA_KEY).public_key())


def claims(**overrides) -> dict:
    now = int(time.time())
    data = {"sub": "user-123", "aud": "authenticated", "iss": ISSUER, "exp": now + 600, "iat": now}
    data.update(overrides)
    return {k: v for k, v in data.items() if v is not None}


def token(key=RSA_KEY, alg="RS256", **overrides) -> str:
    return jwt.encode(claims(**overrides), key, algorithm=alg)


class Base(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, {"SUPABASE_URL": BASE})
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop("SUPABASE_JWT_SECRET", None)
        jwks = patch.object(auth, "_jwks_client", return_value=_FakeJwks())
        jwks.start()
        self.addCleanup(jwks.stop)
        self.client = TestClient(app_module.app)

    def me(self, bearer: str | None, scheme: str = "Bearer"):
        headers = {"Authorization": f"{scheme} {bearer}"} if bearer is not None else {}
        return self.client.get("/api/me", headers=headers)


class TokenTests(Base):
    def test_valid_rs256_and_es256_tokens_sign_in_as_learner_by_default(self) -> None:
        for bearer in (token(), token(EC_KEY, "ES256")):
            response = self.me(bearer)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {"userId": "user-123", "role": "learner"})

    def test_role_comes_only_from_app_metadata(self) -> None:
        for role in ("mentor", "company"):
            self.assertEqual(self.me(token(app_metadata={"bridge_role": role})).json()["role"], role)
        # user_metadata is user-editable and must never grant a role.
        self.assertEqual(self.me(token(user_metadata={"bridge_role": "company"})).json()["role"], "learner")
        for odd in ("admin", "Company", 7, None, ["company"]):
            with self.subTest(odd=odd):
                self.assertEqual(self.me(token(app_metadata={"bridge_role": odd})).json()["role"], "learner")
        self.assertEqual(self.me(token(app_metadata="company")).json()["role"], "learner")

    def test_bad_tokens_get_one_fixed_401(self) -> None:
        now = int(time.time())
        bad = {
            "missing": (None, "Bearer"),
            "basic scheme": (token(), "Basic"),
            "garbage": ("not-a-jwt", "Bearer"),
            "wrong key": (token(OTHER_KEY), "Bearer"),
            "expired": (token(exp=now - 120), "Bearer"),
            "wrong audience": (token(aud="anon"), "Bearer"),
            "wrong issuer": (token(iss="https://other.supabase.co/auth/v1"), "Bearer"),
            "no subject": (token(sub=None), "Bearer"),
            "empty subject": (token(sub=""), "Bearer"),
            "no expiry": (token(exp=None), "Bearer"),
            "alg none": (jwt.encode(claims(), None, algorithm="none"), "Bearer"),
            # Algorithm confusion: HS256 is not accepted when keys come from JWKS.
            "hs256 in jwks mode": (token(HS_SECRET, "HS256"), "Bearer"),
        }
        for name, (bearer, scheme) in bad.items():
            with self.subTest(name):
                response = self.me(bearer, scheme)
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.json(), {"detail": auth.SIGN_IN_REQUIRED})

    def test_unconfigured_auth_fails_closed_with_503(self) -> None:
        for url in ("", "http://example-project.supabase.co", "ftp://x"):
            with self.subTest(url=url), patch.dict(os.environ, {"SUPABASE_URL": url}):
                response = self.me(token())
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.json(), {"detail": auth.NOT_CONFIGURED})

    def test_jwks_unreachable_is_503_not_401(self) -> None:
        class Down:
            def get_signing_key_from_jwt(self, _token):
                raise jwt.PyJWKClientConnectionError("down")
        with patch.object(auth, "_jwks_client", return_value=Down()):
            self.assertEqual(self.me(token()).status_code, 503)

    def test_legacy_hs256_secret_mode(self) -> None:
        with patch.dict(os.environ, {"SUPABASE_JWT_SECRET": HS_SECRET}):
            self.assertEqual(self.me(token(HS_SECRET, "HS256")).status_code, 200)
            # In secret mode an RS256 token is rejected.
            self.assertEqual(self.me(token()).status_code, 401)
        with patch.dict(os.environ, {"SUPABASE_JWT_SECRET": "short"}):
            self.assertEqual(self.me(token("short" * 7, "HS256")).status_code, 503)


class RoleGuardTests(Base):
    def setUp(self) -> None:
        super().setUp()
        app = FastAPI()

        @app.get("/company-only")
        async def company_only(user: auth.CurrentUser = Depends(auth.require_role("company"))):
            return {"userId": user.user_id}

        self.client = TestClient(app)

    def test_require_role_allows_only_listed_roles(self) -> None:
        def get(role):
            meta = {"app_metadata": {"bridge_role": role}} if role else {}
            return self.client.get("/company-only", headers={"Authorization": f"Bearer {token(**meta)}"})
        self.assertEqual(get("company").status_code, 200)
        for role in ("mentor", "learner", None):
            with self.subTest(role=role):
                response = get(role)
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.json(), {"detail": auth.NOT_ALLOWED})
        self.assertEqual(self.client.get("/company-only").status_code, 401)

    def test_require_role_rejects_bad_configuration(self) -> None:
        with self.assertRaises(ValueError):
            auth.require_role()
        with self.assertRaises(ValueError):
            auth.require_role("admin")  # type: ignore[arg-type]


class OpenEndpointsTests(Base):
    def test_day1_endpoints_still_work_without_sign_in(self) -> None:
        with patch.dict(os.environ, {"SUPABASE_URL": ""}):
            self.assertNotIn(self.client.get("/api/roles").status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
