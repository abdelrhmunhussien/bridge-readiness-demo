"""HMAC-SHA256 signatures for evidence items and criterion links.

The server signs everything it issues so a browser cannot forge a higher trust
level or add links. Canonical form: JSON with sorted keys, compact separators,
UTF-8. Evidence excludes ``signature`` and ``userApproved`` (the client may flip
approval); links exclude ``signature``. The trust level is always recomputed
from the source type before signing or verifying.

Key: ``EVIDENCE_SIGNING_KEY``. If unset, a random key generated once per process
is used (signatures then do not survive a restart). The key is never logged.
"""

import hashlib
import hmac
import json
import os
import secrets

from models.evidence import CriterionLink, EvidenceItem, trust_level_for


_PROCESS_KEY = secrets.token_bytes(32)
_EVIDENCE_FIELDS = ("id", "claim", "category", "sourceType", "sourceRef", "quote", "trustLevel")
_LINK_FIELDS = ("criterionId", "evidenceId", "quote")


class SignatureError(ValueError):
    """An item or link did not verify. The public message is fixed by the route."""


def _key() -> bytes:
    configured = os.environ.get("EVIDENCE_SIGNING_KEY", "")
    return configured.encode("utf-8") if configured else _PROCESS_KEY


def _canonical(payload: dict) -> bytes:
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def _mac(payload: dict) -> str:
    return hmac.new(_key(), _canonical(payload), hashlib.sha256).hexdigest()


def _evidence_payload(item: EvidenceItem) -> dict:
    data = {field: getattr(item, field) for field in _EVIDENCE_FIELDS}
    data["trustLevel"] = trust_level_for(item.sourceType)
    return data


def _link_payload(link: CriterionLink, role_id: str) -> dict:
    # Bound to the role so a link signed for one role cannot be replayed on another
    # role that happens to share a criterion id. roleId is not part of the JSON shape.
    data = {field: getattr(link, field) for field in _LINK_FIELDS}
    data["roleId"] = role_id
    return data


def sign_evidence(item: EvidenceItem) -> EvidenceItem:
    """Return a copy with the server trust level and a fresh signature."""
    item = item.model_copy(update={"trustLevel": trust_level_for(item.sourceType)})
    return item.model_copy(update={"signature": _mac(_evidence_payload(item))})


def sign_link(link: CriterionLink, role_id: str) -> CriterionLink:
    return link.model_copy(update={"signature": _mac(_link_payload(link, role_id))})


def evidence_signature_valid(item: EvidenceItem) -> bool:
    return bool(item.signature) and hmac.compare_digest(item.signature, _mac(_evidence_payload(item)))


def link_signature_valid(link: CriterionLink, role_id: str) -> bool:
    return bool(link.signature) and hmac.compare_digest(link.signature, _mac(_link_payload(link, role_id)))


def verify_evidence(items: list[EvidenceItem]) -> None:
    if not all(evidence_signature_valid(item) for item in items):
        raise SignatureError("evidence")


def verify_links(links: list[CriterionLink], role_id: str) -> None:
    if not all(link_signature_valid(link, role_id) for link in links):
        raise SignatureError("link")
