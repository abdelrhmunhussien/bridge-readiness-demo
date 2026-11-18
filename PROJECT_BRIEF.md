# BRIDGE Readiness Demo

## Project

BRIDGE is an AI-powered EdTech platform helping Egyptian youth discover and win opportunities such as scholarships, fellowships, accelerators, internships, full-time or part-time jobs, and competitions.

This demo is for a startup competition deadline on 9/18. It must show BRIDGE's real differentiator: a human-verified, Arabic-first opportunity dataset. It should not feel like a generic AI readiness scorer that any team could build in a weekend.

## Core flow

Landing -> Student profile form -> Opportunity select/paste, with Arabic text support -> Readiness report with score, strengths, gaps, and missing documents -> 7-day action plan -> Feedback.

## Tech stack

Extend the existing BRIDGE stack. Do not rebuild from scratch.

- Frontend: Next.js, React, TypeScript, Tailwind CSS, shadcn/ui
- Backend: Python, FastAPI
- Database: PostgreSQL using the existing BRIDGE schema and matching logic
- AI: OpenAI API for:
  - Parsing pasted opportunity text, including Arabic, into structured JSON
  - Generating readiness explanation and action plan on top of a deterministic score
- Deployment target: Vercel for frontend plus existing backend hosting

## Scoring model

The scoring model must be hybrid, not pure LLM.

- Document readiness: 20%
- Skills match: 25%
- Experience relevance: 25%
- Eligibility match: 20%
- Communication/application readiness: 10%

The deterministic score is computed first in Python. The LLM only explains it and writes the action plan. The LLM must never invent or override the numeric score.

When `requiredSkills` is present, `skillsMatch` compares the student's skills against that set (falling back to field tags, then selection criteria), and `experienceRelevance` uses the union of field tags, required skills, and selection criteria. Preferred skills remain optional and do not become hidden mandatory requirements. Opportunities without required skills keep the original matching behavior.

## Data schemas

### StudentProfile

- `name`
- `educationLevel`
- `major`
- `graduationYear`
- `location`
- `skills[]`
- `experiences[]`
- `achievements[]`
- `englishLevel`: `basic | intermediate | advanced | fluent`
- `documents`
  - `cv: boolean`
  - `transcript: boolean`
  - `portfolio: boolean`
  - `recommendationLetter: boolean`
  - `pitchDeck: boolean`

### Opportunity

- `title`
- `type`: `internship | scholarship | fellowship | accelerator | competition | full_time_job | part_time_job`
- `description`
- `fieldTags[]`
- `requiredDocuments[]`
- `selectionCriteria[]`
- `minimumRequirements[]`
- `niceToHave[]`
- `responsibilities[]`: explicit job duties; empty for non-jobs or when unstated
- `requiredSkills[]`: atomic, source-stated mandatory skills, tools, languages, frameworks, and certifications
- `preferredSkills[]`: atomic skills explicitly labeled preferred/nice-to-have; never mix with required skills
- `seniority`: `entry | mid | senior | lead | not_specified`
- `workplace`: `onsite | hybrid | remote | not_specified`
- `location`: stated work/program location, or an empty string
- `language`: `en | ar`

The six job-detail fields are additive and default to `[]`, `not_specified`, or an empty string, so existing `POST /api/analyze-readiness` requests remain valid. Do not infer a skill from a responsibility, a workplace from the employer, or a level from years of experience. Keep alternatives together (for example, `QuickSight, Tableau, Power BI, or similar`) rather than turning them into separate mandatory skills.

### ReadinessReport

- `score`: number from `0` to `100`
- `fitLevel`: `low | medium | strong`
- `summary`
- `strengths[]`
- `gaps[]`
- `missingDocuments[]`
- `recommendedActions[]`
- `applyRecommendation`: `apply_now | improve_first | not_a_fit`

## Dataset

Use 12-15 hand-curated real opportunities, such as DAAD, Chevening, Flat6Labs, AUC Venture Lab, MIT Emerging Talent, Mowgli, and similar programs. Include full-time and part-time paid roles alongside education opportunities.

At least 3 opportunities should include Arabic-language source material.

This dataset is hand-verified. That is the pitch's core claim, so data quality matters more than quantity.

Official source candidates live in `data/SOURCE_CANDIDATES.md`. A source must be approved and checked by the project owner before promotion. Unverified candidates in `data/candidates.json` never reach the public API. Each job candidate must identify one exact posting, employer, work arrangement, location, responsibilities, minimum requirements, required skills, and preferred skills; a generic careers landing page is insufficient. `data/VERIFICATION_WORKSHEET.md` records the 15-record starter batch, which the project owner self-reviewed on 2026-11-18; promoted records live in `data/verified_opportunities.json`. Public `verifiedBy` names the provider responsible for the official posting, while `reviewed_by` keeps the project-owner review separate and server-side.

## Non-goals for this demo

- No auth/login
- No payments
- No admin panel
- No scraping pipeline
- No multi-user accounts

Single-session, single-user flow only.

## Brand direction

- Dark navy or near-black background
- Electric cyan accent
- White/off-white type
- Avoid generic bright-gradient EdTech look

Recurring motif:

Opportunity -> Evidence -> Readiness -> Gap -> Action -> Outcome.

## API contract: `POST /api/analyze-readiness`

Cursor/backend and Copilot/frontend must sync only on this contract.

### Request

The endpoint accepts either a structured opportunity or raw opportunity text:

```ts
type AnalyzeReadinessRequest = {
  profile: StudentProfile;
  opportunity?: Opportunity;
  opportunityText?: string;
};
```

### Response

```ts
type AnalyzeReadinessResponse = {
  report: ReadinessReport;
  actionPlan: Array<{
    day: number;
    title: string;
    description: string;
    completed?: boolean;
  }>;
  scoreBreakdown: {
    documentReadiness: number;
    skillsMatch: number;
    experienceRelevance: number;
    eligibilityMatch: number;
    communicationReadiness: number;
    total: number;
  };
};
```

If either side needs to change this contract, update this file first and copy the update into the other tool's session before continuing.

## Opportunity trust layer: `GET /api/opportunities`

Only human-verified opportunities may be exposed. Unverified candidates are internal and must never be returned by this endpoint or rendered as verified programs.

```ts
type VerifiedOpportunity = {
  id: string;
  opportunity: Opportunity;
  provider: string;
  intake: string;
  applicationStatus: 'open' | 'closed' | 'unknown';
  applicationDeadline: string | null; // ISO 8601 with an explicit offset; null means not precisely known
  verifiedOn: string; // YYYY-MM-DD
  sourceCheckedAt: string; // ISO 8601
  verifiedBy: string; // company/provider responsible for the official posting
  sourceUrls: string[];
  arabicSourceUrls: string[];
};

type GetOpportunitiesResponse = {
  opportunities: VerifiedOpportunity[];
};
```

Public `verifiedBy` attributes the official posting to its provider; it is not a claim of provider endorsement. The dataset reviewer (`reviewed_by`) and internal verification notes stay server-side. Every seed requires a primary source URL, a reviewer, a verification date, source-check notes, and a provider identity before it can appear here.
