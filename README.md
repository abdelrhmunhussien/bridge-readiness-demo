# BRIDGE Readiness Demo

BRIDGE Readiness Demo is a focused MVP for showing how BRIDGE helps students understand whether they are ready for a scholarship, fellowship, internship, accelerator, or competition — and what to fix before applying.

The demo is designed for the Radical Calling Idea Lab next-phase experiment. It should prove the core BRIDGE insight: students do not only need opportunity discovery; they need a practical readiness diagnosis, evidence-based gap analysis, and a short action plan.

## What the demo must show

- A student can enter their profile, skills, experiences, education, documents, and goals.
- A student can select or paste an opportunity, including Arabic opportunity text.
- The system returns a readiness score from `0` to `100`.
- The score is deterministic and transparent, not invented by an LLM.
- The AI explains the score, identifies gaps, and creates a 7-day improvement plan.
- The user experience feels like BRIDGE: practical, opportunity-focused, and youth-first.

## Architecture split

Use these branches to avoid Cursor and Copilot editing the same files:

| Branch | Owner/tool | Scope |
| --- | --- | --- |
| `main` | Shared | Project brief, prompts, repo-level docs, and reviewed integration updates |
| `feat/backend-readiness` | Cursor | Backend, scoring, schemas, opportunity parsing, AI report generation, FastAPI route |
| `feat/frontend-readiness` | GitHub Copilot | Frontend flow, UI components, typed API client, sample/stub states |

Both branches must sync only through the contract in [`PROJECT_BRIEF.md`](PROJECT_BRIEF.md): `POST /api/analyze-readiness`.

## Key contract

```http
POST /api/analyze-readiness
```

Request:

```ts
{
  profile: StudentProfile;
  opportunity?: Opportunity;
  opportunityText?: string;
}
```

Response:

```ts
{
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
}
```

If this contract changes, update `PROJECT_BRIEF.md` first and copy the change into both tool sessions before writing code.

## Run the integrated demo

See [BACKEND_RUN.md](BACKEND_RUN.md) for backend and frontend installation, OpenAI or Groq provider setup, exact startup commands, request examples, the opt-in demo fallback, and tests.

## Kickoff prompts

- Cursor backend prompt: [`prompts/CURSOR_BACKEND_KICKOFF.md`](prompts/CURSOR_BACKEND_KICKOFF.md)
- GitHub Copilot frontend prompt: [`prompts/COPILOT_FRONTEND_KICKOFF.md`](prompts/COPILOT_FRONTEND_KICKOFF.md)

## Demo quality bar

This repository should stay simple, focused, and submission-ready:

- No fake claims or fake traction data.
- No invented opportunity dataset.
- No auth, payments, admin panel, scraping pipeline, or multi-user complexity.
- Prefer one polished single-user demo over broad unfinished platform features.
- Keep Arabic text support visible in the product flow.
- Keep the scoring explainable and separated from AI-generated narrative.
