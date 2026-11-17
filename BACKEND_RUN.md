# Run the integrated BRIDGE demo

Use Python 3.10+ and Node.js 20+ from the repository root on branch `feat/full-readiness-demo`. The API contract remains in [PROJECT_BRIEF.md](PROJECT_BRIEF.md#api-contract-post-apianalyze-readiness).

## Install and configure

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1` instead.

Choose exactly one AI provider in the same terminal that will run the server. OpenAI remains the default. For Bash/zsh, this prompts without putting the key itself in shell history:

```sh
export OPENAI_API_KEY="$(python -c 'import getpass; print(getpass.getpass("OpenAI API key: "))')"
export AI_PROVIDER=openai
```

To use Groq instead:

```sh
export GROQ_API_KEY="$(python -c 'import getpass; print(getpass.getpass("Groq API key: "))')"
export AI_PROVIDER=groq
```

In PowerShell, use `$env:OPENAI_API_KEY = 'your-api-key'; $env:AI_PROVIDER = 'openai'` or `$env:GROQ_API_KEY = 'your-api-key'; $env:AI_PROVIDER = 'groq'`. Keep provider keys on the backend; never put them in browser code, the example JSON, a `NEXT_PUBLIC_` variable, or a commit. The app reads environment variables; it does **not** automatically load a `.env` file.

Both parsing and reporting use only the provider selected by `AI_PROVIDER`; a missing key or provider failure never switches to the other provider. OpenAI defaults to `gpt-4o-mini`, with optional `OPENAI_OPPORTUNITY_MODEL` and `OPENAI_REPORT_MODEL` overrides. Groq uses its server-side OpenAI-compatible endpoint `https://api.groq.com/openai/v1` and defaults to `openai/gpt-oss-20b`, with optional `GROQ_OPPORTUNITY_MODEL` and `GROQ_REPORT_MODEL` overrides. Selected models must support the Responses API and strict structured outputs. Live requests need working credentials, model access, and available quota.

## Start FastAPI (terminal 1)

```sh
python -m uvicorn routes.analyze_readiness:app --host 127.0.0.1 --port 8000
```

Open [interactive API docs](http://127.0.0.1:8000/docs) or [OpenAPI JSON](http://127.0.0.1:8000/openapi.json). Stop the server with Ctrl+C. No database setup is required by this branch's current endpoint.

## Install and start Next.js (terminal 2)

```sh
cd frontend
npm ci
BACKEND_API_URL=http://127.0.0.1:8000 npm run dev
```

Open [the BRIDGE frontend](http://localhost:3000). Browser code posts only to the same-origin `/api/analyze-readiness`. The Next.js server route forwards that JSON to FastAPI at `BACKEND_API_URL`; no browser CORS configuration is needed. `BACKEND_API_URL`, `OPENAI_API_KEY`, and `GROQ_API_KEY` are server-only variables. Do not create a `NEXT_PUBLIC_OPENAI_API_KEY`, `NEXT_PUBLIC_GROQ_API_KEY`, or otherwise expose a provider key to the browser.

For PowerShell, set `$env:BACKEND_API_URL = 'http://127.0.0.1:8000'` before `npm run dev`.

### Explicit frontend fallback

The frontend fallback is disabled by default. To enable it deliberately for a rehearsal, restart Next.js with:

```sh
ENABLE_FRONTEND_DEMO_FALLBACK=true \
BACKEND_API_URL=http://127.0.0.1:8000 \
npm run dev
```

The fallback is used only for a backend connection failure or a backend `5xx` response. Validation errors such as `422` remain errors. Every fallback summary begins with `DEMO FALLBACK` (or `وضع العرض التجريبي` for Arabic), its plan says it is a demo, and the proxy adds `X-Bridge-Analysis-Mode: demo-fallback`. It never activates unless the server-side variable is exactly `true`. It does not use or expose a provider key. Leave this variable unset for live provider verification.

## Send a request / use the manual demo fallback

In a second terminal at the repository root:

```sh
curl --silent --show-error --max-time 90 \
  -X POST http://127.0.0.1:8000/api/analyze-readiness \
  -H 'Content-Type: application/json' \
  --data-binary @examples/analyze-readiness-demo-request.json
```

The [example request](examples/analyze-readiness-demo-request.json) is the fixed **fictional rehearsal profile and opportunity**, exported from `get_demo_fallback_request()`. It is not a real, hand-verified opportunity and must not be added to the curated dataset.

If freeform Arabic parsing fails during a demo, explicitly announce the switch to this fictional example and submit the command above. Its structured `opportunity` bypasses parsing. The fallback is manual: the backend never silently replaces a user's data. **Report generation still calls the selected AI provider**, so this does not cover a provider outage or exhausted API quota.

To print the current fallback directly from Python (activate the environment first):

```sh
python -c 'from routes.analyze_readiness import get_demo_fallback_request; print(get_demo_fallback_request().model_dump_json(exclude_none=True, indent=2))'
```

For the pasted-text path, keep the example's full `profile`, remove `opportunity`, and add `opportunityText` containing one English or Arabic opportunity. Text must be nonblank and at most 20,000 characters. When both inputs exist, the structured opportunity takes precedence. Unknown list information should be `[]`; send every required profile and opportunity field shown in the example/contract.

Successful responses contain `report`, `scoreBreakdown`, and `actionPlan`. Category scores are unweighted percentages; `total` applies the 20/25/25/20/10 weights. `report.score` equals that total exactly. This implementation returns seven sequential days starting at Day 1, with `completed: false`. The action plan schedules report recommendations in a fixed daily structure. The checked-in fictional pair scores **65**, while its AI narrative may vary.

## Integration notes and errors

- The same-origin Next.js proxy waits up to 65 seconds. Parsing and reporting each have a 30-second backend deadline and no retries.
- Errors use a sanitized JSON `detail` string: `422` for invalid requests/unusable pasted input; `502` for unusable generated output; `503` for configuration/provider failures; `504` for a service deadline; `500` for unexpected/internal validation failures. Some parser SDK timeout failures map to `503`. Check the backend environment/key and provider availability for `503`; raw provider diagnostics are intentionally hidden.
- The curated list in `data/opportunities.py` is still empty pending manual curation. This branch does not yet integrate PostgreSQL, provide an opportunity-list endpoint, or persist reports/plan completion.

## Day 1 endpoints

The same app also serves the locked Day 1 contract in [PROJECT_BRIEF.md](PROJECT_BRIEF.md): `POST /api/evidence/cv`, `POST /api/evidence/linkedin-pdf` (multipart, exactly one of `file` or `text`), `GET /api/roles`, `POST /api/analyze` and `POST /api/score` (no AI call).

- `EVIDENCE_SIGNING_KEY`: signs evidence items and criterion links. Set a long random value; if unset, a random per-process key is used and signed items stop verifying after a restart.
- `BRIDGE_DEV_FIXTURES=true` (exactly): serves the synthetic `DEMO FIXTURE —` roles from `tests/fixtures/dev_roles.py` and returns `fixtures: true`. Never set it in a deployed demo. Without it, the curated catalogue is served and is empty (`roles: []`) until real roles are checked.
- Uploads are parsed in memory (never written to disk) and never logged. Scanned PDFs have no text layer and return 422; paste the text instead.

## Run backend tests

```sh
python -m unittest discover -s tests -v
python -m pip check
```

The tests use fictional fixtures and mocked provider responses, including the full parser → scorer → report route flow. They need no API key or paid calls. Passing tests does not verify live model access, live extraction quality, or deployment connectivity.

Run frontend checks separately:

```sh
cd frontend
npm run lint
npm run build
```

## Sign-in (Supabase Auth)

Optional. Without it, the anonymous single-session flow works as before and `GET /api/me` returns 503.

1. Create a Supabase project. In **Authentication → Providers**, enable Email (magic link) and, if wanted, Google.
2. In the **SQL editor**, run `supabase/migrations/20261117000000_auth_roles_and_sharing.sql`. It creates `profiles`, `shares` and `analyses` with row-level security.
3. Set `SUPABASE_URL=https://<project-ref>.supabase.co` for FastAPI (Render dashboard or shell). New projects need nothing else: FastAPI fetches the project's public keys. Only legacy HS256 projects also set `SUPABASE_JWT_SECRET`.
4. Check: `curl -H "Authorization: Bearer <access token>" http://127.0.0.1:8000/api/me` returns `{"userId": "...", "role": "learner"}`.

### Give someone the mentor or company role

Everyone starts as `learner`. Only an admin can grant `mentor` or `company`, in the Supabase SQL editor:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"bridge_role": "mentor"}'
where email = 'person@example.com';
```

Use `"company"` for a company account, or remove the key to return someone to `learner`. The change applies when the person's access token refreshes (within about an hour) or when they sign in again.
