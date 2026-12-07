"""Storage for market signals, requirement proposals and approved requirement-set versions.

PROJECT_BRIEF.md "Market signals contract". Chosen like the saved-analysis store:
``BRIDGE_MEMORY_STORE=true`` → ``InMemoryMarketStore`` (lost on restart; tests);
all three Supabase variables → ``SupabaseMarketStore`` on the tables of
``supabase/migrations/20261120000000_market_signals.sql``; otherwise None (503).

Every Supabase call uses the service role: signals and proposals have no user grant
at all, and only the backend writes approved versions. Nothing here logs.

The approved versions are also cached in ``data.requirement_sets`` so the
synchronous ``load_role_catalogue()`` can overlay them; ``refresh_overlay`` keeps
that cache in step with the store.
"""

import time
from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

from fastapi import HTTPException
from pydantic import ValidationError

from data.requirement_sets import (
    Criterion, MarketSignal, RequirementSet, clear_runtime_requirement_sets, set_runtime_requirement_sets,
)
from models.market import RequirementProposal
from services import store as storage


class DuplicateSignal(storage.StoreError):
    pass


class VersionConflict(storage.StoreError):
    """Another approval already created this role's next version."""


@dataclass(frozen=True)
class StoredVersion:
    requirement_set: RequirementSet
    proposal_id: str | None
    approved_by: str | None


class MarketStore(Protocol):
    async def add_signal(self, signal: MarketSignal) -> None: ...
    async def signals(self, role_id: str | None = None) -> list[MarketSignal]: ...     # oldest first
    async def save_proposal(self, proposal: RequirementProposal) -> None: ...          # upsert on id
    async def get_proposal(self, proposal_id: str) -> RequirementProposal | None: ...
    async def proposals(self, role_id: str | None = None) -> list[RequirementProposal]: ...  # oldest first
    async def add_version(self, version: StoredVersion) -> None: ...                  # VersionConflict
    async def versions(self) -> list[StoredVersion]: ...


# --------------------------------------------------------------------------- memory

class InMemoryMarketStore:
    def __init__(self) -> None:
        self._signals: dict[str, MarketSignal] = {}
        self._proposals: dict[str, RequirementProposal] = {}
        self._versions: dict[tuple[str, int], StoredVersion] = {}

    async def add_signal(self, signal: MarketSignal) -> None:
        if signal.id in self._signals:
            raise DuplicateSignal()
        self._signals[signal.id] = signal.model_copy(deep=True)

    async def signals(self, role_id: str | None = None) -> list[MarketSignal]:
        return [s.model_copy(deep=True) for s in self._signals.values() if role_id is None or s.role == role_id]

    async def save_proposal(self, proposal: RequirementProposal) -> None:
        self._proposals[proposal.id] = proposal.model_copy(deep=True)

    async def get_proposal(self, proposal_id: str) -> RequirementProposal | None:
        proposal = self._proposals.get(proposal_id)
        return proposal.model_copy(deep=True) if proposal else None

    async def proposals(self, role_id: str | None = None) -> list[RequirementProposal]:
        return [p.model_copy(deep=True) for p in self._proposals.values() if role_id is None or p.roleId == role_id]

    async def add_version(self, version: StoredVersion) -> None:
        key = (version.requirement_set.role_id, version.requirement_set.version)
        if key in self._versions:
            raise VersionConflict()
        self._versions[key] = version

    async def versions(self) -> list[StoredVersion]:
        return list(self._versions.values())


# --------------------------------------------------------------------------- Supabase

_SIGNAL_COLUMNS = "id,role_id,region,observation,contributor,observed_on,source,skills,criterion_ids"
_PROPOSAL_COLUMNS = ("id,role_id,region,base_version,created_on,signal_ids,changes,proposed_criteria,rationale,"
                     "status,approved_version,approved_by,approved_on")
_VERSION_COLUMNS = ("role_id,version,changed_on,change_note,criteria,signal_count,source_urls,market_signal_ids,"
                    "proposal_id,approved_by")


