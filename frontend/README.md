# BRIDGE Frontend

Single-page frontend demo for BRIDGE readiness scoring.

## Stack

- Next.js (App Router)
- React + TypeScript
- Tailwind CSS

## Run locally

```bash
cd ..
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
export GROQ_API_KEY="$(python -c 'import getpass; print(getpass.getpass("Groq API key: "))')"
export AI_PROVIDER=groq
python -m uvicorn routes.analyze_readiness:app --host 127.0.0.1 --port 8000
```

In a second terminal:

```bash
cd frontend
npm ci
BACKEND_API_URL=http://127.0.0.1:8000 npm run dev
```

Then open http://localhost:3000. See [the full run guide](../BACKEND_RUN.md) for secure API-key entry and PowerShell commands.

## Implemented flow

Landing → Profile → Opportunity → Readiness report → Full 7-day checklist → Feedback.

The checklist renders every returned action and keeps completion in React state.
Back/Next navigation preserves progress and feedback. A new analysis resets both;
refreshing the page clears the session. Arabic action text and free-text feedback
use automatic text direction.

## Backend integration and fallback

`analyzeReadiness()` posts the approved request JSON to the same-origin
`/api/analyze-readiness` route. The Next.js server proxies it to FastAPI using
the server-only `BACKEND_API_URL` variable. The browser never receives
`OPENAI_API_KEY` or `GROQ_API_KEY`; do not put secrets in a `NEXT_PUBLIC_` variable.

Sample opportunities remain fictional placeholders. `submitFeedback()` remains a
local stub because there is no agreed feedback endpoint.

The analysis fallback is off by default. Set the server-side variable
`ENABLE_FRONTEND_DEMO_FALLBACK=true` when starting Next.js to enable it explicitly.
It runs only after connection/`5xx` failures and labels its result as a demo; it
never silently replaces a validation error or live response.

## Checks

```bash
npm run lint
npm run build
```
