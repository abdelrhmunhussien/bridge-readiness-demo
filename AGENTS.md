# AGENTS.md — BRIDGE BuildCamp Sprint

Read this file fully before any task. It overrides generic habits. `PROJECT_BRIEF.md` holds the API contract; this file holds the goal, rules, plan and setup. The BRIDGE strategy documents are background reference; where they differ, this file wins for the sprint.

## 1. Goal and core idea

Win one of the 10 accelerator places at BitRoot BuildCamp with a 4-day demo of BRIDGE.

**Segment for this sprint: tech internships and entry-level tech roles in Egypt.** Do not add scholarships, fellowships or other categories this week.

**BRIDGE is a trust and readiness layer between a candidate and a tech role.** The full loop:

1. **Evidence.** Build an evidence-backed picture of the candidate from several sources, showing how much of each claim is backed up (the trust ladder, section 4).
2. **Match.** Match them to real, checked roles on two lenses: **who they are now** and **where they want to go**.
3. **Two paths.**
   - **Ready path:** prepare to apply, practise the interview, and (roadmap) complete a company's pre-hire training track so they can start work on day one.
   - **Gap path:** a learning-by-doing plan of projects, curated external resources, feedback and follow-ups. The plan updates when the target company's requirements or the market change.
4. **Mentors.** At checkpoints where human judgement matters, the candidate is matched to a mentor with relevant experience for their specific gaps.
5. **Badges.** Reviewed evidence earns scoped, expiring BRIDGE badges the candidate can share.
6. **Alumni loop.** Candidates hired into tech roles can become alumni mentors, report market signals and refer candidates, so the platform improves with every hire.

**BRIDGE does not host courses.** It links to existing videos and courses, and owns the projects, feedback, mentoring and follow-ups. Every completed project or reviewed session becomes evidence that raises readiness.

**Who pays (pitch, not built this week):**
- **Companies:** pre-hire training tracks, sponsored mentoring by their engineers, and access to candidates whose evidence is already checked.
- **Sponsors** (universities, NGOs, donor programmes): readiness and mentoring cohorts.
- **Candidates:** paid mentor reviews, mock interviews and group clinics. BRIDGE takes a commission.

**The edges to protect in every decision:**

1. **Trust layer.** Every claim, mentor and badge rests on evidence with a visible trust level.
2. **Checked, Arabic-first role data.** Every role is checked by a human against its official source, with the check date shown.
3. **Plans that follow the company and the market.**
4. **Deterministic, explainable numbers.** Code computes every score, state, ranking, match and badge decision. The AI extracts and explains only.

If a task does not strengthen one of these or the live demo, it waits until after BuildCamp.

## 2. Demo story (what judges must see, in order)

1. A landing page that shows the product. Arabic and English both visible.
2. Upload a CV (Arabic or English) and choose a **target role**. The profile fills itself in as claims, all marked **Claimed**.
3. Add sources: LinkedIn PDF, GitHub, screenshots or a social export. Claims move up the trust ladder, and BRIDGE shows **achievements missing from the CV**.
4. A role list in two groups: **"Fits you now"** and **"Moves you toward your target role"**, each with check status and date.
5. Open one role: the four views (section 3), with the **single highest-impact gap** at the top.
6. Choose a path:
   - **Ready:** application checklist and interview practice with recorded answers.
   - **Gaps:** a learning-by-doing plan with one project, curated resources, checkpoints and follow-up dates.
7. What-if: tick "I will finish this project" or "connect GitHub", and Fit and Readiness update instantly with no AI call.
8. **Market moment:** the company's requirements change, and the plan updates with "what changed and why".
9. **Mentor match:** the top 3 founding mentors for this gap, each with "why this mentor", and a preparation packet the candidate approves.
10. **Badge:** a badge page for evidence that was actually reviewed, showing its scope, evidence, reviewer, rubric version and expiry.
11. Pitch close: the alumni loop and company tracks as the roadmap.

## 3. Four separate views (never merged into one number)

| View | What it answers | Form |
| --- | --- | --- |
| **Opportunity Confidence** | Is this role real and current? | A label: "Primary-source checked on [date]", "Unverified" or "Warning signals". No number |
| **Eligibility** | Are the mandatory requirements met? | Each requirement: satisfied / unmet / unresolved / not applicable. No number. Unresolved is not failure |
| **Fit** | How relevant is this profile, and does the role move them toward the target role? | 0 to 100 from code, plus a goal-alignment tag |
| **Readiness** | How strong is the evidence for the selection criteria? | 0 to 100 from code, weighted by trust level (section 5) |

