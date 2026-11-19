# BRIDGE — Project brief and API contract

## Context

BuildCamp sprint (BitRoot, November 2026). Goal, rules and plan live in [`AGENTS.md`](AGENTS.md). In short: BRIDGE is a trust and readiness layer between a candidate and a **tech internship or entry-level tech role in Egypt**. It builds an evidence-backed profile (the trust ladder), shows four separate views for a real role (Opportunity Confidence, Eligibility, Fit, Readiness), names the single highest-impact gap, and lets the candidate see how evidence would change Fit and Readiness.

Private data formats and rules: [`data/PRIVATE_DATA.md`](data/PRIVATE_DATA.md). The data itself lives in the gitignored `data/private/` folder.

**Contract rule:** backend and frontend sync only through the contract below. Change this file first, then the code.

---

## Day 1 contract (locked)

All JSON uses camelCase. All endpoints are served by FastAPI and reached from the browser only through same-origin Next.js `/api/*` routes. Errors return `{ "detail": "<sanitised message>" }` with the existing status-code conventions (422 invalid input, 502 unusable AI output, 503 provider/config failure, 504 timeout, 500 unexpected). Never echo user input or provider diagnostics in errors.

### Shared types

```ts
type TrustLevel = "claimed" | "supported" | "verified" | "demonstrated";

type SourceType =
  | "cv" | "manual"                                                   // → claimed
  | "linkedin_pdf" | "social_export" | "screenshot" | "certificate_upload" // → supported
  | "github" | "credential_url" | "referee"                           // → verified
  | "project_review" | "mentor_review" | "assessment" | "recorded_answer"; // → demonstrated

type EvidenceCategory =
  | "skill" | "experience" | "project" | "education"
  | "achievement" | "certificate" | "language";

type EvidenceItem = {
  id: string;                 // server-generated UUID
  claim: string;              // short statement, e.g. "Built a REST API with FastAPI"
  category: EvidenceCategory;
  sourceType: SourceType;
  sourceRef: string;          // file name or URL; never file contents
  quote: string;              // verbatim excerpt from the source text that supports the claim
  trustLevel: TrustLevel;     // derived by the server from sourceType; never accepted from the client
  userApproved: boolean;      // the client may flip this; nothing else
  matchesEvidenceIds: string[]; // LinkedIn only: CV/manual items this item backs up (signed; [] otherwise)
  signature: string;          // server HMAC over the item with userApproved excluded
};

type CandidateProfile = {
  targetRoleFamily: RoleFamily | null;   // the "where I want to go" lens
  educationLevel: string | null;
  major: string | null;
  graduationYear: number | null;
  location: string | null;
  englishLevel: "basic" | "intermediate" | "advanced" | "fluent" | null;
};

type RoleFamily =
  | "backend" | "frontend" | "fullstack" | "mobile" | "data"
  | "ml_ai" | "devops_cloud" | "qa" | "embedded" | "cybersecurity" | "other";
```

**Trust rules enforced by the server**

- `trustLevel` is computed from `sourceType` with the mapping above. Any client-supplied value is ignored.
- Every item the server returns is signed with HMAC-SHA256 using `EVIDENCE_SIGNING_KEY` over the canonical JSON of the item without `signature` and `userApproved`. `/api/analyze` and `/api/score` reject (422) any item whose signature does not verify. This stops a browser from forging higher trust.
- Only items with `userApproved: true` count toward any view.
- A `linkedin_pdf` item counts only when one of its signed `matchesEvidenceIds` is an approved `cv` or `manual` item in the same request. Unmatched LinkedIn items are "add this to your CV" suggestions and never earn credit.
- `EVIDENCE_SIGNING_KEY` must be at least 32 bytes. A random per-process key is used only when `BRIDGE_DEV_FIXTURES=true` or `BRIDGE_ALLOW_EPHEMERAL_KEY=true`; otherwise the Day 1 endpoints return 503.

### `POST /api/evidence/cv`

Upload a CV and get proposed claims. `multipart/form-data` with exactly one of:

- `file`: PDF, DOCX or TXT, at most 5 MB; or
- `text`: pasted CV text, 1 to 40,000 characters.

Response `200`:

