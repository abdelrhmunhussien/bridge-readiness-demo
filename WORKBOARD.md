# Workboard

Who owns what, so two agents never do the same job. Agreed on 2026-11-18.

Owners: **opencode**, **claude** (Claude Code), **humans** (Abdelrhman and Rana).

## Tasks

| # | Task | Owner | Files you may change | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Home page performance | opencode | `frontend/src/app/components/bridge/Landing.tsx`, `BridgeScene.tsx`, `BridgeSceneBoundary.tsx`, `motionFeatures.ts`, `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css` | Lighthouse mobile Performance ≥ 85 and total blocking time < 300 ms on a production build | Code merged (`b0a3f99`): 3D on desktop/laptop only (mouse or trackpad, ≥ 1024 px, ≥ 4 cores), still poster on phones and tablets, as agreed with Abdelrhman. Lighthouse number not yet measured |
| 2 | Rename "Save as readiness evidence" to "Save to this browser" (it does not change Readiness) | opencode | `frontend/src/app/interview/page.tsx`, `frontend/src/app/components/InterviewReport.tsx` | No label claims the answer changes Readiness | Done by claude (same wording as opencode's uncommitted change, so they merge cleanly) |
| 3 | Rate limit and usage logs (counts and timings only; never CV, answer or transcript text) | claude | new `services/usage.py`, `routes/*.py`, `tests/` | Excess calls get 429; logs contain no user text | Done (branch `feat/rate-limit`) |
| 4 | Interview answer becomes a signed `demonstrated` EvidenceItem | claude | `models/evidence.py`, `services/evidence_signing.py`, `routes/interview.py`, `models/interview.py`, `tests/` | A reviewed answer can raise Readiness through `/api/score` | Done on `backend/sprint` (2026-11-19): content-judged answers become signed `demonstrated` items; frontend still needs an approve step |
| 5 | Save analyses and sharing endpoints (Supabase) | claude | new `services/store.py`, new `routes/shares.py`, `supabase/migrations/`, `tests/` | A learner can share with a mentor or company and revoke it | Done on `backend/sprint` (2026-11-19): saved analyses, sharing, revoke, badges table. Migrations not yet applied to a real Supabase project |
| 6 | Sign-in pages and forwarding the token to FastAPI | claude | new `frontend/src/app/(auth)/*`, `frontend/src/lib/server/backend.ts` | Sign-in works and `/api/me` returns the role. Also: on every forward to FastAPI (Day 1 and interview proxies) send `X-Bridge-Client-IP` (the visitor's IP) and `X-Bridge-Proxy-Secret` (`BRIDGE_PROXY_SECRET`, server-only), so rate limits count each visitor | Done on `frontend/integration` (2026-11-19): allowlisted catch-all proxy, headers on every forward, email + password sign-in, role from `/api/me`, typed client (see "Frontend wiring" in `FRONTEND_HANDOFF.md`). Real sign-in still to be tested with a real account |
| 7 | Candidate roles in the new `RoleSeed` / `RequirementSet` format, all marked `unverified` | opencode | new `data/candidates/` folder only | A list ready for humans to check | To do |
| 8 | Check candidate roles against the official source and sign off | humans | `data/opportunities.py`, `data/requirement_sets.py` | 5 to 10 real tech internship or entry-level roles, each with a reviewer name and check date | To do |
| 9 | Labelled CV set and a script that measures each AI step | claude | new `evals/` folder | One accuracy number per AI step | Done on `backend/sprint` (2026-11-19): `python -m evals.run`. Synthetic cases only; no live numbers yet |
| 10 | Workplace simulation scenarios (customer escalation, production incident, priority trade-off) and a scenario picker | opencode | `data/scenarios/*_sim.json`, `frontend/src/app/interview/page.tsx` | Scenarios load and are selectable | Done (`09b9809`) |
| 11 | GitHub evidence and missing-from-CV suggestions | claude | `services/github_evidence.py`, `services/missing_from_cv.py`, `routes/evidence_sources.py`, `tests/` | GitHub items come out `verified` and signed; unmatched items become suggestions | Done on `backend/sprint` (2026-11-19) |
| 12 | Decode a pasted job posting into an unverified draft requirement set | claude | `services/decode.py`, `routes/decode.py`, `models/decode.py`, `tests/` | Every kept criterion has a verbatim quote; weights come from code; never shown as a checked role | Done on `backend/sprint` (2026-11-19) |
| 13 | Pilot badges: issue, page, visibility, revoke | claude | `models/badges.py`, `services/badges.py`, `routes/badges.py`, `tests/` | Only verified or demonstrated evidence earns a badge | Done on `backend/sprint` (2026-11-19), stored in Supabase `public.badges` |
| 14 | Repository proof and automated pre-check | claude | `services/github_evidence.py`, `services/precheck.py`, `routes/precheck.py`, `routes/evidence_sources.py`, `tests/` | Repo facts come out `verified` for the learner's own account only; the pre-check never raises a trust level | Done on `backend/sprint` (2026-11-19) |
| 15 | Progression and the two-lens role list | claude | `services/progression.py`, `routes/progression.py`, `tests/` | Evidence carries to checked roles through skill tags, labelled as an estimate | Done on `backend/sprint` (2026-11-19). Lists are empty until task 8 checks real roles |
| 16 | Mentor review queue | claude | `routes/review_requests.py`, `services/store.py`, `routes/plan.py`, `supabase/migrations/20261119030000_review_requests.sql`, `tests/` | Only the addressed mentor sees a request; completion goes through the backend only | Done on `backend/sprint` (2026-11-19) |
| 17 | Wire the frontend to the new endpoints (see `FRONTEND_HANDOFF.md`) | frontend model, after task 6 | `frontend/` | Every screen in the handoff uses real API data | To do |

## Rules

1. Start every task from the latest `buildcamp`: `git fetch origin && git switch -c feat/<task> origin/buildcamp`.
2. Change only the files listed for your task. If you need someone else's file, ask in the chat first.
3. New or changed endpoints go into `PROJECT_BRIEF.md` before code (AGENTS.md section 9).
4. Before merging: backend tests, `npm run lint` and `npm run build` pass, and the other owner reviews.
5. Nothing is marked `verified` without a named human reviewer and the date they checked the primary source.
6. Update the Status column in this file when you start or finish a task.
