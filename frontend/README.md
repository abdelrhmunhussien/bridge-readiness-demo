# BRIDGE Frontend

Single-page frontend demo for BRIDGE readiness scoring.

## Stack

- Next.js (App Router)
- React + TypeScript
- Tailwind CSS

## Run locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Implemented flow

Landing → Profile → Opportunity → Readiness report → Full 7-day checklist → Feedback.

The checklist renders every returned action and keeps completion in React state.
Back/Next navigation preserves progress and feedback. A new analysis resets both;
refreshing the page clears the session. Arabic action text and free-text feedback
use automatic text direction.

## Demo mode and backend integration

`src/lib/api.ts` still contains explicitly marked local stubs. Analysis does not
call the approved Python scoring model; the page labels its reports as demo previews.
Sample opportunities are fictional placeholders. `submitFeedback()` accepts the
four answers and returns a local success response without sending or persisting data.

To connect the approved backend later, replace the body of `analyzeReadiness()`
with a JSON POST to `/api/analyze-readiness`, preserving `AnalyzeReadinessRequest`
and `AnalyzeReadinessResponse`. Arrange a same-origin proxy or backend CORS first;
this branch does not implement that connection. Never place `OPENAI_API_KEY` in
browser code or a `NEXT_PUBLIC_` variable. Feedback remains a local stub because
there is no agreed backend feedback endpoint.

## Checks

```bash
npm run lint
npm run build
```