```ts
{
  profileDraft: CandidateProfile;   // targetRoleFamily is always null here; the user chooses it
  evidence: EvidenceItem[];         // sourceType "cv", trustLevel "claimed", userApproved false
  droppedClaims: number;            // AI claims removed because their quote was not found in the text
}
```

Rules: extract text server-side (pypdf / python-docx). The AI proposes claims, each with a verbatim `quote`; code keeps a claim only if its normalised quote appears in the normalised extracted text. The raw file is processed in memory and never written to disk or logged. Arabic and English CVs are both supported.

### `POST /api/evidence/linkedin-pdf`

**File only, PDF only** (the PDF saved from the LinkedIn profile; pasted text or other file types → 422). Otherwise the same response shape as the CV endpoint, with `sourceType: "linkedin_pdf"` and `trustLevel: "supported"`. Additionally, each returned item may include `matchesEvidenceIds: string[]`: the ids of CV items (sent as an optional `existingEvidence` JSON form field of signed items) that the LinkedIn item supports. Matching is proposed by the AI with quotes and kept only when both quotes verify.

### `GET /api/roles`

```ts
{
  roles: RoleSummary[];
  fixtures: boolean;   // true only when BRIDGE_DEV_FIXTURES=true; the UI must show a visible banner
}

type RoleSummary = {
  roleId: string;
  title: string;
  company: string;
  type: "internship" | "entry_level_job";
  roleFamily: RoleFamily;
  location: string;
  deadline: string | null;            // ISO date; null = not published
  confidence: OpportunityConfidence;
  requirementVersion: number;
};

type OpportunityConfidence = {
  status: "primary_source_checked" | "check_outdated" | "unverified" | "warning";
  checkedOn: string | null;           // ISO date of the last human check
  sourceUrls: string[];
  note: string | null;                // e.g. "Deadline passed", "Check older than 30 days"
};
```

Confidence rules (code): `primary_source_checked` when a human checked the official source within 30 days; `check_outdated` when the last check is older; `warning` when the deadline has passed or a warning note is recorded; `unverified` otherwise. Roles come from `data/opportunities.py` + `data/requirement_sets.py`. When the catalogue is empty, return `roles: []` and the UI shows an empty state. Fixture roles (dev only) have titles starting `DEMO FIXTURE —` and confidence `unverified`.

### `POST /api/analyze`

Request:

```ts
{
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];   // signed; only userApproved items count
}
```

Response `200`:

```ts
{
  role: RoleSummary;
  links: CriterionLink[];           // reuse unchanged in /api/score calls
  views: Views;
  explanation: string | null;      // optional AI narrative; null if generation failed. Must not state numbers.
  ruleVersions: { readiness: "readiness-v1"; fit: "fit-v1"; eligibility: "eligibility-v1"; requirementSet: number };
}

type CriterionLink = {
  criterionId: string;
  evidenceId: string;
  quote: string;          // verbatim from the evidence item's quote (the source-checked excerpt, never the AI-written claim); at least 2 words or 8 characters
  signature: string;      // server HMAC bound to roleId and requirement-set version, so links cannot be added or replayed
};

type Views = {
  confidence: OpportunityConfidence;
  eligibility: EligibilityRow[];
  fit: { score: number; goalAlignment: "toward_target" | "adjacent" | "off_path" | "no_target" };
  readiness: { score: number };
  criteria: CriterionResult[];      // non-mandatory criteria, in requirement-set order
  topGap: CriterionResult | null;
  disclaimer: "This is a readiness measure, not a hiring prediction.";
};

type EligibilityRow = {
  criterionId: string;
  label: string;
  state: "appears_satisfied" | "appears_unmet" | "unresolved" | "not_applicable";
  basis: "rule" | "evidence" | "none";
  evidenceIds: string[];
};

type CriterionResult = {
  criterionId: string;
  label: string;
  weight: number;            // normalised so non-mandatory weights sum to 1
  status: "met" | "partial" | "missing";   // met = credit ≥ 0.75, partial = 0 < credit < 0.75, missing = 0
  bestTrustLevel: TrustLevel | null;
  credit: number;            // 0, 0.25, 0.5, 0.75 or 1.0
  evidenceIds: string[];
  quotes: string[];
  impact: number;            // weight × (1 − credit); topGap is the max
};
```