- Adapt `services/scoring.py`: take eligibility out of the weighted number and turn it into per-requirement states. Version the scoring rules.
- No score is an acceptance probability. Say so on screen: "This is a readiness measure, not a hiring prediction."

## 4. The trust ladder

Every piece of evidence becomes an `EvidenceItem` with one trust level, assigned **by code from the source type**, never by the AI.

| Level | Meaning | Sources that can reach it |
| --- | --- | --- |
| **Claimed** | Only the candidate says it | CV, manual entry |
| **Supported** | A second source supplied by the candidate agrees | LinkedIn PDF, Meta/Instagram JSON export, screenshots of own posts, uploaded certificates, letters or offer letters |
| **Verified** | BRIDGE confirmed it with an independent source | Public GitHub activity fetched by BRIDGE, a credential URL on the issuer's site that BRIDGE resolves, a referee or company who confirms through a BRIDGE link |
| **Demonstrated** | Shown inside BRIDGE | Plan projects reviewed against a rubric (by BRIDGE's rubric or a mentor), assessment answers, recorded interview answers scored on content |

Rules:

- **Anything the candidate uploads is at most Supported.**
- **Verified means BRIDGE confirmed that the evidence exists.** GitHub activity proves activity, not mastery or authorship; word it that way.
- **Never claim fraud detection.** Show disagreements as "sources disagree, please check".
- An item matching a CV claim raises that claim's level. An item with no matching CV claim becomes a suggestion: "Add this to your CV."
- **LinkedIn and GitHub items count only when they back an approved CV or manual claim** (the same matcher as the "missing from CV" screen); unmatched ones are suggestions and earn no credit.
- **The same ladder applies to mentors' expertise.** A mentor's claimed role is Claimed until backed by evidence.

## 5. Scoring, gaps and plans (all deterministic)

- **Requirement sets.** Each role has a versioned set of selection criteria with weights: `RequirementSet { roleId, version, changedOn, changeNote, criteria: [{ id, label, weight, mandatory }] }`.
- **Readiness v2.** For each criterion, credit comes from the best evidence linked to it: none 0, claimed 0.25, supported 0.5, verified 0.75, demonstrated 1.0. Readiness = weighted average × 100. Rule version `readiness-v2` (with `fit-v2`, `eligibility-v2`).
- GitHub items count only when they back an approved CV or manual claim; unmatched ones are "Add this to your CV." suggestions.
- **Highest-impact gap** = the criterion with the largest `weight × (1 − credit)`, among criteria a candidate can improve before the deadline.
- **Plans.** For the top gaps, choose a mission from templates: a project brief, curated resources, checkpoints, an expected artifact, follow-up dates, and the checkpoint where a mentor is suggested. The AI may draft wording; it may not invent projects outside the templates or any resource links.
- **Resource links only from the curated list** in `data/resources.py`, each with title, provider, URL, language, level and the date a human checked it. Never let the AI generate a URL.
- **Change-driven updates.** When a role's `RequirementSet` version changes, or a relevant `MarketSignal { role, region, observation, contributor, date, source }` is added, recompute scores and the plan and show a "what changed and why" diff. Market signals come from real recruiter, engineer, mentor or alumni conversations, with the source recorded.

## 6. Evidence sources (layers)

| Layer | Input | Processing |
| --- | --- | --- |
| CV | PDF or DOCX | AI extracts claims for user approval |
| LinkedIn | The user's own "Save to PDF" | Same extractor. Arabic-language profiles can't use Save to PDF, so offer screenshots instead |
| GitHub | Username | Public API, server-side, with `GITHUB_TOKEN` |
| Social media | Meta/Instagram JSON export, screenshots of own posts, or pasted links | Allowed files only (section 8). No API logins, no scraping |
| Projects | Plan projects submitted as a repo link, demo link or write-up | Reviewed against the mission rubric |
| Mentor reviews | A mentor's structured review of a project or mock interview | Rubric-based; produces Demonstrated items |
| Interview practice | Recorded answers to role-relevant technical and behavioural questions | Transcribe, then score on structure, relevance, clarity and English fluency |

**Never build:** face, expression or emotion analysis; personality inferred from posts, voice or video; reading accounts the user did not hand over; LinkedIn scraping.

## 7. Mentors, alumni and badges

### Mentor matching

- **When:** at plan checkpoints that need human judgement (project review, mock interview, a readiness check before applying). Not a general chat or directory.
- **Matching is computed by code** from: overlap between the mentor's evidenced expertise and the candidate's top gaps; target-role match (holds or recently held it, ideally in Egypt); language; availability; and the **style preference the candidate states** (direct critique or encouragement, structured or open). The optional self-report personality questionnaire may be shown as context only and never drives the match.
- Show the top 3 with "why this mentor".
- **Preparation packet:** the gap, the project and the relevant evidence, approved by the candidate. Nothing else from the profile is shared.
- **Booking:** a calendar link. No in-app payments or chat this week.

### Alumni loop (roadmap, with data model now)

- A candidate whose tech hire is confirmed (company or workplace confirmation = Verified; offer letter = Supported) may become an **alumni mentor**.
- Alumni mentor at their own level (their path, project reviews, mock interviews). Senior mentors handle deeper technical review.
- Alumni may report market signals and refer candidates through their employer's own referral programme.
- With consent, an alumnus's anonymised path (what they had, how long the plan took, interview topics) becomes outcome data.
- Alumni must not share confidential employer interview content, must disclose when mentoring for their own company, and never influence a hiring decision.

### BRIDGE badges

- Each badge links to a page showing: scope (what it covers and does not), evidence and trust levels, reviewer, rubric version, issue date and expiry.
- Types: **skill evidence**, **track completion**, **company track** (roadmap), **founding or alumni mentor**, **partner employer** (roadmap).
- **Only Verified or Demonstrated evidence can earn a badge.** Claimed-only never does.
- Badges expire, are tied to rubric and requirement versions, can be flagged for renewal when requirements change, and can be revoked with an appeal route.
- Private by default; the holder chooses to share.
- Never say "certified" unless a named assessor and scope are shown.

### Payment integrity

- Payment buys support (a review, a session, a clinic), **never a score, a trust level or a badge**.
- Mentors are never paid more for positive reviews.
- A mentor review raises readiness only through rubric-based evidence recorded in BRIDGE.

## 8. Privacy

- The user chooses every source and approves every extracted item before it counts. They can delete any item.
- **Meta/Instagram exports:** read only the user's own posts, pages they manage and their profile information. Never open messages, friends or followers lists, likes, others' comments or ad-interest files. Process in memory, keep only approved `EvidenceItem`s, and delete the raw export immediately.
- Drop content about religion, politics or health (sensitive data under Egypt's Law 151/2020). Remove other people's names from tagged posts.
- Delete recordings after transcription unless the user chooses to keep them.
- Mentors see only the approved preparation packet. Mentor profiles show only what the mentor approved.
- Past-applicant, past-hire and alumni data is consented, anonymised, stored only under `data/private/` (gitignored), and shown as aggregates only when at least 5 records exist for that role or company.
- Never commit, log or send to unapproved tools any user data, export or API key. No secrets in `NEXT_PUBLIC_` variables.

## 9. Hard rules

- **No fake data on screen.** No sample roles, invented companies, invented mentors, made-up traction, fictional company tracks or placements BRIDGE did not make. Synthetic fixtures live only in tests and the clearly labelled fallback.
- **Founding mentors** are real people who agreed to be listed, labelled "Founding mentor", never presented as BRIDGE placements.
- **Company pre-hire training and the alumni loop are roadmap only** unless real participants exist. Disclose on screen any company connected to the founders.
- **Badges are labelled "Pilot"** this week and issued only for evidence that was really reviewed.
- **Score invariant.** Any number shown must equal its code-computed value.
- **Quote check.** When the AI links evidence to a criterion, it returns a verbatim quote from the source. Code checks the quote exists; if not, the link is dropped and the criterion stays unresolved.
- **Language rules.** Say "appears satisfied / unmet / unresolved", "checked on [date]" and "readiness measure, not a hiring prediction". Never say "guaranteed", "non-fakeable", "AI-proof", "certified" without an assessor, or "employers trust BRIDGE".
- **Auth is Supabase only** (PROJECT_BRIEF.md "Auth contract"): roles `learner`, `mentor`, `company`, read only from the token's `app_metadata.bridge_role`, never from `user_metadata`. Mentor and company roles are set by an admin, never self-selected. Companies and mentors see a learner's data only through a share the learner created. The anonymous single-session flow keeps working.
- **No payments, admin panel or scraping** this week. Requirement sets, mentors and resources are edited as data files.
- **One AI provider at runtime** through the existing `AI_PROVIDER` switch. No multi-provider router. At most one retry, only after a fast transient failure (connection error, 429, 500, 502, 503, 504) and only if 10 seconds of the same deadline remain; never after a timeout, refusal or bad output. Both attempts share the 30-second deadline, which stays inside the 65-second proxy limit.
- **Model IDs only from the provider's current model list,** set through the existing `OPENAI_*_MODEL` / `GROQ_*_MODEL` variables.
- **Contract first.** New or changed endpoints go into `PROJECT_BRIEF.md` before code.
- **Don't refactor beyond what this file requires.**
- **Next.js warning.** Read the relevant guide in `frontend/node_modules/next/dist/docs/` before frontend changes (see `frontend/AGENTS.md`).

## 10. Architecture (current, keep it)

- Backend: FastAPI in `routes/`, Pydantic models in `models/schemas.py`, logic in `services/` (`scoring.py`, `opportunity_parser.py`, `report_generator.py`, `ai_provider.py`).
- Data files: `data/opportunities.py` (checked roles, types `internship`, `entry_level_job` and `experienced_job`; each role names its employer as the source, never as the checker), `data/requirement_sets.py`, `data/resources.py`, `data/mentors.py`.
- Frontend: Next.js + TypeScript + Tailwind in `frontend/`. The browser calls only same-origin `/api/*` routes, which forward to FastAPI.

## 11. Planned additions (lock each in `PROJECT_BRIEF.md` first)

1. **Evidence model:** `EvidenceItem { id, claim, category, sourceType, sourceRef, quote, trustLevel, linkedCriteria[], userApproved }`.
2. **Ingestion:** `POST /api/evidence/cv`, `/linkedin-pdf`, `/github`, `/social-export`, `/screenshot`, `/project`. Each returns proposed items for approval.
3. **Profile goal:** a target role and a stated mentoring-style preference on the profile.
4. **Roles:** `GET /api/opportunities?lens=now|goal` returns checked roles, ranked by code, with confidence labels.
5. **Analysis:** returns the four views, per-criterion evidence (`status`, `evidenceIds`, `bestTrustLevel`, `credit`), the highest-impact gap, and the rule versions used.
6. **`POST /api/score`:** deterministic recalculation for what-if, with no AI call, well under one second.
7. **Plans:** `POST /api/plan` and `POST /api/plan/recompute` (with the "what changed and why" diff).
8. **Interview practice:** `POST /api/recorded-answer` produces `demonstrated` items.
9. **Mentors:** `Mentor { id, displayName, label: "founding" | "alumni" | "expert", roles[], expertise: EvidenceItem[], languages[], styles[], bookingUrl, consentToList }`; `POST /api/mentors/match` returns the top 3 with reasons; `POST /api/mentor-review` records a rubric-based review as `demonstrated` evidence.
10. **Badges:** `Badge { id, type, scope, notCovered, evidenceIds[], reviewer, rubricVersion, issuedOn, expiresOn, status: "active" | "renewal_due" | "expired" | "revoked", visibility, pilot: true }`; `POST /api/badges/issue` (code-checked eligibility); `GET /api/badges/{id}` for the badge page.

## 12. UI direction

- Brand from the strategy: dark navy `#0A0E1A`, electric cyan `#22D3EE`, white and muted slate text. Replace the current `#00F5FF` accent. No bright-gradient EdTech look. Sentence-case headlines.
- Fix `globals.css` so the body uses Geist, not Arial. Collapse the hero after the first click. Remove the developer note from the UI.
- One visual system for trust levels and eligibility states (icon + label + colour), readable without colour alone.
- Components: `SourceConnector`, `TrustBadge`, `MissingFromCv`, `RoleList` (two lenses), `ConfidenceLabel`, `EligibilityRows`, `FitMeter`, `ReadinessRing`, `TopGapCard`, `CriterionRow`, `WhatIfPanel`, `PlanBoard`, `ChangeDiff`, `MentorMatch`, `PrepPacket`, `BadgePage`, `ShareCard`.
- Arabic/English toggle with right-to-left layout. Every screen works at 390 px wide.

## 13. Four-day plan

Thin vertical slices: something working end to end every day. Mentors and badges stay thin; the trust layer and readiness loop come first.

| Day | Build | Data and people (in parallel) | Done when |
| --- | --- | --- | --- |
| 1 | Evidence model, CV + LinkedIn ingestion, trust ladder, four views, readiness-v1, top gap, `/api/score`, new report screen with what-if | Check 15 to 20 real Egyptian tech internships and entry roles with requirement sets and weights | A real role shows all four views with quotes, and a what-if tick updates Fit and Readiness instantly |
| 2 | GitHub, screenshots and social export, missing-from-CV, target role and two-lens role list | Curated resource list and 3 to 5 project mission templates; market signals from 5+ engineers or recruiters; recruit 5 to 10 founding mentors with consent | Adding GitHub or a screenshot visibly raises Readiness; the two lists differ sensibly for a test profile |
| 3 | Gap-path plan, requirement versioning and recompute diff, mentor matching and prep packet, mentor review → Demonstrated, pilot badge page, recorded interview answers, Arabic/English toggle, landing page | 20+ testers on their phones; at least one founding mentor reviews a real tester project; **price test**: offer a mentor review at a real price and record who agrees to pay | A requirement change updates the plan; a reviewed project raises Readiness and issues a pilot badge |
| 4 | Fix tester findings only, freeze code by midday, record a backup demo video | Pitch numbers from real tester and price-test data | The demo runs twice in a row with no errors on the deployed URL |

Stretch, only if Days 1 to 3 are done: referee confirmation producing a Verified item; past-hire summary for a role with 5+ consented records.

## 14. Commands

Backend (repository root):

```sh
python3 -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt
export AI_PROVIDER=openai OPENAI_API_KEY=...   # never commit
python -m uvicorn routes.analyze_readiness:app --host 127.0.0.1 --port 8000
python -m unittest discover -s tests -v
```

Frontend:

```sh
cd frontend
npm ci
BACKEND_API_URL=http://127.0.0.1:8000 npm run dev
npm run lint
npm run build
```

## 15. Verification gate (every slice, before moving on)

1. Backend tests pass. Add tests for every new endpoint, including:
   - every displayed number equals its code-computed value
   - eligibility is never folded into a numeric score
   - the quote check
   - trust levels come only from source type, and uploads never reach Verified
   - disallowed export files are never read
   - plans contain only curated resource URLs
   - a requirement-set version change produces a recompute diff
   - mentor matching is deterministic and never uses personality-questionnaire results as a ranking input
   - badges are issued only from Verified or Demonstrated evidence
   - payment status never changes a score, trust level or badge decision
2. Frontend passes `npm run lint` and `npm run build`.
3. Run the flow in a browser and take screenshots at desktop and 390 px width. Look at them before calling the slice done.
4. Run the `reviewer` agent on the diff and fix every critical or high finding.

## 16. One-time setup (run when the user says "build the setup")

Do these in order. Do not overwrite existing secrets or files you were not asked to change.

1. Create and switch to branch `buildcamp`.
2. Create `CLAUDE.md` at the repository root containing only the line `@AGENTS.md`.
3. Append to `.gitignore` (skip lines already present): `data/private/`, `uploads/`, `*.sqlite`, `*.db`, `*.pem`, `.claude/settings.local.json`.
4. Create `.env.example` with empty values and one-line comments: `AI_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_OPPORTUNITY_MODEL`, `OPENAI_REPORT_MODEL`, `GROQ_API_KEY`, `GROQ_OPPORTUNITY_MODEL`, `GROQ_REPORT_MODEL`, `GITHUB_TOKEN`, `BACKEND_API_URL`, `ENABLE_FRONTEND_DEMO_FALLBACK`. Note that the backend reads environment variables and does not load `.env` automatically.
5. Create `data/PRIVATE_DATA.md` (committed) describing the private-data formats and the privacy rules in section 8, and add a pointer to it in `PROJECT_BRIEF.md`. The data itself lives in `data/private/`, which is gitignored.
6. Create empty, documented `data/resources.py`, `data/requirement_sets.py` and `data/mentors.py` following sections 5, 7 and 11. Add no entries; real entries come from human checking and real consent.
7. Create `.claude/agents/reviewer.md`: a read-only subagent that reviews `git diff` against this file. It checks the four-view separation, score invariants, quote check, trust-level rules, curated-URL rule, mentor and badge rules, payment integrity, privacy rules, language rules, leaked secrets, missing error handling and missing tests, and returns findings ranked critical / high / medium / low with file and line.
8. Update `PROJECT_BRIEF.md`: replace the old competition context with section 1 of this file, and add the section 11 additions marked "proposed".
9. Run the verification gate (section 15, steps 1 and 2) and report the results.
10. Commit with message `chore: BuildCamp agent setup`. Do not push unless the user asks.

## 17. When unsure

Ask: does this make the section 2 demo work better on stage, or strengthen one of the edges in section 1? If not, note it as post-BuildCamp and move on.
