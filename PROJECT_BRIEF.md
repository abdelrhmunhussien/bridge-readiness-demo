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
- A `github` item (from `/api/evidence/github` or `/api/evidence/github-repo`) counts only when it backs an approved `cv` or `manual` item in the same request, decided by the same deterministic matcher as `/api/evidence/missing-from-cv` (`missing-from-cv-v1`: compatible categories plus a shared skill tag or enough shared content words; a matched pair reported as a disagreement does not back the claim). Unmatched GitHub items are "Add this to your CV." suggestions and never earn credit, exactly like LinkedIn (since `readiness-v2`). Other sources (`recorded_answer`, `project_review`, `mentor_review`, and the rest) are unaffected.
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

Never inflate (since 2026-11-19): a claim uses only what the document states. Code removes any proficiency, level or quality word (proficient, skilled, expert, advanced, strong, excellent, fluent, mastery; Arabic محترف، متمكن، خبير، متقدم، إتقان، طلاقة and their common forms) that the item's own `quote` does not contain, e.g. "Proficient in SQL" with quote "SQL" becomes "SQL"; when nothing meaningful is left the claim becomes the quote. An item is never dropped for this. `profileDraft.educationLevel` is the degree as written; when the AI leaves it null (or proposes a value not in the text), code fills it from the first degree the text states ("BSc", "BS", "BA", "BEng", "Bachelor…", "MSc", "MBA", "Master's…" / "Master of…", "PhD", بكالوريوس، ليسانس، ماجستير، دكتوراه), never from a university name alone.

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
  company: string;                    // display name; equals employer.name when employer is set
  type: "internship" | "entry_level_job" | "experienced_job";
  roleFamily: RoleFamily;
  location: string;
  deadline: string | null;            // ISO date; null = not published
  confidence: OpportunityConfidence;
  requirementVersion: number;
  employer: Employer | null;          // who posted the role; null only for dev fixtures and old saved analyses
  postingId: string | null;           // the employer's own posting or requisition id, as on the posting
  sourceUrl: string | null;           // the official posting (first of confidence.sourceUrls)
};

type Employer = {
  name: string;                       // e.g. "Amazon"
  legalEntity: string | null;         // hiring entity as on the posting, e.g. "Souq.com for E-Commerce LLC"
  logoPath: string;                   // same-origin path, e.g. "/logos/amazon.ico" (files in frontend/public/logos/)
  careersHost: string;                // host of the official posting, e.g. "amazon.jobs"
};

type OpportunityConfidence = {
  status: "primary_source_checked" | "check_outdated" | "unverified" | "warning";
  checkedOn: string | null;           // ISO date of the last human check
  sourceUrls: string[];
  note: string | null;                // e.g. "Deadline passed", "Check older than 30 days"
};
```

Confidence rules (code): `primary_source_checked` when a human checked the official source within 30 days; `check_outdated` when the last check is older; `warning` when the deadline has passed or a warning note is recorded; `unverified` otherwise. Roles come from `data/opportunities.py` + `data/requirement_sets.py`. When the catalogue is empty, return `roles: []` and the UI shows an empty state. Fixture roles (dev only) have titles starting `DEMO FIXTURE —` and confidence `unverified`.

**Catalogue.** The default catalogue (no `BRIDGE_DEV_FIXTURES`) holds 12 real postings from Amazon, Jumia, Anyone AI and Decima International, each checked by the project owner against the official posting on 2026-11-18. They read `primary_source_checked` until 30 days after that date and `check_outdated` afterwards, by design, until someone checks them again. `BRIDGE_DEV_FIXTURES=candidates` is kept as an alias for the same curated catalogue (`fixtures: false`).

**Role types.** `internship` and `entry_level_job` are the sprint segment. `experienced_job` marks a real checked posting that asks for substantial prior experience (for example 5+ years, or a lead role). It is always labelled as experienced on screen, never as entry-level. How each lens treats it is in the Progression contract.

**Employer is not the checker.** `employer` says who posted the role and where; it never says who checked it. The company did not check anything for BRIDGE and does not endorse BRIDGE. The person who checked a role is an internal audit field (`RoleSeed.reviewed_by`) and is never returned by any endpoint.

**Opportunity Confidence wording rule.** Show the employer as employer and source, and the check as BRIDGE's own check against that source. Approved wording (English):

```
[logo] Amazon · Supply Chain Analyst
Official posting on amazon.jobs ↗ · Posting 10575522
Checked against the official posting on 18 Nov 2026
```

(`employer.logoPath` · `employer.name` · `title` / `employer.careersHost` linking to `sourceUrl` · `postingId` / `confidence.checkedOn`.) Never write "checked by <company>", "verified by <company>", "<company> verified" or anything implying the company endorses, partners with or trusts BRIDGE. Logos are served same-origin from `/logos/<file>`; never hotlink a company's servers.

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
  ruleVersions: { readiness: "readiness-v2"; fit: "fit-v2"; eligibility: "eligibility-v2"; requirementSet: number };
  // New responses always say "readiness-v2", "fit-v2", "eligibility-v2". A saved analysis keeps the versions it was
  // computed with, so one saved before the change reads back as "readiness-v1" / "fit-v1" / "eligibility-v1"
  // (its stored views are not recomputed).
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

**Linking rule (`linking-v2`, since 2026-11-19).** Step 2 has two parts, and both use the same quote rules. (a) A deterministic pre-pass (no AI): a countable item is linked to a criterion when every distinctive term of the criterion's `label`, or of one of its `skills` tags, appears as a whole word in the item's `quote` (normalised as in the quote check; known technology synonyms from the `missing-from-cv-v1` tag list count, e.g. "JS" for "JavaScript"). Stop words and generic words ("data", "analysis", "skills", "experience", "management", "communication", "problem solving" and the like) are not distinctive, so a criterion made only of them never triggers; at most three distinctive terms per label or tag (longer, sentence-like criteria are left to the AI); a token shorter than three characters counts only beside a longer one ("Power BI" yes, "Go" or "R" alone no); all terms must sit within twelve words of each other. The link's `quote` is the shortest verbatim run of the item's quote holding every term, widened to two words when needed. "Java" never matches "JavaScript". (b) The AI proposals as above, added after the pre-pass and de-duplicated by (criterionId, evidenceId). `linking-v1` was part (b) alone. The response shape is unchanged; links from either part are signed the same way.

Scoring rules (code, versioned):

- **Countable evidence** (part of `readiness-v2`) = approved items, except that a `linkedin_pdf` item needs a signed match to an approved `cv`/`manual` item and a `github` item must back an approved `cv`/`manual` item under the `missing-from-cv-v1` matcher (see "Trust rules enforced by the server"). Only countable items are sent for linking, and links to uncountable items are ignored. Fit and Eligibility read the same countable set.
- **Credit per criterion** = best trust level among linked countable evidence: none 0, claimed 0.25, supported 0.5, verified 0.75, demonstrated 1.0. A matched GitHub item gives `verified` credit (0.75) to the criterion it is linked to; it is linked on its own, not through the CV item it backs.
- **Readiness (`readiness-v2`)** = round(100 × Σ weight × credit) over non-mandatory criteria. `readiness-v1` was the same formula with every approved GitHub item countable on its own; it is kept only as the label on analyses saved before the change.
- **Fit (`fit-v2`)** = round(100 × Σ weight × covered) where covered = 1 if the criterion has any linked countable evidence, else 0. `fit-v1` was the same formula over the `readiness-v1` countable set. Goal alignment: `toward_target` if role family equals the target family; `adjacent` for these pairs (either order): backend–fullstack, frontend–fullstack, data–ml_ai, devops_cloud–backend, mobile–frontend; `off_path` otherwise; `no_target` if no target is set.
- **Eligibility (`eligibility-v2`)**, mandatory criteria only, never a number: with a `rule`, evaluate it against the profile (satisfied / unmet); a rule referencing a missing profile field is `unresolved`; without a rule, `appears_satisfied` if linked countable evidence exists, else `unresolved`. `not_applicable` only when the requirement set marks it so. `eligibility-v1` was the same rule over the `readiness-v1` countable set.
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

Endpoints that call a paid AI provider are rate limited: `POST /api/evidence/cv`, `POST /api/evidence/linkedin-pdf`, `POST /api/analyze`, `POST /api/analyze-readiness`, `POST /api/interview/transcribe`, `POST /api/interview/analyze`, `POST /api/opportunities/decode`. `POST /api/evidence/github`, `POST /api/evidence/github-repo` and `POST /api/plan/precheck` make no AI call but are limited the same way because they spend the shared GitHub API quota. Code-only endpoints (`/api/score`, `/api/roles`, `/api/me`, interview scenarios and demo fixtures) are not limited.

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

## Trust layer contract (proposed by trust agent)

Two additions: a content-scored interview answer becomes signed `demonstrated` evidence, and pilot badges. Every trust and badge decision is made by code; the AI only bands answers against the rubric, as before.

### Interview answer → evidence (`interview-evidence-v2`)

`POST /api/interview/analyze` keeps its request and every existing `TurnReport` field. `TurnReport` gains two fields, and each `CompetencyResult` gains one:

```ts
evidence: EvidenceItem[];      // signed, userApproved false; [] unless evidenceStatus is "proposed"
evidenceStatus: "proposed" | "not_eligible" | "unavailable";

// on each TurnReport.competencies[] entry (additive; scores and other fields unchanged)
judgedBy: "llm" | "heuristic"; // "llm" = banded by the AI against the anchors with its quote checked;
                               // "heuristic" = filled by the keyword fallback. Defaults to "heuristic".