def signal_to_row(signal: MarketSignal) -> dict:
    return {"id": signal.id, "role_id": signal.role, "region": signal.region, "observation": signal.observation,
            "contributor": signal.contributor, "observed_on": signal.observed_on.isoformat(),
            "source": signal.source, "skills": list(signal.skills), "criterion_ids": list(signal.criterion_ids)}


def signal_from_row(row: dict) -> MarketSignal:
    return MarketSignal(id=row["id"], role=row["role_id"], region=row["region"], observation=row["observation"],
                        contributor=row["contributor"], observed_on=row["observed_on"], source=row["source"],
                        skills=row.get("skills") or [], criterion_ids=row.get("criterion_ids") or [])


def proposal_to_row(proposal: RequirementProposal) -> dict:
    data = proposal.model_dump(mode="json")
    return {"id": data["id"], "role_id": data["roleId"], "region": data["region"],
            "base_version": data["baseVersion"], "created_on": data["createdOn"], "signal_ids": data["signalIds"],
            "changes": data["changes"], "proposed_criteria": data["proposedCriteria"],
            "rationale": data["rationale"], "status": data["status"],
            "approved_version": data["approvedVersion"], "approved_by": data["approvedBy"],
            "approved_on": data["approvedOn"]}


def proposal_from_row(row: dict) -> RequirementProposal:
    return RequirementProposal(
        id=row["id"], roleId=row["role_id"], region=row.get("region"), baseVersion=row["base_version"],
        createdOn=row["created_on"], signalIds=row.get("signal_ids") or [], changes=row.get("changes") or [],
        proposedCriteria=row.get("proposed_criteria") or [], rationale=row["rationale"], status=row["status"],
        approvedVersion=row.get("approved_version"), approvedBy=row.get("approved_by"),
        approvedOn=row.get("approved_on"),
    )


def version_to_row(version: StoredVersion) -> dict:
    rs = version.requirement_set
    return {"role_id": rs.role_id, "version": rs.version, "changed_on": rs.changed_on.isoformat(),
            "change_note": rs.change_note, "criteria": [c.model_dump(mode="json") for c in rs.criteria],
            "signal_count": len(rs.market_signal_ids), "source_urls": [str(url) for url in rs.source_urls],
            "market_signal_ids": list(rs.market_signal_ids), "proposal_id": version.proposal_id,
            "approved_by": version.approved_by}


def version_from_row(row: dict) -> StoredVersion:
    rs = RequirementSet(
        role_id=row["role_id"], version=row["version"], changed_on=row["changed_on"],
        change_note=row["change_note"], source_urls=row.get("source_urls") or [],
        market_signal_ids=row.get("market_signal_ids") or [],
        criteria=[Criterion.model_validate(item) for item in row.get("criteria") or []],
    )
    return StoredVersion(requirement_set=rs, proposal_id=row.get("proposal_id"), approved_by=row.get("approved_by"))


class SupabaseMarketStore:
    """The three market tables through the shared PostgREST client, always with the service role.

    Values placed in filters are role-id slugs or proposal ids checked by the routes'
    path patterns, never free text.
    """

    def __init__(self, client: storage.PostgrestClient) -> None:
        self._client = client

    async def _rows(self, table: str, params: dict) -> list[dict]:
        return await self._client.request("GET", table, params=params)

    async def add_signal(self, signal: MarketSignal) -> None:
        try:
            await self._client.request("POST", "market_signals", body=signal_to_row(signal), prefer="return=minimal")
        except storage.StoreConflict:
            raise DuplicateSignal() from None

    async def signals(self, role_id: str | None = None) -> list[MarketSignal]:
        params = {"select": _SIGNAL_COLUMNS, "order": "created_at.asc,id.asc", "limit": "5000"}
        if role_id is not None:
            params["role_id"] = f"eq.{role_id}"
        return _parse(signal_from_row, await self._rows("market_signals", params))

    async def save_proposal(self, proposal: RequirementProposal) -> None:
        await self._client.request(
            "POST", "requirement_proposals", params={"on_conflict": "id"},
            prefer="resolution=merge-duplicates,return=minimal", body=proposal_to_row(proposal),
        )

    async def get_proposal(self, proposal_id: str) -> RequirementProposal | None:
        rows = await self._rows("requirement_proposals",
                                {"select": _PROPOSAL_COLUMNS, "id": f"eq.{proposal_id}", "limit": "1"})
        parsed = _parse(proposal_from_row, rows)
        return parsed[0] if parsed else None

    async def proposals(self, role_id: str | None = None) -> list[RequirementProposal]:
        params = {"select": _PROPOSAL_COLUMNS, "order": "created_at.asc,id.asc", "limit": "1000"}
        if role_id is not None:
            params["role_id"] = f"eq.{role_id}"
        return _parse(proposal_from_row, await self._rows("requirement_proposals", params))

    async def add_version(self, version: StoredVersion) -> None:
        # Plain insert: the (role_id, version) primary key turns a race into a 409.
        try:
            await self._client.request("POST", "requirement_set_versions", body=version_to_row(version),
                                       prefer="return=minimal")
        except storage.StoreConflict:
            raise VersionConflict() from None

    async def versions(self) -> list[StoredVersion]:
        rows = await self._rows("requirement_set_versions",
                                {"select": _VERSION_COLUMNS, "order": "role_id.asc,version.asc", "limit": "5000"})
        return _parse(version_from_row, rows)


