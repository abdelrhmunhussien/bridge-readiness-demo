# Cursor kickoff prompt - backend/scoring/AI

You are working in the BRIDGE repo. Read `PROJECT_BRIEF.md` first for full context.

Your scope for this session is backend only. Do not touch frontend UI code such as `/frontend`, `/app`, React components, Tailwind theme files, or shadcn/ui components. GitHub Copilot is working there in parallel and we need to avoid merge conflicts.

Build in this order:

1. `models/schemas.py`
   - Pydantic models for `StudentProfile`, `Opportunity`, and `ReadinessReport`.
   - Match the schemas in `PROJECT_BRIEF.md`.

2. `data/opportunities.py` or a seed migration
   - Create a dataset structure ready to hold 12-15 curated opportunities.
   - Leave it as an empty/example-populated list for manual real data curation.
   - Do not invent fake opportunities.

3. `services/scoring.py`
   - Build a pure deterministic `calculate_score(profile, opportunity) -> ScoreBreakdown` function.
   - Implement the weighted model in `PROJECT_BRIEF.md`.
   - Return each sub-score individually: documents, skills, experience, eligibility, communication, and total.

4. `services/opportunity_parser.py`
   - Build a function that takes raw pasted text, English or Arabic, and an OpenAI call.
   - Return a structured `Opportunity` object.
   - Handle Arabic input explicitly.
   - Use a strict system prompt that forces valid JSON output matching the `Opportunity` schema, with no prose wrapper.

5. `services/report_generator.py`
   - Take profile + opportunity + deterministic score breakdown.
   - Call OpenAI to produce `ReadinessReport` narrative fields:
     - summary
     - strengths
     - gaps
     - missingDocuments
     - recommendedActions
     - applyRecommendation
   - The LLM must not recompute or override the numeric score.

6. `routes/analyze_readiness.py`
   - Add a FastAPI endpoint: `POST /api/analyze-readiness`.
   - Accept `{ profile, opportunity }` or `{ profile, opportunityText }`.
   - Run parser if needed, then scorer, then report generator.
   - Return a `ReadinessReport`, the `scoreBreakdown`, and a 5-7 item 7-day action plan.
   - Add basic error handling.
   - Add one clearly commented fallback fixed opportunity + profile pair for live-demo safety if the freeform Arabic-paste path fails on stage.

Important:

- Do not alter the `/api/analyze-readiness` request/response contract without updating `PROJECT_BRIEF.md` first.
- After each file, briefly report what you built and stop for confirmation before moving to the next file.
