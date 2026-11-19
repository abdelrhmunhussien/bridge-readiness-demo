# Frontend handoff: wiring the UI to the BRIDGE backend

For the model or person building the frontend in `frontend/` (Next.js 16, React 19, Tailwind 4).
Backend branch: `backend/sprint`. Written 2026-11-19.

## Where the exact shapes are

- **`docs/openapi.json`**: the machine-readable schema for every endpoint (request bodies, responses, field types). Regenerate it after backend changes:
  `python -c "import json; from routes.analyze_readiness import app; json.dump(app.openapi(), open('docs/openapi.json','w'), indent=1, ensure_ascii=False)"`
- **`PROJECT_BRIEF.md`**: the contract for each endpoint, with the rules behind it and every error message. The table below names the section for each endpoint.
- If this file and `PROJECT_BRIEF.md` disagree, `PROJECT_BRIEF.md` wins.

One schema caveat: `username` on `/api/evidence/github-repo` and `/api/plan/precheck` shows as optional in OpenAPI, but it is **required**. A missing one returns 422 "Enter your GitHub username.".

## Rules the UI must keep

1. **The browser calls only same-origin `/api/*` routes in `frontend/src/app/api/`.** Those forward to FastAPI through `frontend/src/lib/server/backend.ts`. Never call FastAPI directly, and never put a secret in a `NEXT_PUBLIC_` variable.
2. **The UI computes nothing.** Trust levels, Fit, Readiness, eligibility, the top gap, rankings, badge eligibility and pre-check results all come from the API. Show them as returned.
3. **Evidence and links carry a `signature`.** Send them back exactly as received. The only field the UI may change on an evidence item is `userApproved`.
4. **Labels:**
   - Every number or name on the landing page is labelled "Illustration".
   - A decoded posting is always shown as "Unverified draft".
   - A carried readiness number (`basis: "carried"`) is shown as an estimate, never as an analysed score.
   - The footer always reads "This is a readiness measure, not a hiring prediction."
   - A role's company is its **employer and source, never its checker** (see "Roles, analysis, what-if").
   - A role with `type: "experienced_job"` is always labelled as experienced, never as entry-level or an internship.
5. **No ranking of people anywhere.** No reviewer sign-off without a signed-in mentor account. No job listings from web search. No share links without sign-in, except a badge the holder set to `link`.
6. **Errors:** show the API's `detail` string as it is. Handle loading, empty, error, 401 (signed out), 404, 409, 422, 429 (show `Retry-After`) and 503 ("Saving is not configured." means the backend has no Supabase yet, so show saving as unavailable rather than broken).

## Proxy work needed first (WORKBOARD task 6)

Most new endpoints have no proxy route yet; `frontend/src/app/api/` has only the Day 1, interview, plan and tracks routes. For each endpoint below, add a route that:
- forwards `Authorization: Bearer <Supabase access token>` when the user is signed in (most new endpoints need it);
- sends `X-Bridge-Client-IP` and `X-Bridge-Proxy-Secret` (`BRIDGE_PROXY_SECRET`, server-only) so rate limits count each visitor;
- uses `FAST_TIMEOUT_MS` for code-only endpoints and `AI_TIMEOUT_MS` for AI ones;
- never forwards `X-Bridge-Admin-Secret`. Badge revoke is an operator action and gets no browser route.

## Endpoints by screen

Auth column: `-` none, `learner`, `mentor`, `mentor/company`, `any` = any signed-in user. AI = calls the AI provider (slow, rate-limited). GH = calls GitHub (rate-limited).

### Evidence (add sources, approve claims)

| Endpoint | Auth | Cost | Contract section |
|---|---|---|---|
| `POST /api/evidence/cv` (multipart) | - | AI | Day 1 contract |
| `POST /api/evidence/linkedin-pdf` (multipart) | - | AI | Day 1 contract |
| `POST /api/evidence/github` `{username}` | - | GH | Evidence sources contract |
| `POST /api/evidence/github-repo` `{repoUrl, username}` | - | GH | Evidence sources contract |
| `POST /api/evidence/missing-from-cv` `{evidence[]}` | - | code | Evidence sources contract |