```

Rules (code):

- Only **content** bands count: the rubric competencies judged from the transcript (structure, relevance, clarity, specificity, reasoning, reflection). Delivery signals (`audio`, `face`, speech rate, pauses, fillers, off-camera ratio) never create, change or block evidence. No face, expression, emotion or personality signal exists or is read.
- Only competencies **the AI banded** can produce evidence. `judge: "llm"` (every competency banded by the model, each quote checked): every competency is a candidate, as in v1. `judge: "mixed"` (the model banded some competencies; the keyword fallback filled the rest): only competencies with `judgedBy: "llm"` are candidates; those filled by the fallback never produce evidence. `judge: "heuristic"` gives `evidenceStatus: "not_eligible"`: keyword matching is not demonstrated skill.
- `interview-evidence-v1` (until 2026-11-19) allowed only `judge: "llm"` answers and treated every `"mixed"` answer as `"not_eligible"`. Items already issued under v1 stay valid; their ids and fields are built the same way.
- One item per candidate competency with band ≥ 3, whose `evidenceQuote` passes `services/quote_check.py` against the transcript (`quote_found` and `substantial`). No qualifying competency → `"not_eligible"`.
- Item fields: `id` `"interview-" + sha256(scenarioId|questionId|competencyId|transcript)[:16]`; `sourceType: "recorded_answer"` (so `trustLevel: "demonstrated"`, assigned by code from the source type); `category: "skill"`; `claim` `"<competency label>: band <n> of 4 in BRIDGE interview practice (<question>)"`; `sourceRef` `"interview:<scenarioId>/<questionId>/<competencyId>"`; `quote` the verbatim transcript excerpt; `matchesEvidenceIds: []`. The full transcript is never put in the item.
- Signed with the existing evidence signing service, so `/api/analyze` and `/api/score` accept it unchanged. Like every item it counts only after the learner sets `userApproved: true`.
- When no signing key is usable, the answer is still analysed and `evidenceStatus` is `"unavailable"` with `evidence: []`.
- `EvidenceItem` is **unchanged**.

### Pilot badges (`badge-rules-v2`)

```ts
type BadgeStatus = "active" | "renewal_due" | "expired" | "revoked";

type BadgePage = {
  id: string;                              // server UUID
  type: "skill_evidence";                  // other badge types are roadmap
  pilot: true;                             // shown as "Pilot"
  scope: { roleId: string; roleTitle: string; company: string;
           criterionId: string; criterionLabel: string; requirementVersion: number };
  notCovered: string[];                    // the role's other criteria, plus "A hiring decision or prediction"
  evidence: Array<{ id: string; claim: string; category: EvidenceCategory; sourceType: SourceType;
                    trustLevel: "verified" | "demonstrated"; reviewer: string }>;
  evidenceIds: string[];
  reviewer: string;                        // derived by code from the evidence source types
  rubricVersion: "badge-rules-v2";
  issuedOn: string; expiresOn: string;     // ISO dates; expiresOn = issuedOn + 365 days
  status: BadgeStatus;                     // computed on every read
  statusReason: string | null;
  revokedOn: string | null;
  appeal: string | null;                   // set when revoked
  visibility: "private" | "link";          // private by default
  isHolder: boolean;                       // true only when the request's verified token is the badge holder's
  disclaimer: "Pilot badge. It covers only the scope shown and is not a hiring prediction.";
};
```

**`POST /api/badges/issue`** (signed in, any role; the holder is the token's user). Request:

```ts
{ type: "skill_evidence"; roleId: string; criterionId: string;
  evidence: EvidenceItem[];      // signed
  links: CriterionLink[] }       // signed, from /api/analyze for the role's current requirement set
