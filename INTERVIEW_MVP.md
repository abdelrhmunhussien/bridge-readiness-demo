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
POST /api/interview/transcribe      (multipart: file)
POST /api/interview/analyze
```

### `POST /api/interview/transcribe`

Multipart upload of one answer recording (`webm`, `wav`, `mp3`, `m4a`, `ogg`;
25 MB ceiling). Returns a transcript plus timings shaped as `AudioSignals`, so
the browser can forward them straight into `/analyze` or replace them with its
own finer-grained VAD measurement.

```ts
type TranscribeResponse = {
  transcript: string;
  language: string | null;   // provider's label, e.g. "english"
  durationMs: number;
  segments: Array<{ index: number; startMs: number; endMs: number; text: string }>;
  audio: AudioSignals;
};
```

Status codes: `422` empty audio or no speech detected, `413` too large, `415`
not an audio upload, `503` speech-to-text not configured, `504` provider
timeout, `502` provider error. It never invents a transcript — on failure the UI
should offer typed input or the demo fixture.

Whisper-style segments absorb some leading and trailing silence, so
server-derived pauses under-count hesitation. That is why the browser may send
its own VAD timings to `/analyze`; the endpoint is a conservative floor, and
`sttConfidence` stays `null` because Whisper reports no calibrated confidence.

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
python -m uvicorn app:app --host 127.0.0.1 --port 8000   # all demo routes
python -m unittest discover -s tests -v
```

`app.py` mounts readiness, verified opportunities and interview together.
`routes.interview:app` remains available when working on this module alone.
The frontend proxies to `BACKEND_API_URL` (default `http://127.0.0.1:8000`).

```bash
cd frontend && npm run dev    # /          readiness flow
                              # /interview  interview room
```

No API key is required. With no provider configured, `judge` reports
`"heuristic"` and the endpoints still return a complete report.

### What the browser measures

The room records audio only, then sends the blob to `/api/interview/transcribe`.
While recording, an `AnalyserNode` samples energy at 20 Hz on the device and
derives `totalDurationMs`, `speechDurationMs` and internal pauses of 250 ms or
more. That measurement is what `/api/interview/analyze` receives, so delivery
does not depend on Whisper's silence handling. A typed answer has no
measurement and is reported as `insufficient_data`, never as a zero.

Transcription failure is not fatal: the measured timing is kept, the transcript
box opens, and the candidate can type what they said. The report labels its
scoring tier (`llm`, `mixed`, `heuristic`) on every answer.

## Demo fixtures (stage fallback)

`routes/interview.py::get_demo_fallback(kind)` returns a synthetic request for
`weak`, `strong`, or `arabic`. The room exposes the same fixtures under
"Stage fallback" and can also fetch them directly:

```bash
curl http://127.0.0.1:8000/api/interview/demo/strong
```

They run through the real scoring path when the microphone or venue network
fails, and are labelled as synthetic in the UI.

Expected offline results on the bundled scenario: `weak` ≈ 1.7/4,
`strong` ≈ 3.5/4, `arabic` ≈ 3.5/4, with `judge: "heuristic"`.

## Demo arc (90 seconds)

1. Readiness report shows `communicationReadiness` as self-reported.
2. Click "Practice the interview"; the tech internship interview question appears in English or
   Arabic.
3. Answer on camera inside the framing guide. Audio and optional face presence
   are measured on device; the preview never leaves the browser.
4. Report: overall band, the quote that earned it, delivery observations, and
   one drill.
5. Answer again or load the stronger sample → the band rises → the evidence line
   can be saved in this browser ("Save to this browser"). It does not change
   Readiness; that needs the signed Demonstrated evidence on the roadmap.

Face signals run on device and are **off by default** behind the "Face signals
(beta)" checkbox. When enabled, MediaPipe FaceLandmarker samples 5 frames per
second and reports only `facePresentRatio` / `offCameraRatio`. There are no blink, smile,
gaze or expression fields: AGENTS.md forbids face, expression or emotion analysis,
and the API rejects them.
The WASM runtime and model are served from `frontend/public/mediapipe` and
`frontend/public/models`, so no network is required at the venue. If the model
fails to load, the camera keeps working and the report shows a dash instead of a
number.

A face-presence ratio is not an engagement or emotion score. It says whether a
face was found in sampled frames, nothing more.

## Deliberately not in this MVP

Real-time turn-taking and barge-in, avatar, panel/negotiation scenarios,
calibration baseline, persistence, auth, and the human-agreement benchmark.
Those are P1–P4, not Friday.

## Next, in order

1. Golden set and the four eval layers in `INTERVIEW_GYM.md`.
2. Read the saved evidence line on the readiness card instead of only
   `sessionStorage`.
3. Rehearse with the face toggle on, on the demo laptop, and keep it only if it
   is stable; otherwise leave it off.
4. Human-agreement check against a labelled sample before any public claim.