Pipeline: (1) verify signatures; (2) the AI proposes links from countable approved evidence to the role's criteria, each with a verbatim quote; code keeps a link only if the quote has at least 2 words or 8 characters and appears in that evidence item's `quote`; (3) code computes all views; (4) optionally the AI writes `explanation` from the computed results. If step 2 fails, return 502; if step 4 fails, return the views with `explanation: null`.

Scoring rules (code, versioned):

- **Credit per criterion** = best trust level among linked approved evidence: none 0, claimed 0.25, supported 0.5, verified 0.75, demonstrated 1.0.
- **Readiness (`readiness-v1`)** = round(100 × Σ weight × credit) over non-mandatory criteria.
- **Fit (`fit-v1`)** = round(100 × Σ weight × covered) where covered = 1 if the criterion has any linked approved evidence, else 0. Goal alignment: `toward_target` if role family equals the target family; `adjacent` for these pairs (either order): backend–fullstack, frontend–fullstack, data–ml_ai, devops_cloud–backend, mobile–frontend; `off_path` otherwise; `no_target` if no target is set.
- **Eligibility (`eligibility-v1`)**, mandatory criteria only, never a number: with a `rule`, evaluate it against the profile (satisfied / unmet); a rule referencing a missing profile field is `unresolved`; without a rule, `appears_satisfied` if linked approved evidence exists, else `unresolved`. `not_applicable` only when the requirement set marks it so.
- **Top gap** = the non-mandatory criterion with the largest `impact`; ties go to the earlier criterion. `null` when every impact is 0.

### `POST /api/score`

Deterministic what-if recalculation. **No AI call.** Must respond in under 300 ms for 30 criteria.

Request:

```ts
{
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];          // signed
  links: CriterionLink[];            // signed, from /api/analyze
  whatIf: Array<{ criterionId: string; assumeTrustLevel: TrustLevel }>;
}
```

Response `200`: `{ views: Views; baseline: { fit: number; readiness: number }; whatIfApplied: boolean }`. What-if entries raise a criterion's credit to at least the assumed level for this calculation only; they never create evidence. Eligibility rows are unchanged by what-if. Results with an empty `whatIf` must equal the `/api/analyze` views exactly.

### Legacy endpoint

`POST /api/analyze-readiness` (below) stays working until the new frontend flow replaces it, then is removed in a separate commit.

---

## Auth contract (locked)

Sign-in is handled by Supabase Auth (magic link or Google). The browser gets a Supabase access token; the Next.js server forwards it to FastAPI as `Authorization: Bearer <token>`. FastAPI never sees a password.

### Roles

| Role | Who | How it is set |
| --- | --- | --- |
| `learner` | Anyone who signs up | Default when no role is set |
| `mentor` | Invited or approved mentors | Admin sets `app_metadata.bridge_role` |
| `company` | Invited or approved company accounts | Admin sets `app_metadata.bridge_role` |

- The role is read **only** from the token's `app_metadata.bridge_role`. Users cannot change `app_metadata`; they can change `user_metadata`, so `user_metadata` is never read for authorisation.
- An unknown role value is treated as `learner`.
- A company or mentor sees a learner's data only through an explicit share the learner created (see `supabase/migrations/`), never by default.

### Token checks

The token must: be signed by the project's Supabase key (JWKS at `SUPABASE_URL/auth/v1/.well-known/jwks.json`, algorithms RS256 or ES256; or HS256 with `SUPABASE_JWT_SECRET` for legacy projects), have issuer `SUPABASE_URL/auth/v1`, audience `authenticated`, an unexpired `exp`, and a `sub`. Any failure returns 401 with a fixed message. If auth is not configured (`SUPABASE_URL` unset), endpoints that need a user return 503 `"Sign-in is not configured."`.

### `GET /api/me`

Requires a valid token. Response:

```ts
{ userId: string; role: "learner" | "mentor" | "company" }
```

Errors: 401 `"Sign in to continue."` (missing or invalid token), 503 `"Sign-in is not configured."`.

The Day 1 endpoints stay open (anonymous single-session flow still works). Endpoints added later declare the role they require here before they are built.

---

## Interview practice contract (locked)

The full contract is in [INTERVIEW_MVP.md](INTERVIEW_MVP.md): `GET /api/interview/scenarios`, `GET /api/interview/scenarios/{id}`, `GET /api/interview/demo/{weak|strong|arabic}`, `POST /api/interview/transcribe`, `POST /api/interview/analyze`. Open endpoints (no sign-in), nothing stored. Rules on top of that file:

- One scenario for the sprint segment: `tech_intern_panel` (no company named).
- Face data is presence only (`facePresentRatio`, `offCameraRatio`); expression fields are rejected with 422.
- Transcription and judging stay inside the 30-second deadline and the 65-second proxy limit; recordings are capped at 25 MB.
- Roadmap (not built): a reviewed answer becomes a `demonstrated` EvidenceItem (AGENTS.md section 11, item 8).

---

## Usage limits and logs (locked)

Endpoints that call a paid AI provider are rate limited: `POST /api/evidence/cv`, `POST /api/evidence/linkedin-pdf`, `POST /api/analyze`, `POST /api/analyze-readiness`, `POST /api/interview/transcribe`, `POST /api/interview/analyze`. Code-only endpoints (`/api/score`, `/api/roles`, `/api/me`, interview scenarios and demo fixtures) are not limited.

- **Who is counted.** A signed-in user (valid token) is counted by user id. Otherwise by client IP: the `X-Bridge-Client-IP` header is used only when `X-Bridge-Proxy-Secret` equals `BRIDGE_PROXY_SECRET` (set on both the Next.js server and FastAPI); without a match the header is ignored and the connecting address is used.
- **Limits** (environment overrides in brackets): per client 20 per minute [`BRIDGE_RATE_PER_MINUTE`] and 200 per hour [`BRIDGE_RATE_PER_HOUR`]; all clients together 2000 per hour [`BRIDGE_RATE_GLOBAL_PER_HOUR`]. Per-IP limits are generous because testers at one venue share one IP.
- **Over the limit:** 429 `{"detail": "Too many requests. Try again in N seconds."}` with a `Retry-After` header. Nothing is processed and no AI call is made.
- **Usage logs:** one JSON line per request on the `bridge.usage` logger: time, method, path, status, duration in ms, whether it is an AI endpoint, and a salted hash of the client key. Never request or response bodies, file names, CV, answer or transcript text, tokens, raw IPs or user ids.
- Counters live in memory per process (reset on restart), like the link cache.

---

## Learning tracks (locked)

The report page shows the learner's criteria as an interactive 3D skill graph. Clicking a criterion zooms into its skills' sub-skills; clicking a sub-skill opens its track (project, checked resources, checkpoints). Content is human-written and human-checked (`data/TRACKS_TEMPLATE.md`); nothing is generated.

- `CriterionResult` (in `/api/analyze` and `/api/score`) gains `skills: string[]`: the criterion's skill tags from its requirement set (may be empty).
- `GET /api/tracks?skills=python,sql` returns `{ tracks: Track[] }` for the requested tags, in the order requested. Unknown tags are simply absent. At most 20 tags; each must match `^[a-z0-9]+(-[a-z0-9]+)*$`, otherwise 422 `"Invalid skills."`. No AI call, not rate limited.

```ts
type Track = {
  skill: string; titleEn: string; titleAr: string; whyEn: string; whyAr: string;
  checkedBy: string; checkedOn: string;            // ISO date; required
  subSkills: Array<{
    id: string; titleEn: string; titleAr: string; level: "beginner" | "intermediate" | "advanced";
    project: { briefEn: string; briefAr: string; artifact: "repo" | "demo" | "write-up"; rubric: string[]; estimatedHours: number };
    resources: Array<{ title: string; provider: string; url: string; language: "en" | "ar";
                       format: "video" | "article" | "course" | "docs" | "exercise"; free: boolean }>;
    checkpoints: Array<{ afterDays: number; checkEn: string; checkAr: string }>;
    mentorCheckpoint: boolean;
  }>;
};
```

A skill with no checked track shows "Track coming" in the UI, never placeholder content.

---

## Adaptive plan and mentor reviews (locked)

Code decides the learning order; the AI is not involved.

### `POST /api/mentor-review` (role: `mentor`)

Request `{ skill, subSkillId, artifactUrl, rubric: boolean[] }` (`artifactUrl` https; `rubric` has one answer per rubric line of that sub-skill, in order). Unknown track or sub-skill: 404. Wrong rubric length: 422.
Response `{ passed: boolean, item: EvidenceItem | null }`. `passed` only when every rubric line is true. When passed, `item` is a signed EvidenceItem: `sourceType: "project_review"` (trust level `demonstrated`), `category: "project"`, `sourceRef: "track:<skill>/<subSkillId>"`, the artifact URL and rubric in `quote`, `userApproved: false` (the learner approves it like any other item).