- GitHub items come back `verified` with `userApproved: false`. Wording says activity or presence, never mastery; keep that wording.
- Since `readiness-v2`, a GitHub item earns credit only when it backs an approved CV or manual claim. Unmatched ones are the "Add this to your CV." suggestions from `/api/evidence/missing-from-cv` and score nothing; that screen and `/api/score` use the same matcher.
- `github-repo` may return zero items plus `notes[]`: a fork, an empty repo, or no commits by this account. Show the note.
- Missing-from-CV gives `suggestions[]` ("Add this to your CV."), `disagreements[]` ("Sources disagree, please check.") and per-claim `effectiveTrustLevel`. Show disagreements neutrally, never as fraud.

### Roles, analysis, what-if

| Endpoint | Auth | Cost | Contract section |
|---|---|---|---|
| `GET /api/roles` | - | code | Day 1 contract |
| `POST /api/analyze` | - | AI | Day 1 contract |
| `POST /api/score` | - | code | Day 1 contract |
| `POST /api/opportunities/decode` `{text}` | - | AI | Decode contract |

- Decode returns `draft.status: "unverified"` and `checkedOn: null`. It is never a checked role and is never added to the role list.
- `GET /api/roles` now returns 12 real postings (Amazon, Jumia, Anyone AI, Decima International), each checked by the project owner against the official posting on 2026-11-18. Their confidence reads `primary_source_checked` through 18 Dec 2026 and `check_outdated` from 19 Dec 2026, by design, until they are checked again. Show whatever status comes back.

**Employer attribution (approved wording).** Each `RoleSummary` has `employer { name, legalEntity, logoPath, careersHost }`, `postingId` and `sourceUrl`. Render a role card's provenance like this:

```
[logo] Amazon · Supply Chain Analyst
Official posting on amazon.jobs ↗ · Posting 10575522
Checked against the official posting on 18 Nov 2026
```

- `[logo]` is `<img src={employer.logoPath} alt="">` next to the visible `employer.name`. The files are in `frontend/public/logos/` (`amazon.ico`, `jumia.png`, `anyone-ai.png`, `decima.png`) and are served same-origin from `/logos/<file>`. **Never hotlink a company's own servers** and never fetch a logo at runtime.
- "Official posting on `employer.careersHost` ↗" links to `sourceUrl` (opens in a new tab, `rel="noopener noreferrer"`). When `careersHost` is a hiring-board host (`job-boards.eu.greenhouse.io`, `job-boards.greenhouse.io`, `jobs.ashbyhq.com`), show it as "Official posting on {employer.name}'s job board ↗" instead of the raw host. Never add "by {company}" after "Checked".
- "Posting `postingId`" is the employer's own id, as on the posting. `employer.legalEntity` (e.g. "Souq.com for E-Commerce LLC") may be shown as secondary text on the role page.
- "Checked against the official posting on `confidence.checkedOn`" is BRIDGE's own check, formatted as a date. With `check_outdated` say "Last checked against the official posting on …" instead.
- **Employer ≠ checker.** The company did not check anything for BRIDGE and does not endorse it. Never write "checked by Amazon", "verified by Amazon", "Amazon verified", "partner", "trusted by" or anything implying the company endorses BRIDGE. No endpoint returns who checked a role; do not invent one.
- `employer` is `null` for dev fixtures and for analyses saved before this change: fall back to `company` with no logo.

### Progression and top opportunities

| Endpoint | Auth | Cost | Contract section |
|---|---|---|---|
| `GET /api/opportunities?lens=goal&targetRoleId=` | - | code | Progression contract |
| `POST /api/opportunities` `{lens, currentRoleId, evidence, links, targetRoleId?}` | - | code | Progression contract |
| `POST /api/progression` `{currentRoleId, evidence, links, targetRoleId?}` | - | code | Progression contract |

- Two groups: "Fits you now" (`lens: "now"`) and "Moves you toward your target" (`lens: "goal"`).
- Only human-checked roles appear, and each shows its check status and date. The 12 checked roles fill these lists; still keep an honest empty state (for example once the checks go stale on 19 Dec 2026, every role becomes `check_outdated` and the lists are empty).
- **Experienced roles** (`type: "experienced_job"`: "Pricing Strategy Manager, MEATR DSP" and "Program Planning & Scheduling Lead (Part-time)") never appear in "Fits you now"; the backend already removes them. They can appear in "Moves you toward your target" and in `/api/progression` (`ProgressionRole.type`, `current.type`): label them "Experienced role" there.
- `carriedCriteria[]` shows which verified skills carry to another role. This is the "your bridge extends" beat.

