# Workboard

Who owns what, so two agents never do the same job. Agreed on 2026-11-18.

Owners: **opencode**, **claude** (Claude Code), **humans** (Abdelrhman and Rana).

## Tasks

| # | Task | Owner | Files you may change | Done when | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Home page performance | opencode | `frontend/src/app/components/bridge/Landing.tsx`, `BridgeScene.tsx`, `BridgeSceneBoundary.tsx`, `motionFeatures.ts`, `frontend/src/app/layout.tsx`, `frontend/src/app/globals.css` | Lighthouse mobile Performance ≥ 85 and total blocking time < 300 ms on a production build | Code merged (`b0a3f99`): 3D on desktop/laptop only (mouse or trackpad, ≥ 1024 px, ≥ 4 cores), still poster on phones and tablets, as agreed with Abdelrhman. Lighthouse number not yet measured |
| 2 | Rename "Save as readiness evidence" to "Save to this browser" (it does not change Readiness) | opencode | `frontend/src/app/interview/page.tsx`, `frontend/src/app/components/InterviewReport.tsx` | No label claims the answer changes Readiness | Done by claude (same wording as opencode's uncommitted change, so they merge cleanly) |
| 3 | Rate limit and usage logs (counts and timings only; never CV, answer or transcript text) | claude | new `services/usage.py`, `routes/*.py`, `tests/` | Excess calls get 429; logs contain no user text | Done (branch `feat/rate-limit`) |
| 4 | Interview answer becomes a signed `demonstrated` EvidenceItem | claude | `models/evidence.py`, `services/evidence_signing.py`, `routes/interview.py`, `models/interview.py`, `tests/` | A reviewed answer can raise Readiness through `/api/score` | To do |
| 5 | Save analyses and sharing endpoints (Supabase) | claude | new `services/store.py`, new `routes/shares.py`, `supabase/migrations/`, `tests/` | A learner can share with a mentor or company and revoke it | To do |
| 6 | Sign-in pages and forwarding the token to FastAPI | opencode, after task 1 | new `frontend/src/app/(auth)/*`, `frontend/src/lib/server/backend.ts` | Sign-in works and `/api/me` returns the role. Also: on every forward to FastAPI (Day 1 and interview proxies) send `X-Bridge-Client-IP` (the visitor's IP) and `X-Bridge-Proxy-Secret` (`BRIDGE_PROXY_SECRET`, server-only), so rate limits count each visitor | Waiting |
| 7 | Candidate roles in the new `RoleSeed` / `RequirementSet` format, all marked `unverified` | opencode | new `data/candidates/` folder only | A list ready for humans to check | To do |
| 8 | Check candidate roles against the official source and sign off | humans | `data/opportunities.py`, `data/requirement_sets.py` | 5 to 10 real tech internship or entry-level roles, each with a reviewer name and check date | To do |
| 9 | Labelled CV set and a script that measures each AI step | claude | new `evals/` folder | One accuracy number per AI step | To do |
| 10 | Workplace simulation scenarios (customer escalation, production incident, priority trade-off) and a scenario picker | opencode | `data/scenarios/*_sim.json`, `frontend/src/app/interview/page.tsx` | Scenarios load and are selectable | Done (`09b9809`) |

## Rules

1. Start every task from the latest `buildcamp`: `git fetch origin && git switch -c feat/<task> origin/buildcamp`.
2. Change only the files listed for your task. If you need someone else's file, ask in the chat first.
3. New or changed endpoints go into `PROJECT_BRIEF.md` before code (AGENTS.md section 9).
4. Before merging: backend tests, `npm run lint` and `npm run build` pass, and the other owner reviews.
5. Nothing is marked `verified` without a named human reviewer and the date they checked the primary source.
6. Update the Status column in this file when you start or finish a task.