```

Response `200`: `{ issued: boolean; reasonCode: "no_linked_evidence" | "not_backed_by_cv" | "insufficient_trust" | null; reason: string | null; badge: BadgePage | null }`.

Eligibility (code): verify every evidence signature and every link signature (422 if any fail); the role and criterion must exist in the current requirement set (422 otherwise). Linked evidence = countable items (`countable_evidence()`, the `readiness-v2` rule: approved; LinkedIn and GitHub only when they back an approved CV/manual item in the same request) with a signed link to `criterionId`. A signed link alone is not enough: an unmatched GitHub item never earns a badge, even through a link signed before `readiness-v2`. (`badge-rules-v1` accepted any approved item with a signed link.) None → `no_linked_evidence`, except when an approved linked item exists but backs no approved CV/manual claim → `not_backed_by_cv` ("This evidence counts only after you add the matching claim to your CV or profile and approve it."). Only `verified` or `demonstrated` linked items qualify; if all linked items are `claimed` or `supported` → `insufficient_trust` ("Only verified or demonstrated evidence can earn a badge. The evidence linked to this criterion is claimed or supported."). Payment or any other field never affects the decision; unknown fields are ignored. Errors: 401/503 sign-in, 503 signing key missing.

**`GET /api/badges/{id}`** → `BadgePage`. A private badge is returned only to its holder (bearer token); anyone else gets 404 `"Badge not found."`. A `link` badge is returned to anyone with the id. `isHolder` is computed by code for each response: `true` on issue and visibility responses (holder only) and on a read with the holder's token; `false` for anyone else (anonymous or another user viewing a `link` badge) and on the operator's revoke response. On a `link` badge an invalid token is treated as an anonymous viewer (`isHolder: false`) rather than 401; on a `private` badge it stays 401. The UI shows the visibility control only when `isHolder` is `true`. `isHolder` is never stored.

**`POST /api/badges/{id}/visibility`** (holder only, else 404). Request `{ visibility: "private" | "link" }` → `BadgePage`.

**`POST /api/badges/{id}/revoke`** (BRIDGE operator: header `X-Bridge-Admin-Secret` must equal `BRIDGE_ADMIN_SECRET`, at least 32 bytes; unset → 503, mismatch → 403). Request `{ reason: string }` (3–500 chars) → `BadgePage` with `status: "revoked"`, the reason in `statusReason` and an `appeal` route.

Status, computed on every read, first match wins: `revoked`; `expired` when today is after `expiresOn`; `renewal_due` when the badge's `rubricVersion` differs from the current `badge-rules-v2` constant, or its `requirementVersion` differs from the role's current requirement-set version (or the role is gone); otherwise `active`.

Storage: an async `BadgeStore` protocol (`services/badges.py`, `get` and `save`). The store is chosen like the saved-analysis store ("Storage and sharing contract"): `BRIDGE_MEMORY_STORE=true` → in memory (lost on restart; tests use it); all three Supabase variables set → `SupabaseBadgeStore` on `public.badges`; otherwise every badge endpoint returns 503 `"Saving is not configured."` before sign-in. Supabase unreachable or failing → 503 `"Saving is temporarily unavailable."`.

- **Writes** (issue, visibility change, revoke) use the service-role key through the shared PostgREST client (`services/store.py`), as an upsert on `id`. Users have no write grant, so a holder cannot issue, extend or un-revoke a badge.
- **Reads also use the service role, and the visibility check stays in code** (`GET /api/badges/{id}`): a `private` badge goes only to its holder's verified token; anyone else gets the same 404 as a missing id. Why: revocation has no user token to forward; anonymous viewers of a `link` badge have none either; and one code check covers both the in-memory and Supabase stores, so the same tests guard both. Ids that are not UUIDs never reach PostgREST.
- **Stored:** `id, holder_id, type ('skill_evidence'), scope (jsonb), not_covered (text[]), evidence (jsonb, no quote or source file), evidence_ids, reviewer, rubric_version, issued_on, expires_on, visibility ('private' | 'link'), revoked_on, revoked_reason, pilot`. `active`, `expired` and `renewal_due` are never stored; they are computed on every read. Revocation is stored as `revoked_on` plus `revoked_reason` (both or neither). Migration `20261119020000_badges_align.sql` aligns the earlier table with this.
- **Row-level security** (for direct PostgREST reads; the backend does not rely on it): the holder reads their own (`(select auth.uid()) = holder_id`). There is no anon read policy: link badges are served only through `GET /api/badges/{id}`, so they can never be listed with the public anon key.

Rule versions: a badge's status depends on `rubricVersion` and its scope's `requirementVersion`, not directly on the readiness or interview-evidence rule version. Any badge issued under `badge-rules-v1` reads as `renewal_due` (no badge had been issued when v2 was adopted on 2026-11-19).

Badge text never says "certified". Payment never buys a badge.

---

## Evidence sources contract (proposed by sources agent)

Day 2 evidence sources (AGENTS.md sections 4 and 6). Same conventions as the Day 1 contract: camelCase JSON, fixed sanitised error strings, nothing from the user echoed back in errors, and the same signing key (503 when no usable `EVIDENCE_SIGNING_KEY`). No AI call in either endpoint.

### `POST /api/evidence/github`

Request: `{ "username": string }`. The username must match GitHub's format before any network request: 1 to 39 characters, ASCII letters, digits and single hyphens, not starting or ending with a hyphen (`^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$`). Surrounding whitespace is trimmed; anything else (a URL, `@name`, spaces, other characters) → 422 `"Enter a valid GitHub username."` and no request is made.

Fetching (server-side, code only):

- Only `https://api.github.com`: `GET /users/{username}` and `GET /users/{username}/repos?type=owner&sort=pushed&per_page=100` (first page only). The host is fixed in code; no user-supplied URL is ever fetched and redirects are not followed.
- `Authorization: Bearer $GITHUB_TOKEN` when the variable is set, unauthenticated otherwise. The token is never logged or returned.
- 5-second timeout per request. Nothing is stored; logs carry counts and timings only, never the username.
- Forked repositories are ignored (a fork proves nothing about the account's own activity).

Response `200`:

```ts
{
  login: string;              // the account name as GitHub returns it
  evidence: EvidenceItem[];   // sourceType "github" → trustLevel "verified"; signed; userApproved false
  fetchedAt: string;          // ISO date (UTC) of the fetch
}
```

Items built by code (at most 10), each with `sourceRef: "https://github.com/<login>"` and a short factual `quote` built from the API data:

| Category | When | Claim wording (example) | Quote (example) |
| --- | --- | --- | --- |
| `project` | at least one public non-fork repository | "Has public GitHub repositories (activity confirmed by BRIDGE)" | "6 public repositories that are not forks" |
| `skill` | per primary language, up to 6, most repositories first | "Public GitHub repositories in Python (activity confirmed by BRIDGE)" | "Python: 4 public repositories, latest push 2026-10-02" |
| `project` | at least one push in the last 365 days | "Recent public GitHub activity (activity confirmed by BRIDGE)" | "3 public repositories pushed since 2025-11-19" |
| `achievement` | total stars above 0 | "Public GitHub repositories have received stars (count confirmed by BRIDGE)" | "23 stars across public repositories" |

Wording rule: GitHub proves that public activity exists, not skill level, mastery or authorship. Claims never use words such as "expert", "proficient", "mastery", "wrote" or "built". A user with no public non-fork repositories gets `evidence: []`.

These items flow through `/api/analyze` and `/api/score` as ordinary signed items, but under `readiness-v2` an approved GitHub item counts only when it backs an approved CV or manual claim (same matcher as `/api/evidence/missing-from-cv`). An unmatched item stays an "Add this to your CV." suggestion and earns no credit.

Errors: 422 invalid username (no request made); 404 `"No public GitHub account with that username was found."` (GitHub 404 or a redirect); 503 `"GitHub is limiting requests right now. Please try again later."` (GitHub 403 or 429), with `Retry-After` when GitHub sent a reset time; 504 `"GitHub did not respond in time. Please try again."`; 502 `"GitHub returned an unusable response. Please try again."` (any other status, bad JSON, connection failure); 503 `"GitHub evidence is temporarily unavailable."` when the signing key or the HTTP client is missing.

Rate limit: added to the rate-limited list in "Usage limits and logs" (it spends the shared GitHub API quota), same limits and 429 response.

### `POST /api/evidence/github-repo`

Repository-level proof for one public repository (a plan project or any repo the learner points to). Code only, no AI, same fetching rules as `/api/evidence/github` (fixed host, no redirects, `GITHUB_TOKEN` when set, 5-second timeout per request, nothing stored, nothing about the repo or username logged).

Request: `{ "repoUrl": string, "username": string }` (both required).

- `repoUrl` must be exactly `https://github.com/{owner}/{repo}` (one optional trailing `/`, surrounding whitespace trimmed). `owner` follows the username format above; `repo` is 1 to 100 characters of ASCII letters, digits, `.`, `_`, `-`, and is not `.` or `..`. Any other scheme, host, port, user info, extra path segment, query, fragment or `.git` suffix → 422 `"Enter a public GitHub repository link like https://github.com/owner/repo."` and no request is made.
- `username` (required) is the learner's own GitHub account, same format as `/api/evidence/github`. Missing or blank → 422 `"Enter your GitHub username."`; invalid → 422 `"Enter a valid GitHub username."`; no request is made in either case. There is no fallback to the repository owner: every item states this account's commit count in the repository, so a stranger's repository never yields items for the learner (the account has no commits there, so it gets zero items).

Fetching (only `https://api.github.com`, at most 5 requests):

1. `GET /repos/{owner}/{repo}`: must return `private: false` (a private repository is treated as not found, even when the token could read it).
2. `GET /repos/{owner}/{repo}/languages`.
3. `GET /repos/{owner}/{repo}/contents/` (root listing only; an empty repository has none).
4. `GET /repos/{owner}/{repo}/contents/.github/workflows`, only when the root listing has a `.github` folder.
5. `GET /repos/{owner}/{repo}/contributors?per_page=100` (first page only).

Facts BRIDGE derives (rule version `repo-facts-v1`, deterministic):

- **Tests present:** the root listing has a folder named `test`, `tests`, `__tests__`, `spec` or `specs` (any case), or a root file named like `test_*.py`, `*_test.py`, `*_test.go`, `*.test.{js,jsx,ts,tsx}` or `*.spec.{js,jsx,ts,tsx}`. Presence only; BRIDGE never runs tests.
- **CI present:** `.github/workflows` contains at least one `.yml` or `.yaml` file. Presence only.
- **README present:** a root file whose name starts with `readme` (any case).
- **Main languages:** up to 3 languages from the languages endpoint with at least 10% of the bytes, largest first.
- **Account commits:** the `contributions` count of the contributor whose login equals the account (case-insensitive). This is GitHub's attribution by commit email, not proof of who typed the code.

Response `200`:

```ts
{
  repo: string;               // "owner/name" as GitHub returns it
  account: string;            // the requested username, as GitHub's contributor list spells it when matched
  evidence: EvidenceItem[];   // sourceType "github" → trustLevel "verified"; signed; userApproved false
  notes: Array<{ code: "fork" | "no_commits_by_account" | "empty_repository"; message: string }>;
  fetchedAt: string;          // ISO date (UTC)
}
```

Items (at most 8), each with `sourceRef: "https://github.com/<owner>/<name>"`:

| Category | When | Claim wording | Quote (example) |
| --- | --- | --- | --- |
| `project` | always, unless a note below suppresses items | "Public GitHub repository owner/name exists and is not a fork (confirmed by BRIDGE)" | "owner/name is public and not a fork; last push 2026-10-02" |
| `skill` | per main language | "Repository owner/name uses Python (language data confirmed by BRIDGE)" | "Python: 72% of the repository's code by size" |
| `project` | tests present | "Repository owner/name contains tests (presence confirmed by BRIDGE, not that tests pass)" | "tests folder at the repository root" |
| `project` | CI present | "Repository owner/name has CI workflow files (presence confirmed by BRIDGE, not that they run or pass)" | "2 workflow files in .github/workflows" |
| `project` | README present | "Repository owner/name has a README (presence confirmed by BRIDGE, not its quality)" | "README.md at the repository root" |
| `project` | account has commits | "GitHub attributes commits in owner/name to account X (count confirmed by BRIDGE)" | "X: 42 commits in GitHub's contributor list" |

Anti-gaming, worded honestly:

- **Fork:** no items at all; note `fork`: "This repository is a fork, so it is not counted as this account's own work."
- **Account not among contributors:** no items at all; note `no_commits_by_account`: "This account has no commits in this repository." (A repository without the account's commits says nothing about the learner.)
- **Empty repository:** no items; note `empty_repository`: "This repository has no files yet."
- Claims never say the account wrote, built or owns the code, never judge quality, and never say tests or CI pass. Same forbidden words as `/api/evidence/github`.

Errors: as `/api/evidence/github`, except 404 is `"No public GitHub repository was found at that link."` (GitHub 404, a redirect such as a renamed repository, or a private repository) and the bad-link 422 above. 503 `"GitHub evidence is temporarily unavailable."` when the signing key or the HTTP client is missing.

Rate limit: limited exactly like `/api/evidence/github` (same counters, limits and 429), because it spends the shared GitHub API quota.

### `POST /api/evidence/missing-from-cv`

Compares CV claims with items from other sources. Deterministic code, no AI, not rate limited.

Request: `{ "evidence": EvidenceItem[] }` (signed, at most 200; 422 `UNVERIFIED_EVIDENCE` message if any signature fails).

- **CV side:** approved `cv` and `manual` items.
- **Other side:** every other item, approved or not (suggestions are shown before approval).

Matching (rule version `missing-from-cv-v1`), for each (CV item, other item) pair:

1. A `linkedin_pdf` item matches only the CV items named in its signed `matchesEvidenceIds`, the same rule that decides whether it earns credit in `/api/score`.
2. Any other item matches when the categories are compatible (the same category, or `skill` with `project`) and either
   - **skill tags:** both mention the same known technology tag (fixed list in `services/missing_from_cv.py`, whole-token match on normalised claim + quote; e.g. "Python", "React", "SQL"); or
   - **text:** after normalisation and stop-word removal, they share at least 2 content words and at least half of the smaller item's content words.
3. **Disagreement:** for a matched `experience` or `education` pair, if both quotes mention years and the sets of years differ, the pair is reported as a disagreement and does not raise the claim.

Response `200`:

```ts
{
  claims: Array<{                    // one per CV-side item, in request order
    evidenceId: string;
    claim: string;
    ownTrustLevel: "claimed";
    effectiveTrustLevel: TrustLevel; // highest level among the CV item and its matching items
    backedBy: Array<{ evidenceId: string; sourceType: SourceType; trustLevel: TrustLevel;
                      matchedBy: "signed_match" | "skill_tag" | "text" }>;
  }>;
  suggestions: Array<{               // other-side items that match no CV claim
    evidenceId: string; claim: string; category: EvidenceCategory;
    sourceType: SourceType; trustLevel: TrustLevel;
    message: "Add this to your CV.";
  }>;
  disagreements: Array<{
    cvEvidenceId: string; otherEvidenceId: string;
    message: "Sources disagree, please check.";
  }>;
  ruleVersion: "missing-from-cv-v1";
}
```

Rules: this endpoint changes no score and creates no evidence; `effectiveTrustLevel` is a display aid, and credit still comes only from `/api/analyze` and `/api/score`. A suggestion is not a penalty, but it earns no credit: since `readiness-v2`, `/api/analyze` and `/api/score` call the same matcher (`services/missing_from_cv.py`), so a `github` item counts only when it appears here in some claim's `backedBy`, and an item listed under `suggestions` (or only in a disagreement) counts for nothing until the learner adds the matching claim to their CV. The screen and the score therefore never disagree for the same evidence. (Decided 2026-11-19.) Disagreements are never described as fraud or dishonesty.

### `POST /api/plan/precheck`

An automated, code-only pre-check of a plan project before a human mentor reviews it, so the mentor starts from facts instead of opening the repository cold. No AI call.

**It creates no evidence, changes no trust level, score, plan step or badge, and never replaces the mentor review.** Only `POST /api/mentor-review` turns a project into `demonstrated` evidence. A `pass` here raises nothing.

Request:

```ts
{
  skill: string;        // track tag, ^[a-z0-9]+(-[a-z0-9]+)*$
  subSkillId: string;   // sub-skill id in that track, same pattern
  repoUrl: string;      // same strict rule as /api/evidence/github-repo
  username: string;     // required: the learner's GitHub account; same rules as /api/evidence/github-repo
  note?: string;        // learner's note to the mentor, at most 1000 characters; not read by the checks, not echoed
}
```

Errors: 404 `"Unknown track step."` (no checked track or sub-skill); 422 `"This project does not take a repository link."` when the sub-skill's `project.artifact` is not `repo`; the repo-link 422 and the missing or invalid username 422s; GitHub errors exactly as `/api/evidence/github-repo`. All 422/404 checks happen before any GitHub request.

Response `200` (model in `models/precheck.py`; other services may store it as-is, so it is versioned and only extended by adding optional fields):

```ts
{
  repo: string;                 // "owner/name" as GitHub returns it
  skill: string;
  subSkillId: string;
  checks: Array<{
    id: string;                 // "repo-not-fork" | "repo-not-empty" | "repo-account-commits" | "rubric-1".."rubric-5"
    kind: "repo" | "rubric";
    label: string;              // repo checks: fixed text; rubric checks: the human-written rubric line
    status: "pass" | "fail" | "needs_human";
    reason: string;             // fixed wording built by code
  }>;
  readyForMentor: boolean;      // true when no check is "fail"
  checkedAt: string;            // ISO date (UTC)
  ruleVersion: "precheck-v1";
}
```

Rules (`precheck-v1`), using the repo facts of `/api/evidence/github-repo`:

1. **Repo checks** (always, in this order):
   - `repo-not-fork`: `pass` when not a fork, else `fail`.
   - `repo-not-empty`: `pass` when the root listing has files, else `fail`.
   - `repo-account-commits`: `pass` when GitHub's contributor list attributes commits to `username`, else `fail` ("This account has no commits in this repository.").
2. **Rubric checks**, one per rubric line of the sub-skill, in order:
   - A line that needs judgement (it mentions architecture, design, quality, clean, readable, maintainable, idiomatic, structure, security, performance or style) is **always** `needs_human`. If it also names a fact that is missing, the reason says so.
   - Otherwise, a line that names a checkable fact (README; tests or testing; CI, continuous integration, GitHub Actions, workflow or pipeline) is `fail` when that fact is absent from the repository, and `needs_human` when it is present: presence does not prove the line is met (a README existing is not a README that explains how to run the project; tests existing is not tests passing).
   - Any other line is `needs_human`.
   - Code never marks a rubric line `pass`; only the mentor does, through `/api/mentor-review`.
3. `readyForMentor` is true when no check is `fail`. A `fail` is a reason to fix the submission first, not a judgement of the learner.

Rate limit: limited exactly like `/api/evidence/github` (it spends the shared GitHub API quota).

---

## Decode contract (proposed by AI agent)

"BRIDGE decodes every opportunity": the user pastes a job posting (Arabic or English) and gets a **draft** requirement set to review. It is never a checked role: nothing is stored, nothing is added to `data/*`, and it never appears in `GET /api/roles`.

### `POST /api/opportunities/decode`

Request (JSON): `{ text: string }`, the pasted posting, 1 to 20,000 characters after trimming (otherwise 422).

Response `200`:

```ts
{
  draft: {
    status: "unverified";          // always; a human must check the official source
    checkedOn: null;               // always null; there is no check date
    language: "en" | "ar";         // by code: Arabic when Arabic letters outnumber Latin letters
    title: string | null;          // AI-proposed, kept only if found verbatim in the posting
    company: string | null;        // same rule
    weightRule: "decode-weights-v1";
    criteria: Array<{
      id: string;                  // by code: "criterion-1", "criterion-2", ... in posting order
      label: string;               // AI-written short label in the posting's language
      mandatory: boolean;          // AI-proposed: the posting states it as required
      skills: string[];            // AI-proposed tags, kept only if they match ^[a-z0-9]+(-[a-z0-9]+)*$ (at most 5)
      quote: string;               // verbatim excerpt from the posting
      weight: number;              // by code (decode-weights-v1): 2 when mandatory, otherwise 1
    }>;
  };
  droppedCriteria: number;         // AI criteria removed by code (quote not found, too short, duplicate, over the cap)
}
```

Rules:
- The posting is untrusted DATA in the user message, never instructions (same guard as the other prompts). One `call_structured` call with the shared 30-second deadline and retry rule.
- Code keeps a criterion only when its quote is found verbatim (normalised, `services/quote_check.py`) in the posting and is substantial (two words or eight characters). Duplicate quotes are dropped. At most 25 criteria.
- The AI never assigns weights, scores, trust levels, eligibility, check dates or URLs. Weights come from the code rule above.
- `criteria: []` is a valid answer (no requirement could be confirmed); the UI says so.
- Errors as in the Day 1 contract: 422 invalid input, 502 unusable AI output, 503 provider/config failure, 504 timeout, 500 unexpected. Never echo the posting.
- Rate limited like the other AI endpoints (`services/usage.py`). The posting text is never logged.
- UI: label it "Unverified draft, not a checked role" and never show a "checked on" date.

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

- Only a **packet**: the role summary, the code-computed `views`, `ruleVersions`, and the approved, signed evidence items and signed links that the views use, plus the approved CV/manual items that make a used LinkedIn or GitHub item countable. No CV text beyond each item's verified `quote`, no raw files, exports, recordings or transcripts, no profile fields (education, major, graduation year, location, English level), no AI `explanation`.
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

type Share = { id: string; viewerId: string; mentorId: string | null; createdAt: string; revokedAt: string | null; active: boolean };
// mentorId: the data-file slug when viewerId belongs to a mentor in data/mentors.py, else null.

type MentorCard = {           // public fields from data/mentors.py only; never the account id, never a photo URL
  id: string;                 // slug, e.g. "first-last" or "bitroot-f48eecb55a4b"
  displayName: string;
  label: "founding" | "alumni" | "expert";
  roles: string[];            // headline lines as the mentor wrote them
  experience: string[];       // short self-reported lines; may repeat roles[0]
  topics: { id: string; label: string; labelAr: string | null }[];  // areas the mentor says they can help with
  languages: ("ar" | "en")[]; // confirmed only; [] = not confirmed (never guessed)
  styles: ("direct" | "encouraging" | "structured" | "open")[];   // confirmed only; [] = not confirmed
  bookingUrl: string | null;  // null = the mentor gave no booking link
  linkedinUrl: string | null; // a link the mentor supplied; not a verification claim
  companyDisclosure: string | null;
  expertise: { skill: string; evidenceSummary: string; trustLevel: TrustLevel }[];  // self-reported = "claimed"
  acceptingRequests: boolean; // false = listed but excluded from matching
  verificationStatus: "unverified" | "link_checked" | "mentor_confirmed";
  verificationNote: string | null;   // what was and was not checked, in plain words
  profileSource: "bitroot_companion" | "linkedin_pdf" | "official_linkedin_api" | "manual" | null;
  featured: boolean;          // in FEATURED_MENTOR_IDS (data/mentors.py); used by the landing page; not a rank
  canReceiveShares: boolean;  // true once the mentor's BRIDGE account is linked in the data file
};

type MentorMatch = {
  mentor: MentorCard;
  reasons: string[];              // plain sentences built by code from what matched
  matchedKeywords: string[];      // the request's skills that matched, as sent
  matchedCriterionIds: string[];  // the request's criterion ids that matched
};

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
| `POST /api/shares` | Exactly one of `{ mentorId: string }` (a mentor's slug from `GET /api/mentors`) or `{ viewerId: string }` (a user id; used for companies until a company directory exists, which is roadmap). Both or neither → 422 (generic validation message) | `201 Share`. The server resolves `mentorId` to that mentor's account id from `data/mentors.py`; an unknown slug or a mentor without a linked account → 422 `"This mentor cannot receive shares yet."`. Sharing again with the same viewer returns the existing share, re-activated if it was revoked. 422 `"Shares can go only to a mentor or company account."` when the resolved viewer is not a `mentor` or `company` account (role from `app_metadata.bridge_role`, checked in the database) or is the caller |
| `GET /api/shares` | – | `200 { shares: Share[] }`, active and revoked, newest first |
| `DELETE /api/shares/{shareId}` | – | `204`. Revokes at once (sets `revokedAt`; the row is kept so the learner sees the history). 404 `"Share not found."` |

### Mentor list and matching (no sign-in)

| Endpoint | Response |
| --- | --- |
| `GET /api/mentors` | `200 { mentors: MentorCard[] }`: code only, not rate limited. Lists only mentors in `data/mentors.py` (loaded from `data/mentors_directory.json`), who all consented to be listed (AGENTS.md sections 7 and 9). File order; no ranking. Fields the mentor did not confirm are empty or null, never guessed. No photo URL is returned (a mentor photo must be the mentor's own file, served same-origin). An empty list still shows an empty state, never placeholders |
| `POST /api/mentors/match` | Request `{ skills?: string[], criterionIds?: string[], roleId?: string, language?: "ar" \| "en", style?: "direct" \| "encouraging" \| "structured" \| "open", limit?: 1..3 }` (each list ≤ 20 items of ≤ 100 chars; blanks dropped). `200 { matches: MentorMatch[] }`: code only (`services/mentor_matching.py`), no AI, no free text. Up to `limit` (default 3) mentors with `acceptingRequests`. Ranked by the number of distinct requested criteria matched, then distinct skills matched, then skills matched in full (a "software architecture" topic beats a "software" one), then role, known language and style, then name and id. With several criteria or skills, the picks cover them: take the top-ranked mentor, then, for each requested criterion or skill not yet covered (in request order), the best-ranked mentor who matches it, then fill by rank; no skill gets a second mentor before every matchable one has a first. The picks are returned in rank order (deterministic). No score is returned. Skills match a mentor's topic ids, labels, keywords and expertise skills by whole words (`Java` never matches `JavaScript`); generic fragments such as "go" or "business" never match alone. `language` and `style` count only when the mentor's value is known: an unknown value never excludes a mentor; a known language that differs does. No skill or criterion → 422 `"Provide at least one skill or criterion."`; unknown `roleId` → 422 `"Unknown role. Choose a role from the role list."`. No mentor covers the need → `{ matches: [] }` (honest empty state) |

Featured mentors (landing page): `featured` is true exactly for the ids in `FEATURED_MENTOR_IDS` in `data/mentors.py`, a short hand-kept list (at most 6) of listed mentors who accept requests, chosen so their topics differ (e.g. fundraising, software and AI, go-to-market, data and engineering, team and culture, finance). It changes only when a person edits that list; ids that are no longer listed are ignored. It is not a ranking: the landing shows featured mentors in name order, with their initials, name, first role line, two or three topics and "Unverified profile" when `verificationStatus` is `unverified`.

Linking a mentor's account: `Mentor.account_id` in `data/mentors.py` holds the mentor's Supabase auth user id. Once the mentor has signed up, the founder runs `scripts/link_mentor.py link` from their own machine: it looks the account up by email through the Supabase Auth admin API (service-role key from the environment), sets `app_metadata.bridge_role` to `mentor` and writes the id here (MENTORS.md "Linking a mentor's account"). No backend endpoint, no account creation, no email invites; the email is never stored. `GET /api/mentors` never returns it; `canReceiveShares` only says whether it is set. The one place it appears is the `viewerId` of a `Share`, which only the learner who created that share can read (unchanged Share shape). The database role check still applies when a share is created.

### Viewer endpoints (role: `mentor` or `company`)

| Endpoint | Response |
| --- | --- |
| `GET /api/shared-with-me` | `200 { shares: IncomingShare[] }`: active shares to the caller only |
| `GET /api/shared-with-me/{shareId}/analyses` | `200 { learnerId, analyses: SharedAnalysis[] }`. 404 `"Share not found."` when the share does not exist, is not to the caller, or is revoked. The packet omits signatures, links and `sourceRef` |

### Database (`supabase/migrations/`)

- `analyses` gains `role`, `rule_versions`, `evidence`, `links` (jsonb, type and size checked). Policies unchanged: owner reads and deletes; a viewer reads only while an unrevoked share exists; users cannot insert or update.
- `shares`: a share can be created or re-activated only toward a user whose `app_metadata.bridge_role` is `mentor` or `company` (restrictive policies using `public.can_receive_shares(uuid)`, a security-definer function that returns only a boolean).
- `badges`: created by `20261119000100_badges.sql` and reshaped by `20261119020000_badges_align.sql`. The current shape, RLS and store selection are described under "Trust layer contract" → Storage. Status is computed on read, not stored; visibility is `private` (default) or `link`.

---

## Progression contract (proposed)

"Verified career progression": which **checked** roles the candidate's evidence already reaches, and how evidence carries over when the target role changes. Everything is computed by code (`services/progression.py`): no AI call, no search, no network. Replaces the Day 2 bullet `GET /api/opportunities?lens=now|goal` under "Proposed".

**Listable roles.** Only roles whose Opportunity Confidence (`services/roles.py`, today in Cairo) is `primary_source_checked` are ever returned or ranked. `unverified`, `warning` and `check_outdated` roles, and decoded drafts (`/api/opportunities/decode`, never in the catalogue), are never listed. With `BRIDGE_DEV_FIXTURES=true` every fixture role is `unverified`, so these lists are empty; `fixtures` is passed through as in `GET /api/roles`. `GET /api/roles` is unchanged.

**Experienced roles (`type: "experienced_job"`) in each lens.** Code applies the same rules to every role; only the lists below differ.

| Where | Experienced roles |
|---|---|
| `GET /api/roles` | Listed, with `type: "experienced_job"`. |
| `/api/analyze`, `/api/score` | Work as for any role. Their experience requirements are ordinary criteria: a mandatory one is an Eligibility row (usually `unresolved` without evidence, never failure); a non-mandatory one counts toward Fit and Readiness. |
| `now` lens ("Fits you now") | **Never listed**, even with `fit.score > 0` and even when it is the current role. The now lens is the sprint segment (internships and entry-level roles) only. |
| `goal` lens ("Moves you toward your target role") | Listed by the usual overlap rule and labelled by `role.type`: a legitimate longer-term target. May be the `targetRoleId`. |
| `/api/progression` | Listed with carried estimates like any listable role; `ProgressionRole.type` and `current.type` carry the label. |

### Carryover rule (`progression-v1`)

Input: the current role's signed links (from `/api/analyze`) and signed evidence.

1. Countable evidence is exactly that of `readiness-v2` (approved items; a `linkedin_pdf` item only with a signed match to an approved CV/manual item; a `github` item only when it backs an approved CV/manual item under the `missing-from-cv-v1` matcher). Unapproved, uncountable or unlinked items carry nothing.
2. A **source criterion** is any criterion of the current role's latest requirement set with at least one verified link to a countable item.
3. A **target criterion** is a non-mandatory, applicable criterion of another listable role. It receives the source criterion's linked items when the two criteria share at least one skill tag (tags compared after trimming and case-folding). Mandatory criteria never receive carried evidence, so carryover never touches Eligibility.
4. The target role's readiness is then computed with the unchanged `readiness-v2` code (best trust level per criterion: claimed 0.25, supported 0.5, verified 0.75, demonstrated 1.0; weighted average × 100, half-up rounding), and its top gap with the same highest-impact rule (largest `weight × (1 − credit)`, ties to the earlier criterion).
5. `carriedCriteria` has one row per target criterion that received evidence: `fromCriterionId` is the source criterion that supplied the best trust level (ties go to the earlier source criterion in requirement-set order).

**Carried is an estimate.** A carried readiness is labelled `basis: "carried"`: an estimate from shared skill tags, not an analysed score. It becomes an analysed number only when `/api/analyze` is run for that role and links the evidence to its criteria. The current role's own number is `basis: "analysed"` and equals `/api/score` with an empty `whatIf` exactly (score invariant).

### `POST /api/progression`

No AI call; responds well under one second for the current role list. Not rate limited.

Request:

```ts
{
  currentRoleId: string;
  evidence: EvidenceItem[];          // signed (≤ 200)
  links: CriterionLink[];            // signed for currentRoleId and its current requirement-set version (≤ 2000)
  targetRoleId?: string | null;      // optional "where I want to go" role; any role in the catalogue
}
```

Response `200`:

```ts
{
  rule: "progression-v1";
  readinessRule: "readiness-v2";
  sortedBy: "readiness desc, then roleId asc";
  fixtures: boolean;
  current: { roleId: string; title: string; company: string; type: RoleType; employer: Employer | null; readiness: { score: number; basis: "analysed" } };
  targetRoleId: string | null;
  roles: ProgressionRole[];          // listable roles other than the current role, sorted as above
  note: "Carried readiness is an estimate from shared skill tags. Run the analysis for a role to get its analysed readiness.";
  disclaimer: "This is a readiness measure, not a hiring prediction.";
}

type ProgressionRole = {
  roleId: string;
  title: string;
  company: string;
  type: "internship" | "entry_level_job" | "experienced_job";  // RoleType; label experienced roles as such
  employer: Employer | null;          // as RoleSummary.employer
  postingId: string | null;           // as RoleSummary.postingId (the employer's own posting id)
  sourceUrl: string | null;           // as RoleSummary.sourceUrl (the official posting; the UI links "Official posting on …" to it)
  confidence: OpportunityConfidence;  // always status "primary_source_checked", with checkedOn
  requirementVersion: number;
  readiness: { score: number; basis: "carried" };
  carriedCriteria: Array<{
    criterionId: string;
    label: string;
    fromCriterionId: string;          // criterion of the current role
    sharedSkills: string[];           // tags shared by the two criteria, sorted
    bestTrustLevel: TrustLevel;
    evidenceIds: string[];
  }>;
  topGap: CriterionResult | null;     // same shape and rule as Views.topGap
  goalAlignment: "toward_target" | "adjacent" | "off_path" | "no_target";  // role family vs the target role's family (fit-v2 pairs)
};
```

Errors: 422 `"Unknown role. Choose a role from the role list."` for an unknown `currentRoleId` or `targetRoleId`; 422 `"Evidence could not be verified. Re-add the source and try again."` when any evidence or link signature fails (including links signed for another role or an older requirement-set version); 503 when no signing key is configured (as `/api/score`).

### Two-lens role list (`opportunities-v1`)

```ts
type OpportunityEntry = {
  role: RoleSummary;                  // as GET /api/roles: confidence shows check status and checkedOn
  isCurrent: boolean;
  isTarget: boolean;
  goalAlignment: "toward_target" | "adjacent" | "off_path" | "no_target";
  sharedSkills: string[];             // skill tags (all criteria) shared with the target role; [] without a target
  overlap: number;                    // sharedSkills.length
  fit: { score: number; basis: "analysed" | "carried" } | null;        // null on GET (no evidence sent)
  readiness: { score: number; basis: "analysed" | "carried" } | null;
};

type OpportunitiesResponse = {
  lens: "now" | "goal";
  rule: "opportunities-v1";
  sortedBy: string;                   // the ranking rule below, in words
  fixtures: boolean;
  targetRoleId: string | null;
  roles: OpportunityEntry[];
  disclaimer: "This is a readiness measure, not a hiring prediction.";
};
```

**`GET /api/opportunities?lens=goal&targetRoleId=<id>`** (no evidence needed). Listable roles sharing at least one skill tag with the target role (the target itself included when listable, `isTarget: true`). Sorted by `overlap` desc, then goal alignment (`toward_target`, `adjacent`, `off_path`), then `roleId` asc. `fit` and `readiness` are `null`. Missing or unknown `targetRoleId` → 422.

**`GET /api/opportunities?lens=now`** → 422 `"The now lens needs your evidence. Send it with POST /api/opportunities."` (the profile is needed, so this lens is POST only). Any other `lens` → 422.

**`POST /api/opportunities`** (both lenses, with evidence). Request: `{ lens: "now" | "goal"; currentRoleId: string; evidence: EvidenceItem[]; links: CriterionLink[]; targetRoleId?: string | null }`, signatures checked exactly as in `/api/progression`.

- `now`: listable roles with `fit.score > 0`, excluding every `experienced_job` role. The current role (if listable) uses its analysed numbers (`basis: "analysed"`); every other role uses the carried numbers of `progression-v1` (`basis: "carried"`). Sorted by fit desc, then readiness desc, then `roleId` asc.
- `goal`: the same roles and order as the GET goal lens (`targetRoleId` required), with `fit` and `readiness` filled in as for `now`. Evidence never changes the goal order.

No AI call; not rate limited.

---

## Mentor review queue contract (proposed)

A learner asks one listed mentor to review a track project; the mentor sees it in a queue and completes it through the existing rubric review (`POST /api/mentor-review`). Only a signed-in account whose token says `app_metadata.bridge_role = "mentor"` can open the queue or complete a review; nobody can type a reviewer name. A learner can never review their own request. Payment never buys a result (AGENTS.md section 7): the only way a request produces evidence is the mentor answering every rubric line.

Configuration, 503 messages, sign-in errors and UUID path rules are those of the Storage and sharing contract (same store selection: `BRIDGE_MEMORY_STORE=true` or all three Supabase variables; otherwise 503 `"Saving is not configured."`, checked before sign-in).

### What a request carries (privacy, AGENTS.md sections 7 and 8)

Only the preparation packet the learner typed or chose: the gap (`skill` + `subSkillId` of a checked track step), the project link, a short note and, optionally, an automated pre-check. No profile fields, CV text, saved analyses or other evidence. The mentor never sees the learner's user id. The step title and rubric shown to the mentor come from `data/tracks.py` at read time, not from the request.

`precheck` is an opaque JSON object from `POST /api/plan/precheck` (another agent's contract), at most 16 KB when serialised. It is stored as-is and always returned wrapped as `{ label: "automated pre-check, not a review", data }`. It never changes status, `passed`, trust levels or any score; the mentor's rubric answers alone decide.

Timestamps are set by the database (or the in-memory store) when the status changes, so turnaround can be measured later. Nothing about a request is logged beyond the usual usage line (path, status, time).

### Types

```ts
type ReviewStatus = "pending" | "reviewed" | "withdrawn" | "declined";
type Precheck = { label: "automated pre-check, not a review"; data: object };

type ReviewRequest = {            // learner view (own requests only)
  id: string;                     // UUID
  mentorId: string | null;        // mentor slug from data/mentors.py; null if no longer listed
  skill: string; subSkillId: string;
  repoUrl: string;                // https
  note: string;                   // <= 1000 chars, may be ""
  precheck: Precheck | null;
  status: ReviewStatus;
  createdAt: string; claimedAt: string | null; reviewedAt: string | null;
  declinedAt: string | null; withdrawnAt: string | null;
  declineReason: string | null;   // <= 300 chars
  passed: boolean | null;         // set when reviewed
  evidenceId: string | null;      // id of the resulting EvidenceItem when passed
  item: EvidenceItem | null;      // the signed project_review item (userApproved false); the learner approves it like any other item
};

type QueueItem = {                // mentor view: requests addressed to the caller
  id: string; skill: string; subSkillId: string;
  stepTitleEn: string | null;     // from data/tracks.py
  rubric: string[];               // the rubric lines to answer, in order
  repoUrl: string; note: string; precheck: Precheck | null;
  createdAt: string; claimedAt: string | null;
};
```

### Learner endpoints (role: `learner`)

| Endpoint | Request | Response |
| --- | --- | --- |
| `POST /api/review-requests` | `{ mentorId, skill, subSkillId, repoUrl, note?, precheck? }` | `201 ReviewRequest`. Unknown track step: 404 `"Unknown track step."`. `repoUrl` not https: 422. `mentorId` resolved like shares: unknown slug or unlinked mentor → 422 `"This mentor cannot take review requests yet."`; resolved account not a `mentor` (checked in the database) or the caller → 422 `"Review requests can go only to a mentor account."`. Precheck over 16 KB → 422. Already a pending request to the same mentor for the same `skill` + `subSkillId` → 409 `"You already asked this mentor to review this step."`. Already 5 pending requests → 422 `"You have too many open review requests."` |
| `GET /api/review-requests` | – | `200 { requests: ReviewRequest[] }`, newest first, all statuses |
| `DELETE /api/review-requests/{requestId}` | – | `204`: status becomes `withdrawn` (row kept as history). 404 `"Review request not found."`; 409 `"This request is no longer pending."` |
| `DELETE /api/review-requests/{requestId}?purge=true` | – | `204`: permanently deletes a closed request (`reviewed`, `declined` or `withdrawn`) owned by the caller (AGENTS.md section 8). A pending request → 409 `"Withdraw this request before deleting it."`; 404 as above. Deleting a request does **not** delete evidence the learner already approved: the signed item lives in the learner's own evidence from then on and is removed the way any other item is |

### Mentor endpoints (role: `mentor`)

| Endpoint | Request | Response |
| --- | --- | --- |
| `GET /api/mentor/queue` | – | `200 { requests: QueueItem[] }`: pending requests addressed to the caller, oldest first |
| `POST /api/mentor/queue/{requestId}/claim` | – | `200 QueueItem`; sets `claimedAt` once (repeat claims keep the first time). Status stays `pending` and the learner may still withdraw. 404 / 409 as above |
| `POST /api/mentor/queue/{requestId}/decline` | `{ reason }` (1–300 chars) | `204`; status `declined`. 404 / 409 as above |

### Completing a review: `POST /api/mentor-review` gains optional `requestId`

Without `requestId` the endpoint is unchanged (no storage needed). With `requestId` (UUID):
- Storage must be configured (503 otherwise). The request must be addressed to the caller (404 `"Review request not found."` otherwise, also for other mentors) and `pending` (409). A request whose learner is the caller → 403 (cannot occur through the API; guarded anyway).
- `skill`, `subSkillId` and `artifactUrl` must equal the request's `skill`, `subSkillId` and `repoUrl` → otherwise 422 `"The review does not match the request."`.
- The response is the same `{ passed, item }`. The request becomes `reviewed` with `passed`, and, when passed, `evidenceId` and the signed `item`, so the learner can fetch and approve it. A failed review is still a completed review (`passed: false`, no item).
- This write uses the service-role key, only after the checks above, filtered on the request id, the caller as mentor and `status = pending`. No user token can set `reviewed`, `passed` or the item.

### Database (`supabase/migrations/20261119030000_review_requests.sql`)

- `review_requests`: learner and mentor ids (`on delete cascade` to `auth.users`), request fields with size checks, status and timestamps, result fields. Check constraints tie fields to status (e.g. an item only when `reviewed`).
- RLS, all with `(select auth.uid())`: the learner reads own rows, inserts own `pending` rows only toward an account whose `bridge_role` is `mentor` (restrictive policy, security-definer `public.is_bridge_mentor(uuid)` that returns only a boolean), moves own `pending` rows to `withdrawn`, and deletes own closed rows (not `pending`). The addressed mentor reads rows addressed to them and moves `pending` rows only to `pending` (claim) or `declined`; `reviewed` is written only by the backend with the service role. Nobody else reads or writes; deleting either account deletes the rows. Column-level grants limit what users can update (`status`, `claimed_at`, `decline_reason`; never `passed` or the item); a trigger rejects changes to request content and to closed requests and sets every timestamp to `now()` itself.
- A partial unique index on (`learner_id`, `mentor_id`, `skill`, `sub_skill_id`) where `status = 'pending'` backs the duplicate rule; the 5-pending cap is enforced in code.
- The signed `item` stored on a reviewed row is also verified by its signature wherever it is used.

---

## Market signals contract (proposed)

AGENTS.md section 5 "Change-driven updates" and demo step 8. Recorded market signals can lead, after a person approves, to a new `RequirementSet` version for a role. Everything is computed by code (`services/market_analysis.py`, rule `market-signals-v1`): no AI call, no scraping, no network beyond the store. Operator walkthrough: `MARKET_ANALYSIS.md`.

### Rules (`market-signals-v1`)

- A `MarketSignal` is a dated observation from a real recruiter, engineer, mentor or alumnus, never an instruction. Its free-text `observation` is shown to the operator and is never parsed. Only the structured `skills` and `criterionIds` tags can support a change.
- Explicit `criterionIds` are authoritative for existing criteria: when a signal has any, its skill tags do not also reweight other criteria (so one signal cannot spread across overlapping criteria). Skill tags still propose new criteria.
- A change needs at least `minMentions` distinct signals (default 2, range 1 to 10) for the role (and region, when the proposal names one).
- An existing non-mandatory, applicable criterion gains +1 weight, capped at 5. A tag that matches no existing criterion becomes a new non-mandatory criterion with weight 1 (an Arabic-only tag gets a stable `market-<hash>` id and keeps its Arabic label). Nothing is removed or down-weighted. Mandatory criteria, `not_applicable` criteria, rules and Eligibility are never changed by a signal.
- A proposal is inert: it changes nothing until approved. Approval checks that the proposal still targets the role's current version; otherwise it is marked `stale` and refused (409). Approval appends version `current + 1`; past versions are never edited.
- **Region.** A proposal may filter signals by region, but the approved version applies to the whole role (`appliesTo: "role"`). Region-specific requirement sets are a later data-model change.
- A signal's `observedOn` cannot be in the future (Cairo date). Signal ids are unique (409 on reuse).

### Effect of an approved version

- `load_role_catalogue()` overlays the approved versions from the store on top of `data/requirement_sets.py`, so `GET /api/roles` (`requirementVersion`), `/api/analyze`, `/api/score`, `/api/analyses`, `/api/progression`, `/api/opportunities`, mentor matching and badges all read the same current version. An approved version is used only when it continues the data file's versions (`latest + 1`, `+ 2`, …); a gap, or a collision with a hand-edited data-file version, stops the overlay for that role (the data file wins).
- Links are signed for a role and version, so links from an older version are rejected by `/api/score` and `/api/analyses` (422, as today): the student re-runs `/api/analyze`. A badge whose scope names an older version reads `renewal_due` (Trust layer contract).
- The backend reloads approved versions from the store at most every 30 seconds (in-memory store: on every request) and right after an approval. If the store cannot be read, it keeps the versions it last loaded and retries; on a cold start with no successful load it serves the data-file versions.

### Public: `GET /api/roles/{roleId}/requirement-sets` (no sign-in)

Reached through the Next.js proxy (GET only). Unknown role → 422 `"Unknown role. Choose a role from the role list."`.

```ts
type RequirementSetsResponse = {
  roleId: string;
  appliesTo: "role";                 // approved versions apply to the whole role, every region
  currentVersion: number;            // equals RoleSummary.requirementVersion
  versions: RequirementVersionView[]; // oldest first
};

type RequirementVersionView = {
  version: number;
  changedOn: string;                 // ISO date
  changeNote: string;                // public "why"; never contributor names or observations
  origin: "posting" | "market_signals"; // data file vs an approved market-signal proposal
  supportingSignals: number;         // how many market signals supported this version (0 for posting imports)
  criteria: Array<{ id: string; label: string; labelAr: string | null; weight: number; mandatory: boolean }>;
  changes: VersionChange[];          // against the previous version; [] for the first
};

type VersionChange = {
  kind: "added" | "reweighted" | "removed";   // "removed" only between hand-edited data-file versions
  criterionId: string;
  label: string;
  labelAr: string | null;
  oldWeight: number | null;          // raw requirement-set weights (not normalised)
  newWeight: number | null;
};
```

Privacy (AGENTS.md section 8): this response never contains a signal's `contributor`, `observation`, `source` or id, the proposal, or the reviewer's name. `changeNote` is written by the operator for students to read: 10 to 500 characters, no private names and no confidential employer details (the operator is responsible; the CLI repeats the rule).

### Operator endpoints (no browser route)

Every endpoint below needs the header `X-Bridge-Admin-Secret` equal to `BRIDGE_ADMIN_SECRET` (at least 32 bytes), the same operator check as badge revocation. Unset or shorter → 503 `"Admin access is not configured."`; missing or wrong → 403 `"Your account does not have access to this."`. There is no loopback or local-development exception: behind the Next.js proxy every request comes from 127.0.0.1. These paths are never in the proxy allowlist (`frontend/src/lib/server/allowlist.ts`); the operator uses `scripts/market_admin.py` against the backend directly. Storage is chosen like saved analyses: `BRIDGE_MEMORY_STORE=true` → memory; all three Supabase variables → Supabase; otherwise 503 `"Saving is not configured."`. Store failure → 503 `"Saving is temporarily unavailable."`.

```ts
type MarketSignal = {
  id: string;            // slug; server-made "signal-<hex>" when omitted
  role: string;          // roleId in the catalogue
  region: string;        // 1..200
  observation: string;   // 1..1000, context for the operator only, never parsed
  contributor: string;   // 1..200, role and organisation ("Engineering manager, fintech"), not a private name unless consented
  observedOn: string;    // ISO date, not in the future
  source: string;        // 1..200, how it was collected, e.g. "interview, 2026-11-18"
  skills: string[];      // ≤ 20 tags of ≤ 100 chars
  criterionIds: string[]; // ≤ 20 ids from the role's current version
};                        // at least one skill or criterion id

type CriterionChange = { kind: "reweight" | "add"; criterionId: string; label: string;
                         oldWeight: number | null; newWeight: number; signalIds: string[]; reason: string };

type RequirementProposal = {
  id: string; roleId: string; region: string | null; baseVersion: number; createdOn: string;
  signalIds: string[]; changes: CriterionChange[]; proposedCriteria: Criterion[]; rationale: string;
  status: "proposed" | "approved" | "stale";
  approvedVersion: number | null; approvedBy: string | null; approvedOn: string | null;
};
```

| Endpoint | Request | Response |
| --- | --- | --- |
| `POST /api/market-signals` | `MarketSignal` (id optional) | `200 MarketSignal`. 422 unknown role, unknown criterion id, no tags, future date; 409 duplicate id |
| `GET /api/market-signals?roleId=&region=` | – | `200 { signals: MarketSignal[] }`, newest first; region compared case-insensitively |
| `POST /api/requirement-proposals` | `{ roleId, region?: string, minMentions?: 1..10 }` | `200 RequirementProposal` (stored, `proposed`). 422 `"No market signals match this role and region."` or `"No supported change yet. Add corroborating signals or skill tags."` |
| `GET /api/requirement-proposals?roleId=` | – | `200 { proposals: RequirementProposal[] }`, newest first |
| `GET /api/requirement-proposals/{id}` | – | `200 RequirementProposal`; 404 `"Unknown proposal."` |
| `POST /api/requirement-proposals/{id}/approve` | `{ reviewer: 1..100, note: 10..500 }` (`note` becomes the public `changeNote`) | `200 { proposal, requirementSet: { roleId, version, changedOn, changeNote, criteria } }`. 404 unknown; 409 already approved, or stale (the proposal is then stored as `stale`) |

### Database (`supabase/migrations/20261120000000_market_signals.sql`)

- `market_signals` (signal fields above, `created_at`) and `requirement_proposals` (proposal fields, `changes` and `proposed_criteria` as jsonb): RLS on with **no policies**, and every grant revoked from `anon` and `authenticated`. Only the backend's service role reads or writes them.
- `requirement_set_versions` (`role_id`, `version`, `changed_on`, `change_note`, `criteria` jsonb, `signal_count`, plus service-only `source_urls`, `market_signal_ids`, `proposal_id`, `approved_by`, `created_at`); primary key (`role_id`, `version`), so two approvals cannot both create the same version. A row exists only for an approved version. RLS on; `anon` and `authenticated` may `select` only the public columns (`role_id, version, changed_on, change_note, criteria, signal_count`, column-level grant) through a read-all policy; no user insert, update or delete. The backend reads and writes with the service role.
- Check constraints mirror the length limits above (`change_note` 10 to 500 characters, `version >= 2`, `status` values, jsonb types and sizes).

---

## Market skills contract (proposed)

A skill map grouped into tracks, a mapping of a student's evidence onto it, and a market-based progression plan. Everything is computed by code (`services/market_skills.py`): no AI call, no scraping, no network. Data: `data/market_skills.json` (a draft planning map, `reviewStatus` as in the file); operator notes and source policy: `MARKET_SKILLS.md`.

### Rules

- **Never scores.** `affectsScoring` is always `false`. Nothing here changes Readiness, Fit, Eligibility, a requirement set or a badge.
- **Counts are live.** `checkedPostings` is computed on every request from the role catalogue (`load_role_catalogue()`, so approved market-signal versions are included): the number of checked roles (`checked_on` set) whose latest requirement set has at least one criterion that maps to the skill. `totalCheckedPostings` is the number of checked roles with a requirement set. The `checkedPostingMentions` snapshot in the data file is never read by the API.
- **Matching (`skills-match-v1`)** is deterministic whole-word matching after `services/scoring.py::_normalize`, never AI. A skill's phrases are its `label`, its `aliases` (minus a fixed list of generic one-word aliases such as "planning" or "automation") and, when the skill id is a `SKILL_TAGS` tag in `services/missing_from_cv.py` (`html`/`css` → `html-css`), that tag's phrases. A criterion maps to a skill when one of its `skills` tags equals the skill id (case-folded) or its `label` contains a phrase. An evidence item maps to a skill when its `claim + quote` contains a phrase. So "Java" never matches "JavaScript".
- **Only countable evidence counts** (`services/readiness_v1.py::countable_evidence`, readiness-v2): approved items; LinkedIn and GitHub items only when they back an approved CV or manual claim. Signatures are checked like `POST /api/score`: any forged item → 422 `"Evidence could not be verified. Re-add the source and try again."`. No signing key → 503.
- `marketEvidence`: `"both"` when `checkedPostings > 0` and the skill cites at least one non-posting source; `"postings"` when only checked postings back it; `"market_sources"` when `checkedPostings` is 0.
- **Core skills** (`coreSkillIds` in the data file) are the "everyone" layer: English, communication, Excel, SQL, data literacy, AI literacy, ethical AI use.
- **Stale.** A skill is stale when no checked posting asks for it and every market source it cites is more than 90 days older than today (Cairo date). A source's age is measured from its `publishedOn`, or from its `checkedOn` when it has no exact publication date. Computed live by the API; `scripts/refresh_market_skills.py` writes the same flag into the data file as a snapshot.
- Arabic labels (`labelAr`) are `null` until a person writes one. Never machine-translated. The editorial labels in `data/coach_plan.json` fill them on load (see "Arabic labels from the coach guide" below).
- New sources are added by a person (title, URL, publisher, checked date) or arrive as `MarketSignal` records from real conversations (Market signals contract). Never automated collection or scraping.

### `GET /api/skills/map` (public, no sign-in, code only)

```ts
type SkillsMapResponse = {
  version: number;                 // data file version
  generatedOn: string;             // ISO date the data file was last refreshed
  reviewStatus: string;            // "draft" until a person reviews the map
  affectsScoring: false;
  sources: Array<{ id: string; title: string; url: string | null; publisher: string; checkedOn: string;
                   publishedOn: string | null }>;   // publishedOn added: ISO publication date when the source has an exact one
  coreSkillIds: string[];
  categories: Array<{
    id: string; label: string; labelAr: string | null; summary: string;
    positions: Array<{ id: string; label: string }>;
    skills: MapSkill[];            // the category's skills, in data-file order
  }>;
};

type MapSkill = {
  id: string; label: string; labelAr: string | null;
  core: boolean;
  checkedPostings: number;         // computed live (see Rules)
  totalCheckedPostings: number;
  marketEvidence: "postings" | "market_sources" | "both";
  stale: boolean;                  // added: see "Stale" below
  addedOn: string | null;          // added: date the skill entered the map (null = first version)
  lastChangedOn: string | null;    // added: date the refresh script last saw its count rise
  sourceIds: string[];             // added
};
```

### `POST /api/skills/profile` (code only)

Request `{ evidence: EvidenceItem[] }` (signed, at most 200).

```ts
type SkillsProfileResponse = {
  tracks: Array<{
    categoryId: string; label: string; labelAr: string | null;
    coverage: { have: number; total: number };
    skills: Array<{
      id: string; label: string; core: boolean;
      status: "have" | "missing";
      bestTrustLevel: TrustLevel | null;   // best level among the countable items that match
      evidenceIds: string[];               // countable items that match, in request order
      checkedPostings: number;             // added
      totalCheckedPostings: number;        // added
    }>;
  }>;
  unmatchedEvidenceIds: string[];          // countable items that match no skill, in request order
  ruleVersion: "skills-profile-v1";
};
```

- One track per category. Tracks are sorted by coverage (`have / total`) desc, then `have` desc, then label. Skills inside a track: core first, then `checkedPostings` desc, then label.
- Uncountable items (unapproved, or unbacked LinkedIn/GitHub) appear nowhere: not in `evidenceIds`, not in `unmatchedEvidenceIds`.

### `POST /api/progression/market-plan` (code only, under one second)

Request `{ evidence: EvidenceItem[] (signed, ≤ 200), targetCategoryId?: string, targetRoleId?: string, chosenSkillIds?: string[] (≤ 20) }`. `chosenSkillIds` are skills the student picked (normally from `optional` or `emerging`); an id that is not in the map → 422 `"Unknown skill. Choose a skill from the skills map."`.

```ts
type SkillStep = {
  id: string; label: string;
  status: "have" | "missing";
  bestTrustLevel: TrustLevel | null;
  why: string;              // "Asked for in 8 of 12 checked postings", or "Named in current market sources (WUZZUF Careers)"
  proofArtifact: string;    // short fixed template per skill type, never AI-written
  checkedPostings: number;
  totalCheckedPostings: number;
  optional: boolean;        // added: true only in groups.optional
  sourceStale: boolean;     // added: the skill is stale (see Rules)
};

type EmergingStep = SkillStep & {
  addedOn: string;          // ISO date the skill entered the map or its checkedPostings rose (the latest)
  source: { title: string; url: string | null; publisher: string };  // what backs that change
};

type MarketPlanResponse = {
  dataVersion: string;      // "market-skills-<version>@<generatedOn>+catalogue-<8 hex>" (hash of role ids and requirement versions)
  ruleVersion: "market-plan-v1";
  targetCategoryId: string | null;
  targetRoleId: string | null;   // added
  groups: {
    everyone: SkillStep[];  // core skills
    lane: SkillStep[];      // the target category's skills that are not core and not in `role`
    role: SkillStep[];      // skills mapped from the target role's latest requirement set, not core
    notNeeded: Array<{ id: string; label: string; reason: string }>;
    emerging: EmergingStep[]; // "New in the market": changed in the last 60 days, newest first
    optional: SkillStep[];  // skills the student may choose to add ("tweak it"), each optional: true; at most 12
  };
  optionalTotal: number;    // how many optional skills there were before the cap of 12 ("12 of 62")
  steps: SkillStep[];       // missing core, then chosen, then role, then lane (see below)
  marketUpdatedOn: string;  // latest of the map's generatedOn and the newest approved market-signal version date
  disclaimer: string;
  affectsScoring: false;    // added
};
```

- Each skill appears in at most one of `everyone`, `role`, `lane` (in that precedence). Inside each group: `checkedPostings` desc, then label.
- `role` is filled only when `targetRoleId` is given. Any role in the catalogue with a requirement set works, including `experienced_job` roles. Unknown role → 422 `"Unknown role. Choose a role from the role list."`.
- When `targetCategoryId` is missing, it is inferred from the target role's family: backend, frontend, fullstack, mobile, qa → `software-engineering`; data, ml_ai → `data-ai`; devops_cloud, cybersecurity → `cloud-devops-security`; embedded → `automation-embedded`; `other` → the non-core category with the most skills in common with `role` (ties: data-file order). With neither, `targetCategoryId` is `null` and only `everyone` is filled. Unknown category → 422 `"Unknown skill track. Choose a track from the skills map."`.
- `notNeeded` = skills the student has that are not core, not in the lane and not in the role, with the neutral reason `"Not asked for in this lane's checked postings"`. Empty without a target. A skill is never called worthless.
- `steps`: missing skills of `everyone`, then the missing chosen skills (request order), then missing `role`, then missing `lane` skills, without repeats. The list is cut at `max(5, missing core + missing chosen)`, so chosen skills are never dropped. A chosen skill the student already has is not a step.
- `emerging` ("New in the market"): a skill whose change date is within 60 days of today (Cairo date, inclusive) and not after it. A skill's change date is the latest of: its `addedOn` in the data file (`null` = in the first version of the map, never "new"), its `lastChangedOn` (set by `scripts/refresh_market_skills.py` when its count rose), and the `changedOn` of any requirement-set version (version ≥ 2, including approved market-signal versions) of a checked role that first maps a criterion to the skill. `source` is that version's posting or "BRIDGE market signals" for a data-file change, the skill's first source. Order: change date desc, then label. A skill may also appear in another group.
- `optional`: skills not core, not in the lane, not mapped from the target role, and not already held, that either belong to a neighbouring track (a non-core category sharing at least 2 non-core skills with the lane) or are market-source-only skills of the core-human track. A skill's "shared count" is the largest number of non-core skills that any category containing it (other than the lane) shares with the lane (0 without a lane). Order: shared count desc, then `checkedPostings` desc, then `marketEvidence` (`both`, `postings`, `market_sources`), then label. The first 12 are returned; `optionalTotal` is the uncapped count.
- `disclaimer`: `"A market-based guide from checked postings and market sources. It is not a hiring prediction and never changes your Readiness or Fit."`


### Arabic labels from the coach guide (added)

`labelAr` on map skills and categories (and on profile tracks) is filled, when the map file has `null`, from `data/coach_plan.json`: `skillLabelsAr[skillId]` for skills and the matching lane's `labelAr` for categories. These are editorial UI labels written by a person, not machine translations and not source quotes. A skill or category without one stays `null`. The merge is a pure read-only function (`services/market_skills.py::with_coach_labels`) applied when the map file is loaded; it never changes the data file, counts or matching.

---

## Coach guide contract (proposed)

The "Progression coach": a fixed, bilingual learning guide drawn from the draft market-skills map. **A learning guide, not a score.** Code only (`services/coach.py`): no AI call, no network, no candidate data. Data: `data/coach_plan.json` (which skills form the core layer and each lane, short lane notes, one proof artifact per layer, Arabic labels), checked on every load against `data/market_skills.json`.

### `GET /api/coach` (public, no sign-in, code only)

```ts
type CoachSkill = {
  id: string; label: string; labelAr: string;
  demand: "high" | "medium";               // from the map file
  scope: "cross-role" | "role-specific";   // from the map file
  checkedPostings: number;                 // computed live, as in GET /api/skills/map
  totalCheckedPostings: number;
  note: string;                            // the map file's note for the skill
};
type CoachLayer = {
  id: string;                              // "core", or a market category id
  label: string; labelAr: string;
  description: string; descriptionAr: string;
  skills: CoachSkill[];                    // core: 5-7 cross-role skills; lane: 3-5 skills of that category
  proofArtifact: { en: string; ar: string };
};
type CoachResponse = {
  version: number; generatedOn: string;    // the coach file's own
  reviewStatus: "draft";
  affectsScoring: false;
  sourceMap: "data/market_skills.json";
  totalCheckedPostings: number;            // live checked postings with a requirement set
  sourceCount: number;                     // sources in the map
  core: CoachLayer;
  lanes: CoachLayer[];                     // one per non-core category of the map, in coach-file order
  disclaimer: { en: string; ar: string };
  methodologyNote: { en: string; ar: string };
};
```

- Rules checked on load (else 500 `"The coach guide is not available right now."`, never a partial guide): every core skill is in the map and `cross-role`; every lane id is a map category, the lanes cover every non-core category exactly once, and each lane skill belongs to its category; every listed skill has an Arabic label; both files stay `draft` with `affectsScoring: false`.
- Personalisation happens in the page, not here: `/coach` shows each skill's have/missing status and trust level exactly as `POST /api/skills/profile` returns them, and "New in the market", "Add to your plan" and "Your next steps" exactly as `POST /api/progression/market-plan` returns them (`targetCategoryId` = the chosen lane, `chosenSkillIds` from the flow). The coach never ranks, scores or changes Readiness or Fit.

---

## Proposed (not locked; lock each here before building)

From AGENTS.md section 11, in build order:

- **Day 2:** `POST /api/evidence/github`, `/social-export`, `/screenshot`; "missing from CV" suggestions.
- **Day 3:** `POST /api/plan`, `POST /api/plan/recompute` (what-changed diff); `POST /api/mentor-review`; `POST /api/badges/issue`, `GET /api/badges/{id}`; `POST /api/recorded-answer`; `POST /api/evidence/project`.

---

## Legacy contract: `POST /api/analyze-readiness`

Kept for the current deployed demo. Request `{ profile: StudentProfile; opportunity?: Opportunity; opportunityText?: string }`; response `{ report: ReadinessReport; actionPlan: Array<{ day, title, description, completed? }>; scoreBreakdown: { documentReadiness, skillsMatch, experienceRelevance, eligibilityMatch, communicationReadiness, total } }`. See `models/schemas.py` for the exact fields. Weights 20/25/25/20/10; `report.score` must equal `scoreBreakdown.total`.