### Interview practice

| Endpoint | Auth | Cost | Contract section |
|---|---|---|---|
| `GET /api/interview/scenarios`, `/scenarios/{id}` | - | code | Interview practice contract |
| `POST /api/interview/transcribe` | - | AI | Interview practice contract |
| `POST /api/interview/analyze` | - | AI | Interview practice + Trust layer contract |

- **New:** `TurnReport.evidence[]` plus `evidenceStatus` (`proposed | not_eligible | unavailable`).
- **New:** each `TurnReport.competencies[]` entry has `judgedBy` (`llm | heuristic`). Under `interview-evidence-v2` a `mixed` answer proposes evidence only for competencies with `judgedBy: "llm"`.
- Add an **approve step**: the learner ticks each proposed `demonstrated` item, and it then joins their evidence for `/api/score`. Update `frontend/src/lib/interviewApi.ts` types.

### Plan, pre-check, mentor review

| Endpoint | Auth | Cost | Contract section |
|---|---|---|---|
| `GET /api/tracks`, `POST /api/plan` | - | code | Learning tracks, Adaptive plan |
| `POST /api/plan/precheck` `{skill, subSkillId, repoUrl, username, note?}` | - | GH | Evidence sources contract → precheck |
| `GET /api/mentors` | - | code | Storage and sharing contract |
| `POST /api/review-requests` `{mentorId, skill, subSkillId, repoUrl, note?, precheck?}` | learner | code | Mentor review queue contract |
| `GET /api/review-requests` | learner | code | Mentor review queue contract |
| `DELETE /api/review-requests/{id}` (withdraw) and `?purge=true` (delete closed) | learner | code | Mentor review queue contract |
| `GET /api/mentor/queue` | mentor | code | Mentor review queue contract |
| `POST /api/mentor/queue/{id}/claim`, `/decline {reason}` | mentor | code | Mentor review queue contract |
| `POST /api/mentor-review` (+ optional `requestId`) | mentor | code | Adaptive plan + Mentor review queue contract |

- Pre-check results are `pass | fail | needs_human`. Label the block "Automated pre-check, not a review". It never changes a trust level.
- Mentors with `canReceiveShares: false` cannot get requests or shares. Disable the button and explain "This mentor isn't set up yet."
- **The mentor queue is a mentor-only screen.** Never show it in the student view.
- `data/tracks.py` and `data/mentors.py` are empty until real, consenting entries exist, so expect 404 or empty lists and show honest empty states.

### Save, share, badges

| Endpoint | Auth | Cost | Contract section |
|---|---|---|---|
| `POST/GET /api/analyses`, `GET/DELETE /api/analyses/{id}` | learner | code | Storage and sharing contract |
| `POST/GET /api/shares`, `DELETE /api/shares/{id}` | learner | code | Storage and sharing contract |
| `GET /api/shared-with-me`, `/{shareId}/analyses` | mentor/company | code | Storage and sharing contract |
| `POST /api/badges/issue` | any | code | Trust layer contract |
| `GET /api/badges/{id}` | holder, or anyone if `link` | code | Trust layer contract |
| `POST /api/badges/{id}/visibility` `{visibility: "private"\|"link"}` | holder | code | Trust layer contract |

- Saving sends the same body as `/api/score`. The server recomputes the views, so never send views.
- Share with a mentor by `{mentorId}`; companies use `{viewerId}` for now. Revoke cuts access at once.
- Badge page: show scope, "does not cover", evidence with trust levels, reviewer, rubric version, issued and expiry dates, status (`active | renewal_due | expired | revoked`) and the "Pilot" label. Never use the word "certified".

## 3D and visual notes from review

- The trust ladder in 3D: Claimed = wireframe, Supported = translucent, Verified = solid, **Demonstrated = solid glowing Bridge blue**. Never a wireframe for Demonstrated.
- Scroll reveals must not leave empty viewport gaps.
- Port the AI Studio prototype's visual components into `frontend/` (Next.js), not Vite. Drop its `server.ts`.

## Before merging any frontend work

`npm run lint` and `npm run build` pass; the screens work against the real FastAPI backend (`python -m uvicorn routes.analyze_readiness:app --port 8000`), not only the mock; both themes, both languages, 390 px wide and keyboard-only all checked.
