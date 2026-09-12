# BRIDGE Readiness Demo

## Project

BRIDGE is an AI-powered EdTech platform helping Egyptian youth discover and win opportunities such as scholarships, fellowships, accelerators, internships, and competitions.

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
- `type`: `internship | scholarship | fellowship | accelerator | competition`
- `description`
- `fieldTags[]`
- `requiredDocuments[]`
- `selectionCriteria[]`
- `minimumRequirements[]`
- `niceToHave[]`
- `language`: `en | ar`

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

Use 12-15 hand-curated real opportunities, such as DAAD, Chevening, Flat6Labs, AUC Venture Lab, MIT Emerging Talent, Mowgli, and similar programs.

At least 3 opportunities should include Arabic-language source material.

This dataset is hand-verified. That is the pitch's core claim, so data quality matters more than quantity.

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