### Linking reviewed projects

In `/api/analyze`, every approved, signed `project_review` item with `sourceRef` `track:<skill>/...` is linked by code to every applicable criterion whose `skills` include `<skill>`, with the item's quote. No AI call for these links; AI links for other evidence are unchanged.

### `POST /api/plan`

Request `{ criteria: [{ criterionId, skills: string[], bestTrustLevel: TrustLevel | null }], evidence: EvidenceItem[] }` (evidence signatures verified; 422 if any fail).
Response `{ plans: [{ criterionId, skill, complete: boolean, steps: [{ subSkillId, status: "done" | "next" | "later" | "skipped", reason }] }] }`, one plan per criterion and checked track.

Rules, in order:
1. `done`: an approved `project_review` item exists for that sub-skill.
2. `skipped`: the criterion's best evidence is already `verified` or `demonstrated` and the sub-skill is `beginner` (not done).
3. `next`: the first remaining sub-skill in track order.
4. `later`: everything after it. `complete` is true when no step is `next`.

---

## Storage and sharing contract (proposed by data agent)

Signed-in learners can save analyses and share them with one mentor or company account at a time; mentors and companies read them only through an active share. The anonymous single-session flow is unchanged: no Day 1 endpoint reads or writes storage.

### Configuration

| Variable | Use |
| --- | --- |
| `SUPABASE_URL` | Already used by sign-in. |
| `SUPABASE_ANON_KEY` | Backend copy of the publishable/anon key. Reads, deletes and shares go to PostgREST with this key **and the user's own token**, so row-level security applies. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only. Used for one thing: inserting a saved analysis after the server has recomputed it (users have no insert grant on `analyses`, so a browser can never write a forged score). |
| `BRIDGE_MEMORY_STORE` | Local development only: exactly `"true"` keeps saves in process memory (lost on restart). Tests use the same in-memory store. |

All three Supabase variables set → Supabase store. `BRIDGE_MEMORY_STORE=true` → in-memory store. Otherwise every endpoint below returns 503 `"Saving is not configured."` (checked before sign-in). Sign-in errors are those of the Auth contract (401 `"Sign in to continue."`, 403 `"Your account does not have access to this."`, 503 `"Sign-in is not configured."`). Supabase unreachable or failing → 503 `"Saving is temporarily unavailable."`. Ids in paths are UUIDs (anything else → 422). No user id ever appears in a path, because usage logs record paths.

### What is stored (privacy, AGENTS.md section 8)

- Only a **packet**: the role summary, the code-computed `views`, `ruleVersions`, and the approved, signed evidence items and signed links that the views use. No CV text beyond each item's verified `quote`, no raw files, exports, recordings or transcripts, no profile fields (education, major, graduation year, location, English level), no AI `explanation`.
- File names are not stored: `sourceRef` is emptied (except `track:<skill>/<subSkillId>` references) and the item is re-signed by the server.
- The server never accepts `views` from the client. It verifies every signature and recomputes the views with the same code as `/api/score` with an empty `whatIf` (no AI call), so a saved number always equals its code-computed value.
- Deleting the auth user deletes their analyses, shares and badges (`on delete cascade`).

### Types

```ts
type SavedAnalysis = {
  id: string;                 // UUID
  createdAt: string;          // ISO timestamp
  role: RoleSummary;          // as on the save date
  views: Views;               // recomputed by code at save time
  ruleVersions: RuleVersions; // { readiness, fit, eligibility, requirementSet }
  evidence: EvidenceItem[];   // approved items the views use; signed; sourceRef emptied (see above)
  links: CriterionLink[];     // signed links for those items; valid for /api/score while the requirement set is unchanged
};

type AnalysisSummary = { id: string; createdAt: string; role: RoleSummary; fit: { score: number; goalAlignment: string }; readiness: { score: number } };

type Share = { id: string; viewerId: string; createdAt: string; revokedAt: string | null; active: boolean };

type IncomingShare = { shareId: string; learnerId: string; createdAt: string };   // active shares only

type SharedEvidence = { id: string; claim: string; category: EvidenceCategory; sourceType: SourceType; trustLevel: TrustLevel; quote: string };

type SharedAnalysis = { id: string; createdAt: string; role: RoleSummary; views: Views; ruleVersions: RuleVersions; evidence: SharedEvidence[] };
```

