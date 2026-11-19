"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  ScenarioSession,
  ScenarioSummary,
  TurnReport,
} from "../../lib/interviewApi";
import {
  analyzeAnswer,
  getDemoAnswer,
  getInterviewScenario,
  getInterviewScenarios,
  transcribeAnswer,
} from "../../lib/interviewApi";
import {
  AnswerRecorder,
  emptyMeasurement,
  extensionForMimeType,
  type SpeechMeasurement,
} from "../../lib/recorder";
import {
  FaceTracker,
  type FaceAggregate,
  type FaceState,
} from "../../lib/faceSignals";
import InterviewReport from "../components/InterviewReport";
import type { InterviewEvidenceItem } from "../../lib/interviewApi";
import {
  approveEvidence,
  readApprovedEvidence,
  unapproveEvidence,
} from "../../lib/approvedEvidence";
import Logo from "../components/brand/Logo";
import ThemeToggle from "../components/brand/ThemeToggle";
import LanguageToggle from "../components/brand/LanguageToggle";
import AccountButton from "../components/auth/AccountButton";

type DemoKind = "weak" | "strong" | "arabic";
type Busy = "transcribe" | "analyze" | null;

const cardClassName = () =>
  "rounded-2xl border border-line bg-surface p-5";

const primaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const secondaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-transparent px-5 py-2.5 text-sm font-semibold text-text transition hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

const FACE_LABEL: Record<FaceState, string> = {
  off: "",
  starting: "Loading face guide…",
  present: "Face in frame",
  absent: "Face not detected",
  unavailable: "Face guide unavailable",
};

function faceChipTone(state: FaceState): string {
  if (state === "present") return "bg-good/20 text-good";
  if (state === "absent") return "bg-warn/20 text-warn";
  return "bg-black/70 text-muted";
}

