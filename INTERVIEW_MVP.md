# Interview Gym — MVP contract (demo by Friday)

A candidate-side practice module inside BRIDGE. It does not screen, rank, or
decide anything. It measures one answer and shows the evidence behind the
feedback.

This file is the authoritative contract for the endpoints below. Once the
readiness branches are merged, add a one-line pointer to it from
`PROJECT_BRIEF.md`.

## Boundaries (do not drift)

- **Content and delivery are separate.** The content band is a rubric judgement
  on what was said. Delivery is deterministic signal processing on how it was
  said. They are never summed into a single score.
- **No affect inference.** There is no `confidence`, `nervousness`, `emotion`, or
  `hireability` field. A unit test fails if one appears in the response.
- **Every band cites a verbatim quote.** The judge must reproduce transcript
  words. A paraphrase invalidates that competency and falls back to the
  deterministic rubric.
- **The rubric is server-side.** The browser receives questions and competency
  labels, never band anchors or drills, so practice cannot become rubric gaming.
- **Bad capture is withheld, not penalised.** Low face presence or low STT
  confidence produces `reliability: "low_quality_capture"` and `null` delivery
  values, not zeros.

## Scoring tiers

| Tier | Where | Output |
|---|---|---|
| Deterministic | `services/interview/delivery.py` | wpm, pause ratio, longest pause, filler rate per 100 words |
| Deterministic fallback | `services/interview/judge.py::heuristic_judge` | band 1–4 from evidence-marker coverage + length |
| Provider judge | `services/interview/judge.py::judge_answer` | band 1–4 + quote + rationale per competency |
| Assembly | `services/interview/report.py` | weighted overall band, next drill, readiness line |

`judge` in the response states which tier produced the bands: `llm`, `mixed`
(a provider response covered only part of the rubric), or `heuristic` (offline /
provider failure). A degraded answer is visible, never silent.

## Endpoints

```http
GET  /api/interview/scenarios
GET  /api/interview/scenarios/{scenarioId}
POST /api/interview/analyze
```

### `POST /api/interview/analyze`

Request (camelCase, matching the frontend contract style):

```ts
type AnalyzeTurnRequest = {
  scenarioId: string;
  questionId: string;
  transcript: string;
  audio: {
    totalDurationMs: number;
    speechDurationMs: number;
    pauseDurationsMs: number[];
    sttConfidence?: number | null;   // 0..1
  };
  face?: {
    facePresentRatio?: number | null; // 0..1
    offCameraRatio?: number | null;   // 0..1
    blinkRatePerMin?: number | null;
    smileRatio?: number | null;
  } | null;
  askedLanguage?: "ar" | "en" | null;
};
```

Response:

```ts
type TurnReport = {
  scenarioId: string;
  questionId: string;
  questionText: string;
  transcript: string;
  language: "ar" | "en" | "mixed";
  judge: "llm" | "heuristic" | "mixed";
  overallBand: number;              // 1..4, weights renormalised over assessed set
  competencies: Array<{
    id: string;
    labelEn: string;
    labelAr: string;
    band: 1 | 2 | 3 | 4;
    evidenceQuote: string;          // verbatim substring of transcript
    why: string;
  }>;
  delivery: {
    speechRateWpm: number | null;
    pauseRatio: number | null;
    longestPauseMs: number | null;
    fillerRate: number | null;      // per 100 words
    offCameraRatio: number | null;
    blinkRatePerMin: number | null;
    reliability: "ok" | "low_quality_capture" | "insufficient_data";
  };
  nextDrill: {
    competencyId: string;
    labelEn: string; labelAr: string;
    instructionEn: string; instructionAr: string;
  };
  readinessEvidence: string;        // one line for the readiness card
};
```

Error contract: `404` unknown scenario/question, `422` invalid signals (never
echoes transcript text), `500` only for a broken bundled scenario file.

## Run it

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt httpx
python -m uvicorn routes.interview:app --host 127.0.0.1 --port 8000
python -m unittest discover -s tests -v
```

No API key is required. With no provider configured, `judge` reports
`"heuristic"` and the endpoints still return a complete report.

## Demo fixtures (stage fallback)

`routes/interview.py::get_demo_fallback(kind)` returns a synthetic request for
`weak`, `strong`, or `arabic`. POST it to the same endpoint when the microphone
or venue network fails.

```bash
python -c 'from routes.interview import get_demo_fallback; print(get_demo_fallback("strong").model_dump_json())'
```

Expected offline results on the bundled scenario: `weak` ≈ 1.7/4,
`strong` ≈ 3.5/4, `arabic` ≈ 3.5/4, with `judge: "heuristic"`.

## Demo arc (90 seconds)

1. Readiness report shows `communicationReadiness` as self-reported.
2. Open the DAAD panel scenario; the question is shown (and read aloud by the browser).
3. Answer on camera; the page overlays face-mesh and a gaze indicator.
4. Report: overall band, the quote that earned it, delivery observations, one drill.
5. Load the improved answer → band rises → "evidence added to readiness".

## Deliberately not in this MVP

Real-time turn-taking and barge-in, avatar, panel/negotiation scenarios,
calibration baseline, persistence, auth, and the human-agreement benchmark.
Those are P1–P4, not Friday.

## Next, in order

1. `POST /api/interview/transcribe` (audio → transcript + server-derived pauses).
2. Frontend interview room + report card.
3. On-device face aggregates (MediaPipe blendshapes, no frames leave the browser).
4. Golden set and the four eval layers in `INTERVIEW_GYM.md`.
