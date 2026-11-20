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

## Proxy (WORKBOARD task 6, done 2026-11-19)

Every endpoint below is reachable from the browser at the same `/api/...` path. See "Frontend wiring" at the end of this file for how to call it.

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
| `GET /api/mentors` | - | code | Storage and sharing contract → Mentor list and matching |
| `POST /api/mentors/match` `{skills?, criterionIds?, roleId?, language?, style?, limit?}` | - | code | Same section |
| `POST /api/review-requests` `{mentorId, skill, subSkillId, repoUrl, note?, precheck?}` | learner | code | Mentor review queue contract |
| `GET /api/review-requests` | learner | code | Mentor review queue contract |
| `DELETE /api/review-requests/{id}` (withdraw) and `?purge=true` (delete closed) | learner | code | Mentor review queue contract |
| `GET /api/mentor/queue` | mentor | code | Mentor review queue contract |
| `POST /api/mentor/queue/{id}/claim`, `/decline {reason}` | mentor | code | Mentor review queue contract |
| `POST /api/mentor-review` (+ optional `requestId`) | mentor | code | Adaptive plan + Mentor review queue contract |

- Pre-check results are `pass | fail | needs_human`. Label the block "Automated pre-check, not a review". It never changes a trust level.
- Mentors with `canReceiveShares: false` cannot get requests or shares. Disable the button and explain "This mentor isn't set up yet."
- **The mentor queue is a mentor-only screen.** Never show it in the student view.
- `data/tracks.py` is empty until real entries exist, so expect 404 or empty lists and show honest empty states. `data/mentors.py` lists 36 consenting mentors (self-reported, `verificationStatus: "unverified"`, none linked yet so `canReceiveShares` is false). Show "Unverified profile", never a photo (initials only), and use `featured` only for the landing section, in name order.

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

## Frontend wiring

Added in WORKBOARD task 6 (2026-11-19). New screens use this; existing screens keep `bridgeClient.ts`, `contract.ts` and `interviewApi.ts` unchanged.

### Calling an endpoint

```ts
import { listRoles, saveAnalysis, getMe, type Schemas } from "@/lib/api/client"; // or a relative path

const result = await listRoles({ signal });
if (result.error) {
  // result.error = { status, detail, retryAfter? }: show `detail` as it is.
  // status 0 = network; 401 signed out; 429 → show retryAfter seconds; 503 "Saving is not configured." → saving unavailable.
  return;
}
result.data.roles; // typed from docs/openapi.json
```

- `frontend/src/lib/api/client.ts` has one function per endpoint in this file. Every call resolves to `{ data }` or `{ error }`; it never throws for an HTTP error (only an `AbortError` when you abort). 204 responses give `data: null`.
- Request and response types come from `frontend/src/lib/api/schema.ts`. Use `Schemas["EvidenceItem"]`, or `RequestBody<"/api/shares", "post">` / `ResponseBody<"/api/shares", "post">` from the client.
- Functions: `getMe`; `extractCv`, `extractLinkedInPdf`, `githubEvidence`, `githubRepoEvidence`, `missingFromCv`; `listRoles`, `analyze`, `score`, `decodePosting`; `getOpportunities`, `postOpportunities`, `progression`; `listScenarios`, `getScenario`, `getInterviewDemo`, `transcribe`, `analyzeInterview`; `getTracks`, `getPlan`, `precheck`, `listMentors`, `matchMentors`, `createReviewRequest`, `listReviewRequests`, `withdrawReviewRequest`, `purgeReviewRequest`, `getMentorQueue`, `claimQueueItem`, `declineQueueItem`, `submitMentorReview`; `saveAnalysis`, `listAnalyses`, `getAnalysis`, `deleteAnalysis`, `createShare`, `listShares`, `revokeShare`, `listSharedWithMe`, `getSharedAnalyses`; `issueBadge`, `getBadge`, `setBadgeVisibility`. There is no badge revoke function, by design.
- The multipart helpers send a `FormData` you build. For CV and LinkedIn upload **progress**, keep using `bridgeClient.extractCvEvidence` / `extractLinkedInEvidence`.

