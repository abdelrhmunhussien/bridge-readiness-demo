/**
 * Typed client for the Interview Gym endpoints, proxied through Next.
 *
 * Every response is validated before it reaches a component. A shape change on
 * the FastAPI side becomes a readable error instead of `undefined` rendering
 * halfway through the demo.
 */

import type { Schemas } from "./api/client";

export type Reliability = "ok" | "low_quality_capture" | "insufficient_data";
export type JudgeKind = "llm" | "heuristic" | "mixed";
export type Language = "ar" | "en" | "mixed";
export type Band = 1 | 2 | 3 | 4;

export type AudioSignals = {
  totalDurationMs: number;
  speechDurationMs: number;
  pauseDurationsMs: number[];
  sttConfidence?: number | null;
};

export type FaceSignals = {
  facePresentRatio?: number | null;
  offCameraRatio?: number | null;
};

export type ScenarioSummary = {
  id: string;
  titleEn: string;
  titleAr: string;
  language: Language;
  targetRole: string;
  seniority: "entry" | "mid" | "senior" | "not_specified";
  pressure: "supportive" | "neutral" | "challenging" | "hostile";
  questionCount: number;
  competencyCount: number;
};

export type QuestionView = {
  id: string;
  textEn: string;
  textAr: string;
  targetCompetencies: string[];
};

export type ScenarioSession = {
  id: string;
  titleEn: string;
  titleAr: string;
  language: Language;
  persona: { role: string; tone: string; patience: "low" | "medium" | "high" };
  targetRole: string;
  seniority: "entry" | "mid" | "senior" | "not_specified";
  pressure: "supportive" | "neutral" | "challenging" | "hostile";
  budget: { totalS: number; perAnswerS: number };
  competencies: Array<{ id: string; labelEn: string; labelAr: string }>;
  questions: QuestionView[];
};

export type CompetencyResult = {
  id: string;
  labelEn: string;
  labelAr: string;
  band: Band;
  evidenceQuote: string;
  why: string;
  /** interview-evidence-v2: "llm" = banded by the AI with its quote checked; "heuristic" = keyword fallback. */
  judgedBy?: "llm" | "heuristic";
};

/** Signed EvidenceItem proposed from a content-scored answer (PROJECT_BRIEF.md "Interview answer → evidence"). */
export type InterviewEvidenceItem = Schemas["EvidenceItem"];
export type EvidenceStatus = "proposed" | "not_eligible" | "unavailable";

export type DeliveryProfile = {
  speechRateWpm: number | null;
  pauseRatio: number | null;
  longestPauseMs: number | null;
  fillerRate: number | null;
  offCameraRatio: number | null;
  reliability: Reliability;
};

export type NextDrill = {
  competencyId: string;
  labelEn: string;
  labelAr: string;
  instructionEn: string;
  instructionAr: string;
};

export type TurnReport = {
  scenarioId: string;
  questionId: string;
  questionText: string;
  transcript: string;
  language: Language;
  judge: JudgeKind;
  overallBand: number;
  competencies: CompetencyResult[];
  delivery: DeliveryProfile;
  nextDrill: NextDrill;
  readinessEvidence: string;
  /** Signed, userApproved false; [] unless evidenceStatus is "proposed". */
  evidence?: InterviewEvidenceItem[];
  evidenceStatus?: EvidenceStatus;
};

export type AnalyzeTurnRequest = {
  scenarioId: string;
  questionId: string;
  transcript: string;
  audio: AudioSignals;
  face?: FaceSignals | null;
  askedLanguage?: "ar" | "en" | null;
};

export type TranscribeResponse = {
  transcript: string;
  language: string | null;
  durationMs: number;
  segments: Array<{ index: number; startMs: number; endMs: number; text: string }>;
  audio: AudioSignals;
};

const UNREACHABLE =
  "The interview service is unavailable. Check that FastAPI is running, then try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isFiniteNumber);
}