### Learner endpoints (role: `learner`)

| Endpoint | Request | Response |
| --- | --- | --- |
| `POST /api/analyses` | `{ roleId, profile: CandidateProfile, evidence: EvidenceItem[], links: CriterionLink[] }`: the same values sent to `/api/score` (evidence ≤ 200, links ≤ 2000). The profile is used only to recompute eligibility and is not stored | `201 SavedAnalysis`. 422 unknown role or a signature that does not verify (including links signed for an older requirement set: re-run the analysis) |
| `GET /api/analyses` | – | `200 { analyses: AnalysisSummary[] }`, newest first, owner's only |
| `GET /api/analyses/{analysisId}` | – | `200 SavedAnalysis`; 404 `"Analysis not found."` when missing or not the caller's |
| `DELETE /api/analyses/{analysisId}` | – | `204`; 404 as above |
| `POST /api/shares` | `{ viewerId: string }` (the mentor's or company's user id) | `201 Share`. Sharing again with the same viewer returns the existing share, re-activated if it was revoked. 422 `"Shares can go only to a mentor or company account."` when the viewer is not a `mentor` or `company` account (role from `app_metadata.bridge_role`, checked in the database) or is the caller |
| `GET /api/shares` | – | `200 { shares: Share[] }`, active and revoked, newest first |
| `DELETE /api/shares/{shareId}` | – | `204`. Revokes at once (sets `revokedAt`; the row is kept so the learner sees the history). 404 `"Share not found."` |

### Viewer endpoints (role: `mentor` or `company`)

| Endpoint | Response |
| --- | --- |
| `GET /api/shared-with-me` | `200 { shares: IncomingShare[] }`: active shares to the caller only |
| `GET /api/shared-with-me/{shareId}/analyses` | `200 { learnerId, analyses: SharedAnalysis[] }`. 404 `"Share not found."` when the share does not exist, is not to the caller, or is revoked. The packet omits signatures, links and `sourceRef` |

### Database (`supabase/migrations/`)

- `analyses` gains `role`, `rule_versions`, `evidence`, `links` (jsonb, type and size checked). Policies unchanged: owner reads and deletes; a viewer reads only while an unrevoked share exists; users cannot insert or update.
- `shares`: a share can be created or re-activated only toward a user whose `app_metadata.bridge_role` is `mentor` or `company` (restrictive policies using `public.can_receive_shares(uuid)`, a security-definer function that returns only a boolean).
- `badges` (for the trust agent's `BadgeStore`): `id, holder_id, type, scope, not_covered, evidence_ids, reviewer, rubric_version, issued_on, expires_on, status (active | renewal_due | revoked), revoked_reason, visibility (private by default | public), pilot (always true), created_at`. The holder reads their own; anyone (including signed-out) reads a badge only when `visibility = 'public'`; only the service role writes. Python badge logic is not part of this contract.

---

## Proposed (not locked; lock each here before building)

From AGENTS.md section 11, in build order:

- **Day 2:** `POST /api/evidence/github`, `/social-export`, `/screenshot`; "missing from CV" suggestions; `GET /api/opportunities?lens=now|goal` (two-lens ranking, replacing `GET /api/roles`).
- **Day 3:** `POST /api/plan`, `POST /api/plan/recompute` (what-changed diff); `POST /api/mentors/match`, `POST /api/mentor-review`; `POST /api/badges/issue`, `GET /api/badges/{id}`; `POST /api/recorded-answer`; `POST /api/evidence/project`.

---

## Legacy contract: `POST /api/analyze-readiness`

Kept for the current deployed demo. Request `{ profile: StudentProfile; opportunity?: Opportunity; opportunityText?: string }`; response `{ report: ReadinessReport; actionPlan: Array<{ day, title, description, completed? }>; scoreBreakdown: { documentReadiness, skillsMatch, experienceRelevance, eligibilityMatch, communicationReadiness, total } }`. See `models/schemas.py` for the exact fields. Weights 20/25/25/20/10; `report.score` must equal `scoreBreakdown.total`.
