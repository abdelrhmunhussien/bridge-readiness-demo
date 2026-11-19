# Adaptive market-signal engine

Demo step 8 ("the company's requirements change, and the plan updates with what
changed and why") and AGENTS.md section 5 "Change-driven updates". The contract is
PROJECT_BRIEF.md "Market signals contract"; this file is the operator walkthrough.

Recorded recruiter, engineer, mentor or alumni observations become a reviewed,
versioned requirement set. It is deterministic (`market-signals-v1`): no AI call,
and nothing changes for students until a person approves a proposal.

## Invariants

- A `MarketSignal` is an observation, not an instruction. `observation` is shown to
  the operator and is never parsed. Only structured `skills` and `criterionIds` can
  support a change.
- Explicit `criterionIds` are authoritative: a broad skill tag cannot spread one
  signal across duplicated or overlapping criteria.
- At least `minMentions` signals (default 2) must support a change.
- Existing non-mandatory weights move by +1, capped at 5. New criteria are
  non-mandatory and start at weight 1. Nothing is removed or down-weighted.
- Mandatory criteria, rules and eligibility are never changed by a market signal.
- Approval appends a new version (the role's current version + 1). Past versions
  stay for diffs. A stale proposal is refused and marked `stale`.
- Signals, proposals and reviewer names are operator-only. The public list
  (`GET /api/roles/{roleId}/requirement-sets`) shows only versions, dates, criteria,
  the change note and how many signals supported each version.

## Where things live

| What | Where |
| --- | --- |
| Rules | `services/market_analysis.py` |
| Storage and the catalogue overlay | `services/market_store.py` |
| Endpoints | `routes/market.py` |
| Operator check | `services/admin.py` (same as badge revocation) |
| Database | `supabase/migrations/20261120000000_market_signals.sql` |
| CLI | `scripts/market_admin.py` |
| Student UI | `frontend/src/app/components/bridge/RequirementUpdates.tsx` (report and /path) |

Approved versions are stored, not kept in process memory: with Supabase they
survive restarts and are shared by every backend instance. `load_role_catalogue()`
overlays them on `data/requirement_sets.py`, so `/api/roles`, `/api/analyze`,
`/api/score`, saved analyses, progression, mentor matching and badges all see the
same current version.

## Admin access

There is one operator mechanism: header `X-Bridge-Admin-Secret` equal to
`BRIDGE_ADMIN_SECRET` (at least 32 bytes). Unset or shorter → 503; missing or
wrong → 403. There is no loopback exception: behind the Next.js proxy every
request reaches FastAPI from 127.0.0.1, so the client address proves nothing.
The operator endpoints are not in the frontend proxy allowlist, so the browser
cannot reach them at all; call FastAPI directly.

```sh
export BRIDGE_ADMIN_SECRET="$(.venv/bin/python -c 'import secrets; print(secrets.token_urlsafe(48))')"
```

Set the same value in the backend's environment. Never put it in a `NEXT_PUBLIC_`
variable or in the frontend.

## Storage

- `BRIDGE_MEMORY_STORE=true`: in memory (local runs and tests). Lost on restart.
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` set: Supabase,
  after the migration above has been applied. All calls use the service role.
- Neither: the operator endpoints return 503 `"Saving is not configured."`; students
  see the data-file versions.

The backend reloads approved versions at most every 30 seconds (and right after an
approval). If Supabase cannot be read it keeps the versions it last loaded.

## Local demo

Start the API from the repository root with the in-memory store:

```sh
BRIDGE_MEMORY_STORE=true BRIDGE_ADMIN_SECRET="$BRIDGE_ADMIN_SECRET" \
EVIDENCE_SIGNING_KEY="$(.venv/bin/python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
.venv/bin/python -m uvicorn routes.analyze_readiness:app --host 127.0.0.1 --port 8010
```

Write the signals to a file. `observedOn` must be today in Cairo or earlier, and
`contributor` is a role and organisation, not a private name unless the person
consented:

```json
[
  {
    "id": "signal-demo-1",
    "role": "amazon-10597471",
    "region": "Cairo, Egypt",
    "observation": "Excel and business English are used daily.",
    "contributor": "Hiring manager, e-commerce",
    "observedOn": "2026-11-19",
    "source": "interview, 2026-11-19",
    "skills": ["Microsoft Excel", "Business English"],
    "criterionIds": ["microsoft-excel", "business-english"]
  },
  {
    "id": "signal-demo-2",
    "role": "amazon-10597471",
    "region": "Cairo, Egypt",
    "observation": "Daily spreadsheet reporting to vendors in English.",
    "contributor": "Account manager, e-commerce",
    "observedOn": "2026-11-19",
    "source": "interview, 2026-11-19",
    "skills": ["Microsoft Excel", "Business English"],
    "criterionIds": ["microsoft-excel", "business-english"]
  }
]
```

Then:

```sh
export BRIDGE_API_URL=http://127.0.0.1:8010
python scripts/market_admin.py add-signal signals.json
python scripts/market_admin.py propose --role amazon-10597471 --region "Cairo, Egypt"
python scripts/market_admin.py list proposals --role amazon-10597471
python scripts/market_admin.py approve <proposal-id> --reviewer "Your name" \
  --note "Two hiring conversations in Nov 2026 stressed Excel and business English."
python scripts/market_admin.py versions --role amazon-10597471
```

The approval note becomes the public `changeNote` (10 to 500 characters): students
read it, so no private names and no confidential employer details.

After approval, `GET /api/roles` shows the new `requirementVersion`. In the report
and on /path, a student whose analysis used the older version sees "Requirements
updated on {date}" with what changed and a "Re-check with the new requirements"
button. Links signed for the previous version are rejected by `/api/score`, and a
badge tied to it reads `renewal_due`.

## Current limits

- A proposal can filter signals by region, but the approved version applies to the
  whole role (`appliesTo: "role"`). Region-specific requirement sets are a later
  data-model change.
- Arabic-only skill tags become new criteria with a stable `market-<hash>` id and an
  Arabic label; reference existing criteria by `criterionIds` for precise reweighting.
- If someone later hand-adds a version to `data/requirement_sets.py` with the same
  number as an approved one, the data file wins and the approved version (and any
  after it) stops being overlaid. Add hand-edited versions above the latest approved one.
- There is no admin UI (AGENTS.md section 9); the CLI is the operator tool.