function isBand(value: unknown): value is Band {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function isReliability(value: unknown): value is Reliability {
  return value === "ok" || value === "low_quality_capture" ||
    value === "insufficient_data";
}

function isLanguage(value: unknown): value is Language {
  return value === "ar" || value === "en" || value === "mixed";
}

function isJudgeKind(value: unknown): value is JudgeKind {
  return value === "llm" || value === "heuristic" || value === "mixed";
}

function isAudioSignals(value: unknown): value is AudioSignals {
  if (!isRecord(value)) return false;
  return isFiniteNumber(value.totalDurationMs) &&
    isFiniteNumber(value.speechDurationMs) &&
    value.speechDurationMs <= value.totalDurationMs &&
    isNumberArray(value.pauseDurationsMs) &&
    (value.sttConfidence === undefined || value.sttConfidence === null ||
      isFiniteNumber(value.sttConfidence));
}

function isScenarioSummary(value: unknown): value is ScenarioSummary {
  if (!isRecord(value)) return false;
  return isString(value.id) && isString(value.titleEn) && isString(value.titleAr) &&
    isLanguage(value.language) && isString(value.targetRole) &&
    isString(value.seniority) && isString(value.pressure) &&
    isFiniteNumber(value.questionCount) && isFiniteNumber(value.competencyCount);
}

function isQuestion(value: unknown): value is QuestionView {
  if (!isRecord(value)) return false;
  return isString(value.id) && isString(value.textEn) && isString(value.textAr) &&
    Array.isArray(value.targetCompetencies) &&
    value.targetCompetencies.every(isString);
}

function isScenarioSession(value: unknown): value is ScenarioSession {
  if (!isRecord(value)) return false;
  if (!isRecord(value.persona) || !isRecord(value.budget)) return false;
  return isString(value.id) && isString(value.titleEn) && isString(value.titleAr) &&
    isLanguage(value.language) && isString(value.targetRole) &&
    isString(value.seniority) && isString(value.pressure) &&
    isFiniteNumber(value.budget.totalS) && isFiniteNumber(value.budget.perAnswerS) &&
    Array.isArray(value.competencies) && value.competencies.every((item) =>
      isRecord(item) && isString(item.id) && isString(item.labelEn) &&
      isString(item.labelAr)) &&
    Array.isArray(value.questions) && value.questions.every(isQuestion);
}

function isCompetencyResult(value: unknown): value is CompetencyResult {
  if (!isRecord(value)) return false;
  return isString(value.id) && isString(value.labelEn) && isString(value.labelAr) &&
    isBand(value.band) && isString(value.evidenceQuote) && isString(value.why);
}

function isDelivery(value: unknown): value is DeliveryProfile {
  if (!isRecord(value)) return false;
  const optionalNumber = (item: unknown) => item === null || isFiniteNumber(item);
  return optionalNumber(value.speechRateWpm) && optionalNumber(value.pauseRatio) &&
    optionalNumber(value.longestPauseMs) && optionalNumber(value.fillerRate) &&
    optionalNumber(value.offCameraRatio) &&
    isReliability(value.reliability);
}

function isNextDrill(value: unknown): value is NextDrill {
  if (!isRecord(value)) return false;
  return isString(value.competencyId) && isString(value.labelEn) &&
    isString(value.labelAr) && isString(value.instructionEn) &&
    isString(value.instructionAr);
}

function isTurnReport(value: unknown): value is TurnReport {
  if (!isRecord(value)) return false;
  return isString(value.scenarioId) && isString(value.questionId) &&
    isString(value.questionText) && isString(value.transcript) &&
    isLanguage(value.language) && isJudgeKind(value.judge) &&
    isFiniteNumber(value.overallBand) && value.overallBand >= 1 &&
    value.overallBand <= 4 &&
    Array.isArray(value.competencies) && value.competencies.length > 0 &&
    value.competencies.every(isCompetencyResult) &&
    isDelivery(value.delivery) && isNextDrill(value.nextDrill) &&
    isString(value.readinessEvidence) &&
    (value.evidenceStatus === undefined || value.evidenceStatus === "proposed" ||
      value.evidenceStatus === "not_eligible" || value.evidenceStatus === "unavailable") &&
    (value.evidence === undefined || (Array.isArray(value.evidence) && value.evidence.every((item) =>
      isRecord(item) && isString(item.id) && isString(item.claim) && isString(item.quote) &&
      isString(item.signature))));
}

function isTranscribeResponse(value: unknown): value is TranscribeResponse {
  if (!isRecord(value)) return false;
  return isString(value.transcript) &&
    (value.language === null || isString(value.language)) &&
    isFiniteNumber(value.durationMs) &&
    Array.isArray(value.segments) &&
    value.segments.every((item) => isRecord(item) && isFiniteNumber(item.startMs) &&
      isFiniteNumber(item.endMs)) &&
    isAudioSignals(value.audio);
}

function isDemoRequest(value: unknown): value is AnalyzeTurnRequest {
  if (!isRecord(value)) return false;
  return isString(value.scenarioId) && isString(value.questionId) &&
    isString(value.transcript) && isAudioSignals(value.audio);
}

function detailOf(payload: unknown, fallback: string): string {
  if (isRecord(payload) && isString(payload.detail) && payload.detail.length <= 300) {
    return payload.detail;
  }
  return fallback;
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function getJson<T>(
  path: string,
  isValid: (value: unknown) => value is T,
  fallback: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store" });
  } catch {
    throw new Error(UNREACHABLE);
  }
  const payload = await readBody(response);
  if (!response.ok) throw new Error(detailOf(payload, fallback));
  if (!isValid(payload)) {
    throw new Error("The interview service returned an invalid response. Please try again.");
  }
  return payload;
}

export function getInterviewScenarios(): Promise<ScenarioSummary[]> {
  return getJson(
    "/api/interview/scenarios",
    (value): value is ScenarioSummary[] =>
      Array.isArray(value) && value.every(isScenarioSummary),
    "Interview scenarios could not be loaded.",
  );
}

export function getInterviewScenario(scenarioId: string): Promise<ScenarioSession> {
  return getJson(
    `/api/interview/scenarios/${encodeURIComponent(scenarioId)}`,
    isScenarioSession,
    "That interview scenario could not be loaded.",
  );
}

export function getDemoAnswer(
  kind: "weak" | "strong" | "arabic",
): Promise<AnalyzeTurnRequest> {
  return getJson(
    `/api/interview/demo/${kind}`,
    isDemoRequest,
    "The sample answer could not be loaded.",
  );
}

export async function transcribeAnswer(
  blob: Blob,
  filename: string,
): Promise<TranscribeResponse> {
  const form = new FormData();
  form.append("file", blob, filename);

  let response: Response;
  try {
    response = await fetch("/api/interview/transcribe", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error(
      "Transcription timed out or the service is unavailable. Type the answer instead.",
    );
  }

  const payload = await readBody(response);
  if (!response.ok) {
    throw new Error(detailOf(payload, "The recording could not be transcribed."));
  }
  if (!isTranscribeResponse(payload)) {
    throw new Error("The speech service returned an invalid response. Please try again.");
  }
  return payload;
}

export async function analyzeAnswer(
  request: AnalyzeTurnRequest,
): Promise<TurnReport> {
  let response: Response;
  try {
    response = await fetch("/api/interview/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new Error(UNREACHABLE);
  }

  const payload = await readBody(response);
  if (!response.ok) {
    throw new Error(detailOf(payload, "The answer could not be scored."));
  }
  if (!isTurnReport(payload)) {
    throw new Error("The interview service returned an invalid report. Please try again.");
  }
  // Defence in depth: a band must cite words the candidate actually said.
  const transcript = payload.transcript;
  for (const competency of payload.competencies) {
    if (!competency.evidenceQuote.trim() || !transcript.includes(competency.evidenceQuote)) {
      throw new Error(
        "A competency quote did not match the transcript, so the report was rejected.",
      );
    }
  }
  return payload;
}