### How the proxy works

- Explicit routes stay for `/api/roles`, `/api/analyze`, `/api/score`, `/api/plan`, `/api/tracks`, `/api/analyze-readiness`, `/api/evidence/cv`, `/api/evidence/linkedin-pdf` and `/api/interview/*`.
- Every other endpoint goes through one catch-all, `frontend/src/app/api/[...path]/route.ts`, with an exact method and path allowlist in `frontend/src/lib/server/allowlist.ts`. An unknown path gets 404 and a wrong method gets 405 (with `Allow`), both without contacting FastAPI. `POST /api/badges/{id}/revoke` is not on the list, so it returns 404.
- Every forward (explicit routes too) builds its headers from scratch in `bridgeHeaders()` (`frontend/src/lib/server/backend.ts`): `Content-Type`, `Accept`, `X-Bridge-Client-IP` (from `x-real-ip`, else the first `x-forwarded-for` entry), `X-Bridge-Proxy-Secret` (server-only `BRIDGE_PROXY_SECRET`, same value as the backend), and `Authorization: Bearer <access token>` when signed in. No browser header is copied, so `X-Bridge-Admin-Secret` can never pass through.
- Timeouts: `AI_TIMEOUT_MS` (65 s) for AI endpoints and for the GitHub endpoints (`/api/evidence/github`, `/api/evidence/github-repo`, `/api/plan/precheck`, which make several GitHub calls); `FAST_TIMEOUT_MS` (10 s) for the rest. JSON bodies are capped at 2 MB and must parse.
- Responses keep FastAPI's status (200, 201, 204). Errors return `{ detail }`: FastAPI's own string message (300 characters at most), otherwise a fixed fallback (a FastAPI validation array becomes a fixed message). `Retry-After` is passed through.
- Cross-site writes (non-GET with a foreign `Origin` or `Sec-Fetch-Site`) get 403, because sign-in rides on cookies.

### How sign-in works