def _parse(convert, rows: list[dict]) -> list:
    try:
        return [convert(row) for row in rows]
    except (KeyError, TypeError, ValueError, ValidationError):
        raise storage.StoreUnavailable() from None


# --------------------------------------------------------------------------- selection

_memory_market_store: InMemoryMarketStore | None = None


@lru_cache(maxsize=4)
def _supabase_market_store(url: str, anon_key: str, service_key: str) -> SupabaseMarketStore:
    return SupabaseMarketStore(storage.PostgrestClient(url, anon_key, service_key))


def configured_market_store() -> MarketStore | None:
    global _memory_market_store
    if storage.memory_store_enabled():
        if _memory_market_store is None:
            _memory_market_store = InMemoryMarketStore()
        return _memory_market_store
    settings = storage.supabase_settings()
    return _supabase_market_store(*settings) if settings else None


def reset_memory_market_store() -> None:
    """Tests: drop the in-memory store and the cached overlay."""
    global _memory_market_store
    _memory_market_store = None
    reset_overlay()


async def require_market_store() -> MarketStore:
    """FastAPI dependency: the configured store, or 503 ``Saving is not configured.``."""
    store = configured_market_store()
    if store is None:
        raise HTTPException(503, storage.NOT_CONFIGURED)
    return store


# --------------------------------------------------------------------------- overlay cache

OVERLAY_TTL_SECONDS = 30.0
OVERLAY_RETRY_SECONDS = 5.0

_overlay = {"store": None, "next_load": 0.0}


def reset_overlay() -> None:
    _overlay["store"] = None
    _overlay["next_load"] = 0.0
    clear_runtime_requirement_sets()


async def refresh_overlay(*, force: bool = False, store: MarketStore | None = None) -> None:
    """Load approved versions from the store into the catalogue overlay.

    Supabase: at most every 30 s unless forced. Memory: every call (no I/O). No store:
    no overlay. On a failed load the last loaded versions stay (retry in 5 s); a store
    that never loaded serves none, so another store's versions are never shown.
    """
    store = store if store is not None else configured_market_store()
    if store is None:
        if _overlay["store"] is not None:
            reset_overlay()
        return
    now = time.monotonic()
    same = _overlay["store"] is store
    memory = isinstance(store, InMemoryMarketStore)
    if same and not force and not memory and now < _overlay["next_load"]:
        return
    if not same:
        clear_runtime_requirement_sets()
        _overlay["store"] = store
    try:
        stored = await store.versions()
    except storage.StoreError:
        _overlay["next_load"] = now + OVERLAY_RETRY_SECONDS
        return
    set_runtime_requirement_sets([item.requirement_set for item in stored])
    _overlay["next_load"] = now + OVERLAY_TTL_SECONDS


async def overlay_middleware(request, call_next):
    """Keep the overlay fresh before any API request reads the role catalogue."""
    if request.url.path.startswith("/api/"):
        await refresh_overlay()
    return await call_next(request)