export default function InterviewPage() {
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [scenario, setScenario] = useState<ScenarioSession | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scenarioBusy, setScenarioBusy] = useState(false);

  const [questionIndex, setQuestionIndex] = useState(0);
  const [language, setLanguage] = useState<"ar" | "en">("en");

  const [report, setReport] = useState<TurnReport | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recorded, setRecorded] = useState<{
    blob: Blob;
    measurement: SpeechMeasurement;
    face: FaceAggregate | null;
  } | null>(null);
  const [draft, setDraft] = useState("");
  const [typedMode, setTypedMode] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [faceEnabled, setFaceEnabled] = useState(false);
  const [faceState, setFaceState] = useState<FaceState>("off");
  const [evidenceSaved, setEvidenceSaved] = useState(false);
  // Ids of interview evidence the learner approved (sessionStorage, lib/approvedEvidence.ts).
  const [approvedIds, setApprovedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [approvalStorageError, setApprovalStorageError] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<AnswerRecorder | null>(null);
  const faceTrackerRef = useRef<FaceTracker | null>(null);
  const startedAtRef = useRef(0);
  const stopRef = useRef<() => void>(() => undefined);

  const question = scenario?.questions[questionIndex];
  const totalQuestions = scenario?.questions.length ?? 0;
  const perAnswerS = scenario?.budget.perAnswerS ?? 120;
  const questionText = question
    ? language === "ar"
      ? question.textAr
      : question.textEn
    : "";

  const audioUrl = useMemo(
    () => (recorded ? URL.createObjectURL(recorded.blob) : null),
    [recorded],
  );

  useEffect(() => {
    if (!audioUrl) return;
    return () => URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  useEffect(() => {
    let active = true;
    getInterviewScenarios()
      .then(async (items) => {
        if (!active) return;
        setScenarios(items);
        const preferred = items.find((item) => item.id === "tech_intern_panel") ?? items[0];
        if (!preferred) throw new Error("No interview scenarios are configured.");
        const session = await getInterviewScenario(preferred.id);
        if (!active) return;
        setScenario(session);
        setLanguage(session.language === "ar" ? "ar" : "en");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "The interview room could not be loaded.",
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      faceTrackerRef.current?.dispose();
      recorderRef.current?.dispose();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  const ensureStream = useCallback(async (): Promise<MediaStream> => {
    if (streamRef.current) return streamRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not expose a camera or microphone.");
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: true,
      });
      setCameraOn(true);
    } catch {
      // Audio-only is a valid practice mode, so a denied camera is not fatal.
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setCameraOn(false);
    }

    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => undefined);
    }
    return stream;
  }, []);

  const toggleFace = useCallback(async () => {
    if (faceEnabled) {
      faceTrackerRef.current?.dispose();
      faceTrackerRef.current = null;
      setFaceEnabled(false);
      setFaceState("off");
      return;
    }

    setFaceEnabled(true);
    setFaceState("starting");
    try {
      const stream = await ensureStream();
      if (stream.getVideoTracks().length === 0) {
        setFaceState("unavailable");
        setFaceEnabled(false);
        return;
      }
      const video = videoRef.current;
      if (!video) throw new Error("No video element.");
      const tracker = new FaceTracker();
      faceTrackerRef.current = tracker;
      const started = await tracker.start(video, setFaceState);
      if (!started) {
        faceTrackerRef.current = null;
        setFaceState("unavailable");
        setFaceEnabled(false);
      }
    } catch {
      faceTrackerRef.current = null;
      setFaceState("unavailable");
      setFaceEnabled(false);
    }
  }, [ensureStream, faceEnabled]);

  const stopRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;
    setRecording(false);

    const result = await recorder.stop();
    const face = faceTrackerRef.current?.end() ?? null;
    setRecorded({ ...result, face });

    if (result.blob.size === 0) {
      setTypedMode(true);
      setNotice("No audio was captured. Type your answer so it can still be scored.");
      return;
    }

    setBusy("transcribe");
    try {
      const transcribed = await transcribeAnswer(
        result.blob,
        `answer.${extensionForMimeType(result.blob.type)}`,
      );
      setDraft(transcribed.transcript);
      setNotice("Check the transcript, fix any errors, then score it.");
    } catch (err: unknown) {
      setTypedMode(true);
      const reason =
        err instanceof Error ? err.message : "Transcription is unavailable.";
      setNotice(
        `${reason} Your timing was still measured — type what you said, then score it.`,
      );
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    stopRef.current = () => {
      void stopRecording();
    };
  }, [stopRecording]);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const next = Date.now() - startedAtRef.current;
      setElapsedMs(next);
      if (next >= perAnswerS * 1000) stopRef.current();
    }, 200);
    return () => clearInterval(timer);
  }, [recording, perAnswerS]);

  const startRecording = useCallback(async () => {
    if (recording || busy) return;
    setError(null);
    setNotice(null);
    setReport(null);
    setRecorded(null);
    setDraft("");
    setTypedMode(false);
    setEvidenceSaved(false);

    try {
      const stream = await ensureStream();
      const recorder = new AnswerRecorder();
      await recorder.start(stream);
      recorderRef.current = recorder;
      faceTrackerRef.current?.begin();
      startedAtRef.current = Date.now();
      setElapsedMs(0);
      setRecording(true);
    } catch {
      setTypedMode(true);
      setError(
        "The microphone could not start. Allow access in the browser, or type the answer instead.",
      );
    }
  }, [busy, ensureStream, recording]);

  const resetTake = useCallback(() => {
    recorderRef.current?.dispose();
    recorderRef.current = null;
    setRecording(false);
    setReport(null);
    setRecorded(null);
    setDraft("");
    setTypedMode(false);
    setError(null);
    setNotice(null);
    setElapsedMs(0);
    setEvidenceSaved(false);
  }, []);

  const selectScenario = useCallback(
    async (scenarioId: string) => {
      if (!scenarioId || scenario?.id === scenarioId || recording || busy || scenarioBusy) {
        return;
      }
      resetTake();
      setScenarioBusy(true);
      setLoadError(null);
      try {
        const session = await getInterviewScenario(scenarioId);
        setScenario(session);
        setQuestionIndex(0);
        setLanguage(session.language === "ar" ? "ar" : "en");
      } catch (err: unknown) {
        setLoadError(
          err instanceof Error
            ? err.message
            : "That simulation could not be loaded.",
        );
      } finally {
        setScenarioBusy(false);
      }
    },
    [busy, recording, resetTake, scenario?.id, scenarioBusy],
  );

  const goToQuestion = useCallback(
    (index: number) => {
      if (!scenario) return;
      const bounded = Math.max(
        0,
        Math.min(index, scenario.questions.length - 1),
      );
      resetTake();
      setQuestionIndex(bounded);
    },
    [resetTake, scenario],
  );

  const scoreAnswer = useCallback(async () => {
    if (!scenario || !question) return;
    const transcript = draft.trim();
    if (!transcript) {
      setError("Add the answer text before scoring.");
      return;
    }

    setBusy("analyze");
    setError(null);
    try {
      const result = await analyzeAnswer({
        scenarioId: scenario.id,
        questionId: question.id,
        transcript,
        audio: recorded?.measurement ?? emptyMeasurement(),
        face: recorded?.face ?? null,
        askedLanguage: language,
      });
      setReport(result);
      setEvidenceSaved(false);
      setNotice(null);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "The answer could not be scored.",
      );
    } finally {
      setBusy(null);
    }
  }, [draft, language, question, recorded, scenario]);

  const loadDemo = useCallback(
    async (kind: DemoKind) => {
      if (busy) return;
      setBusy("analyze");
      setError(null);
      setNotice("Loading a clearly labelled sample answer. It is not real candidate data.");
      try {
        const fixture = await getDemoAnswer(kind);
        const session =
          scenario && scenario.id === fixture.scenarioId
            ? scenario
            : await getInterviewScenario(fixture.scenarioId);
        if (session !== scenario) setScenario(session);

        const index = session.questions.findIndex(
          (item) => item.id === fixture.questionId,
        );
        if (index >= 0) setQuestionIndex(index);

        const nextLanguage = kind === "arabic" ? "ar" : "en";
        setLanguage(nextLanguage);
        setRecorded(null);
        setTypedMode(true);
        setRecording(false);
        setDraft(fixture.transcript);

        const result = await analyzeAnswer({
          ...fixture,
          askedLanguage: nextLanguage,
        });
        setReport(result);
        setEvidenceSaved(false);
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "The sample answer could not be loaded.",
        );
      } finally {
        setBusy(null);
      }
    },
    [busy, scenario],
  );

  const saveEvidence = useCallback(() => {
    if (!report) return;
    try {
      window.sessionStorage.setItem(
        "bridge.interview.evidence",
        JSON.stringify({
          savedAt: new Date().toISOString(),
          scenarioId: report.scenarioId,
          questionId: report.questionId,
          overallBand: report.overallBand,
          line: report.readinessEvidence,
        }),
      );
      setEvidenceSaved(true);
    } catch {
      setError(
        "This browser blocked local storage, so the evidence line could not be saved.",
      );
    }
  }, [report]);

  useEffect(() => {
    // Read approvals kept from earlier answers in this tab (browser-only storage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setApprovedIds(new Set(readApprovedEvidence().map((item) => item.id)));
  }, []);

  const toggleEvidence = useCallback((item: InterviewEvidenceItem, approved: boolean) => {
    const ok = approved ? approveEvidence(item) : unapproveEvidence(item.id);
    setApprovalStorageError(!ok);
    if (ok) setApprovedIds(new Set(readApprovedEvidence().map((stored) => stored.id)));
  }, []);

  const canRecord = Boolean(question) && busy === null && !recording && !scenarioBusy;
  const canReview = Boolean(recorded) || typedMode;

  return (
    <main className="min-h-screen bg-ink text-text">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="text-sm font-medium text-muted transition hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="inline-flex items-center gap-2"><span aria-hidden>←</span><Logo size={18} /></span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              Interview Gym · practice only
            </span>
            <AccountButton />
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </header>

        <h1 className="mt-8 max-w-3xl text-3xl font-bold tracking-tight text-text md:text-4xl">
          One question. One answer. Evidence you can act on.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-muted">
          Practise the panel before it counts. No video is uploaded, no emotion
          or confidence is scored, and content is always reported separately from
          delivery.
        </p>

        {loadError ? (
          <div className="mt-8 rounded-2xl border border-warn/40 bg-warn/10 p-5 text-sm text-warn">
            <p role="alert">{loadError}</p>
            <p className="mt-2 text-xs text-muted">
              Start the FastAPI backend on port 8000, then reload this page.
            </p>
          </div>
        ) : !scenario ? (
          <div className={`mt-8 ${cardClassName()}`}>
            <p className="text-sm text-muted">Loading the interview room…</p>
          </div>
        ) : report ? (
          <InterviewReport
            report={report}
            onRetry={resetTake}
            onNextQuestion={() => goToQuestion(questionIndex + 1)}
            hasNextQuestion={questionIndex + 1 < totalQuestions}
            onSaveEvidence={saveEvidence}
            evidenceSaved={evidenceSaved}
            approvedEvidenceIds={approvedIds}
            onToggleEvidence={toggleEvidence}
            evidenceStorageError={approvalStorageError}
          />
        ) : (
          <>
            {scenarios.length > 1 && (
              <section className={`mt-8 ${cardClassName()}`} aria-label="Choose a simulation">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.14em] text-accent">
                      Real-life simulations
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      Pick a situation to practise. You’ll answer one question at a time and get evidence-backed feedback.
                    </p>
                  </div>
                  {scenarioBusy && (
                    <span className="text-xs text-muted" aria-live="polite">Loading simulation…</span>
                  )}
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {scenarios.map((item) => {
                    const active = scenario?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void selectScenario(item.id)}
                        disabled={recording || busy !== null || scenarioBusy}
                        aria-pressed={active}
                        className={`rounded-xl border p-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${
                          active
                            ? "border-accent bg-accent/10"
                            : "border-line bg-raised hover:border-accent/40 hover:bg-surface"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-text">{item.titleEn}</p>
                          {active && (
                            <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                              Selected
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted">
                          {item.targetRole}
                        </p>
                        <p className="mt-2 text-[11px] text-muted">
                          {item.questionCount} questions · {item.competencyCount} skills · {item.pressure} pressure
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className={`mt-5 ${cardClassName()}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.14em] text-accent">
                    Scenario
                  </p>
                  <p className="mt-1 text-sm font-semibold text-text">
                    {scenario.titleEn}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {scenario.persona.role} · {scenario.targetRole}
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Question language"
                  className="inline-flex overflow-hidden rounded-xl border border-line"
                >
                  <button
                    type="button"
                    aria-pressed={language === "en"}
                    onClick={() => setLanguage("en")}
                    className={`px-3 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                      language === "en"
                        ? "bg-accent text-accent-ink"
                        : "bg-surface text-muted hover:bg-raised hover:text-text"
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    aria-pressed={language === "ar"}
                    onClick={() => setLanguage("ar")}
                    className={`px-3 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
                      language === "ar"
                        ? "bg-accent text-accent-ink"
                        : "bg-surface text-muted hover:bg-raised hover:text-text"
                    }`}
                  >
                    العربية
                  </button>
                </div>
              </div>
            </section>

            <section className={`mt-5 ${cardClassName()}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-[0.14em] text-accent">
                  Question {questionIndex + 1} of {totalQuestions}
                </p>
                <span className="text-xs text-muted">
                  {perAnswerS}s target
                </span>
              </div>
              <p
                dir={language === "ar" ? "rtl" : "ltr"}
                className="mt-3 text-xl font-medium leading-8 text-text"
              >
                {questionText}
              </p>
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => goToQuestion(questionIndex - 1)}
                  disabled={questionIndex === 0 || recording || busy !== null}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-raised hover:text-text disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => goToQuestion(questionIndex + 1)}
                  disabled={
                    questionIndex + 1 >= totalQuestions ||
                    recording ||
                    busy !== null
                  }
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-raised hover:text-text disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Next
                </button>
              </div>
            </section>

            {error && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-warn"
              >
                {error}
              </p>
            )}
            {notice && (
              <p
                role="status"
                className="mt-4 rounded-xl border border-accent/30 bg-accent/10 p-3 text-sm text-text"
              >
                {notice}
              </p>
            )}

            <section className="mt-5 grid gap-5 md:grid-cols-2">
              <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-black">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
                {!cameraOn && (
                  <div className="absolute inset-0 grid place-items-center p-6 text-center text-xs leading-5 text-muted">
                    Camera is off. It starts only when you begin an answer —
                    audio-only practice still works.
                  </div>
                )}
                {cameraOn && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center">
                    <div className="h-[78%] w-[46%] rounded-[50%] border border-dashed border-accent/50" />
                  </div>
                )}
                {recording && (
                  <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-white">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-warn" />
                    {Math.floor(elapsedMs / 1000)}s / {perAnswerS}s
                  </div>
                )}
                {faceEnabled && faceState !== "off" && (
                  <div
                    role="status"
                    className={`absolute bottom-3 left-3 flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold ${faceChipTone(faceState)}`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        faceState === "present"
                          ? "bg-good"
                          : faceState === "absent"
                            ? "bg-warn"
                            : "bg-muted"
                      }`}
                    />
                    {FACE_LABEL[faceState]}
                  </div>
                )}
              </div>

              <div className={cardClassName()}>
                {busy === "transcribe" ? (
                  <p aria-live="polite" className="text-sm text-accent">
                    Transcribing your answer…
                  </p>
                ) : recording ? (
                  <>
                    <p className="text-sm text-text">
                      Recording. Keep your face in the guide and answer the
                      question.
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      The timer stops automatically at {perAnswerS} seconds.
                    </p>
                    <button
                      type="button"
                      onClick={() => void stopRecording()}
                      className={`mt-4 w-full ${primaryButton}`}
                    >
                      Stop and review
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted">
                      Answer in your own words. Aim for 45–90 seconds; the panel
                      cares about specifics, not speed.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void startRecording()}
                        disabled={!canRecord}
                        className={primaryButton}
                      >
                        Start answer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTypedMode(true);
                          setNotice(
                            "Typed answers still get content bands. Delivery stays withheld unless you record.",
                          );
                        }}
                        disabled={busy !== null}
                        className={secondaryButton}
                      >
                        Type instead
                      </button>
                    </div>
                    <label
                      htmlFor="face-toggle"
                      className="mt-4 flex cursor-pointer items-center gap-2 text-xs font-semibold text-text"
                    >
                      <input
                        id="face-toggle"
                        type="checkbox"
                        checked={faceEnabled}
                        onChange={() => void toggleFace()}
                        className="h-4 w-4 accent-[var(--color-accent)]"
                      />
                      Face signals (beta)
                    </label>
                    <p className="mt-1 text-[11px] leading-4 text-muted">
                      Optional and on-device. Reports only whether a face was in
                      frame — never emotion or confidence. Audio is uploaded only
                      when you ask for a transcript.
                    </p>
                  </>
                )}

                {canReview && !recording && busy !== "transcribe" && (
                  <div className="mt-5 border-t border-line pt-5">
                    {audioUrl && (
                      <audio controls src={audioUrl} className="w-full" />
                    )}
                    <label
                      htmlFor="answer-transcript"
                      className="mt-3 block text-xs uppercase tracking-[0.12em] text-accent"
                    >
                      Answer transcript
                    </label>
                    <textarea
                      id="answer-transcript"
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      rows={6}
                      dir={language === "ar" ? "rtl" : "ltr"}
                      placeholder="Type what you said. Fix any transcription errors before scoring."
                      className="mt-2 w-full rounded-xl border border-line bg-raised px-3 py-2 text-sm leading-6 text-text outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void scoreAnswer()}
                        disabled={busy !== null || !draft.trim()}
                        className={primaryButton}
                      >
                        {busy === "analyze" ? "Scoring…" : "Score this answer"}
                      </button>
                      <button
                        type="button"
                        onClick={resetTake}
                        disabled={busy !== null}
                        className={secondaryButton}
                      >
                        Start over
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] leading-4 text-muted">
                      {recorded
                        ? "Delivery timings were measured from this recording."
                        : "No recording for this answer, so delivery will be reported as unavailable."}
                    </p>
                  </div>
                )}
              </div>
            </section>

            <details className="mt-5 rounded-2xl border border-line bg-surface p-4">
              <summary className="cursor-pointer text-xs font-semibold text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                Stage fallback: load a labelled sample answer
              </summary>
              <p className="mt-2 text-[11px] leading-4 text-muted">
                If the microphone or venue network fails, these synthetic answers
                run through the same scoring path. They are not real candidate
                data.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void loadDemo("weak")}
                  disabled={busy !== null}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-raised hover:text-text disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Weak sample
                </button>
                <button
                  type="button"
                  onClick={() => void loadDemo("strong")}
                  disabled={busy !== null}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-raised hover:text-text disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Strong sample
                </button>
                <button
                  type="button"
                  onClick={() => void loadDemo("arabic")}
                  disabled={busy !== null}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-muted transition hover:bg-raised hover:text-text disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Arabic sample
                </button>
              </div>
            </details>
          </>
        )}
      </div>
    </main>
  );
}