- Supabase Auth with email and password (`@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.0). The browser uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The session is stored in cookies, so the proxy can read it.
- Pages in `frontend/src/app/(auth)/`: `/sign-in`, `/sign-up`, `/account` (email, role, sign-out button) and `/sign-out` (signs out on visit). `/auth/confirm` is the target of the confirmation email: it accepts `?code=` (PKCE) or `?token_hash=&type=`, sets the session and redirects to `/`, or to `/sign-in?notice=confirm_failed`. When the project requires email confirmation, sign-up shows "Check your email" until the link is opened.
- Where the token comes from: the typed client attaches `Authorization: Bearer` from the browser session. When a request has no such header (older screens using `bridgeClient.ts`), the server reads the session from the Supabase cookies (`getAccessToken()` in `frontend/src/lib/server/auth.ts`). FastAPI verifies the token; Next never decides who the user is.
- In components: `useSession()` gives `{ status: "loading" | "signed-in" | "signed-out" | "unavailable", user }`. `useRole()` / `getRole()` give the role **only from `GET /api/me`** (FastAPI reads `app_metadata.bridge_role`). Never read a role from `user_metadata` or the client. Both are in `frontend/src/lib/auth/session.ts`.
- `AccountButton` (`frontend/src/app/components/auth/AccountButton.tsx`) is in the home and interview headers: "Sign in" when signed out, the role label (Learner, Mentor, Company) when signed in. It hides itself when Supabase is not configured.
- Signed-out visitors keep the whole anonymous flow (CV, roles, report, interview). A signed-in user's Day 1 calls also carry the token, so rate limits count them by user id.
- New UI strings go in `frontend/src/app/components/brand/i18n.ts` (English key, Arabic value).

### Flow store (current evidence and analysis for other pages)

`frontend/src/lib/flowStore.ts` keeps the student flow's current state in this browser tab, so `/proof`, `/path` and later pages can use it, and the home flow restores it when the user comes back.

- Storage: `sessionStorage`, key `bridge.flow.v1` (`FLOW_KEY`). Same-tab change event `bridge:flow` (`FLOW_EVENT`).
- Shape (`FlowSnapshot`): `{ version: 1, profile, targetFamily, evidence, links, roleId, analysis, pendingRoleId?, updatedAt }`.
  - `profile`: `CandidateProfile | null` (with `targetRoleFamily` filled in). `targetFamily`: `RoleFamily`, `null` ("Not sure yet") or absent (not chosen).
  - `evidence`: the flow's own items (CV, LinkedIn, GitHub), approved or not, exactly as the API signed them. Send them back unchanged.
  - `links`: the open report's signed `CriterionLink[]` (`[]` when none). `roleId`: the last role analysed, or `null`.
  - `analysis`: the last `/api/analyze` response (typed `AnalyzeResponse | ScoreResponse`), or `null` when the evidence changed since. What-if `/api/score` results are not written by the home flow.
  - `chosenSkillIds` (optional): skill ids the student added to their market plan ("Add to your plan" on a "New in the market" or optional skill, on `/skills` or `/path`), sent as `chosenSkillIds` to `POST /api/progression/market-plan`. Written with `writeFlow({ chosenSkillIds })`; added without a version bump, absent when empty, non-string entries dropped on read.
  - `pendingRoleId` (optional): a role picked on `/path` ("Analyse this role" and the role pickers in its lenses) for the home flow to analyse. Added without a version bump: older snapshots simply lack it, and it is absent whenever nothing is pending.
- API:
  - `readFlow(): FlowSnapshot | null`. `writeFlow(update)` merges a partial update and stamps `updatedAt`; it writes only the fields above and returns `false` when storage is blocked or full. `clearFlow()` removes it.
  - `useFlow(): { flow, approved, elsewhere, hasEvidence, ready }`, built on `useSyncExternalStore`. It re-renders on `bridge:flow`, on approvals (`bridge:approved-evidence`) and on `storage` events. `approved` is the approved flow items plus evidence approved elsewhere (`lib/approvedEvidence.ts`), merged by id the same way the flow does (`mergeApproved`), so it is what the flow sends to `/api/analyze` and `/api/score`. `elsewhere` is the approved-elsewhere items not in the flow. The server render and first paint read as empty with `ready: false`; `ready` turns true once browser storage has been read, so pages show a skeleton (not their empty state) until then (`/proof`, `/path`).
  - Every read is in try/catch and validated. A malformed, older-version or unreadable value reads as `null` and never throws.
- Never stored: CV or LinkedIn text, `File` objects, transcripts, tokens. Approved-elsewhere evidence stays only under its own key (`bridge.approvedEvidence.v1`) and is not copied in. Note: a CV item's signed `sourceRef` is the sanitised upload file name (or `pasted text`); it is kept because the signature covers it.
- Who writes: `frontend/src/app/page.tsx` saves the snapshot 400 ms after any of profile, target, evidence, report or role changes (pending writes are flushed on unmount, e.g. on a click to `/proof`); it does not save on the CV step. It restores a saved snapshot (with a profile and evidence) only on `/?resume=1`: to the report when the saved analysis matches `roleId`, otherwise to "Review your evidence". A plain visit to `/` shows the landing, with a "Continue where you left off" button (rendered by `page.tsx`, not `Landing.tsx`) linking to `/?resume=1` when a snapshot exists; `/proof` and `/path` link back to `/?resume=1` too. "New CV" calls `clearFlow()`.
- Resume requests (read once by `page.tsx`, then the URL is replaced with `/` through `window.history.replaceState`, which Next.js integrates into its router, so a reload does not repeat them):
  - `pendingRoleId` set: `page.tsx` restores the evidence (and the saved report, which stays until the new one arrives), loads `GET /api/roles`, and if the id is a known role runs `/api/analyze` for it with the same approved evidence, then clears `pendingRoleId` (`writeFlow({ pendingRoleId: undefined })`). An unknown id is cleared without a call.
  - `&step=evidence&source=linkedin|github` (from `/proof`'s "Add your LinkedIn PDF" / "Add your GitHub"): opens "Review your evidence" and scrolls to and focuses the LinkedIn upload (`#evidence-linkedin`) or the GitHub username field (`#evidence-github`). A saved report is still restored, so the stepper can go back to it.
- `/proof` trust ladder: counts approved items per level, except that a GitHub or LinkedIn item counts only when it backs an approved CV or manual claim (`claims[].backedBy` from `/api/evidence/missing-from-cv`). Approved ones that back none are listed under their level as "N … items not counted yet", linking to "Not in your CV yet" (`#not-in-cv`). No score is computed.
- Links: `FlowLinks` (`components/bridge/FlowLinks.tsx`) shows "Your proof" (`/proof`), "Your skills" (`/skills`), "Your path" (`/path`) and "Progression coach" (`/coach`) in the flow header and at the front of `AccountNav` once `useFlow().hasEvidence` is true. Their Arabic strings are in `components/brand/i18n.flow.ts`.

### Skill tracks and the market plan (`/skills`, `/path`)

- Client: `frontend/src/lib/api/skills.ts` (hand-written types until the generated `schema.ts` has them): `getSkillsMap()` → `GET /api/skills/map`, `skillsProfile({ evidence })` → `POST /api/skills/profile`, `marketPlan({ evidence, targetCategoryId?, targetRoleId?, chosenSkillIds? })` → `POST /api/progression/market-plan`. Evidence is `useFlow().approved`, sent as stored.
- `/skills` (`components/skills/SkillsView.tsx`): the student's skills by track in two views of one selection. Graph (default with a mouse or trackpad, a window at least 1024 px wide and motion allowed): `SkillMapGraph.tsx`, a 2D canvas (no WebGL) loaded via `next/dynamic` `ssr: false`, with the student at the centre, tracks around, skills styled by trust level, zoom/pan, and keyboard-accessible track and skill buttons below it that open the same detail. List (default on phones and with reduced motion, one click away): track cards with coverage rings. Then "Not matched to a track" and the full market plan. `/path` shows the same plan as step 3 (`MarketPlanSection`).
- `/coach` (`components/coach/CoachView.tsx`): the progression coach from `GET /api/coach` (`getCoach()` in `client.ts`). Generic without evidence; with evidence each skill shows have/missing and trust level from `POST /api/skills/profile`, the chosen lane is kept in the flow (`coachLaneId`), and the lane's "New in the market", "Add to your plan" (writes `chosenSkillIds`) and "Your next steps" come from `POST /api/progression/market-plan` with `targetCategoryId` = the lane. Arabic strings: `components/brand/i18n.coach.ts`.
- Dev-only mock: open `/skills?mock=1` under `next dev`. Synthetic fixture in `frontend/src/lib/api/__fixtures__/` (`skills.mock.json`, `skillsMock.ts`); the branch is behind `process.env.NODE_ENV !== "production"` and is compiled out of production builds.

### Adding an endpoint

1. Lock it in `PROJECT_BRIEF.md` and regenerate `docs/openapi.json` (command at the top of this file).
2. Run `npm run gen:api` in `frontend/` to regenerate `src/lib/api/schema.ts`. Do not edit that file by hand.
3. Add one line to `ENDPOINTS` in `frontend/src/lib/server/allowlist.ts`: method, path pattern (`:id` for one id segment), timeout, body kind (`none` or `json`), allowed query parameters, fallback message.
4. Add one function to `frontend/src/lib/api/client.ts`, typed with `RequestBody` / `ResponseBody`.
5. Multipart or binary endpoints need an explicit route (see `lib/server/evidenceUpload.ts` and the interview proxy); the catch-all accepts JSON only.
6. `npm run lint` and `npm run build`.

### Regenerating types

```bash
cd frontend && npm run gen:api   # openapi-typescript 7.13.0: ../docs/openapi.json → src/lib/api/schema.ts
```

