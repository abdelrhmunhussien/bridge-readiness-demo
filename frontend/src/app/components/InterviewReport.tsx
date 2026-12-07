"use client";

import type { InterviewEvidenceItem, JudgeKind, TurnReport } from "../../lib/interviewApi";
import InterviewEvidenceApproval from "./trust/InterviewEvidenceApproval";

const BAND_LABEL: Record<number, string> = {
  1: "Needs work",
  2: "Developing",
  3: "Solid",
  4: "Strong",
};

const JUDGE_COPY: Record<JudgeKind, { label: string; detail: string }> = {
  llm: {
    label: "Scored by the rubric model",
    detail:
      "A language model applied the four band anchors and had to quote your words verbatim.",
  },
  mixed: {
    label: "Model + deterministic fallback",
    detail:
      "Part of the rubric came from the model. Any entry whose quote could not be verified was re-scored deterministically.",
  },
  heuristic: {
    label: "Deterministic rubric (offline)",
    detail:
      "No model was configured for this answer, so bands come from evidence coverage and answer length. The quote is still taken from your transcript.",
  },
};

const RELIABILITY_COPY = {
  low_quality_capture:
    "Capture quality was limited, so camera-derived readings were withheld. Timing may be unreliable; content was still scored.",
  insufficient_data:
    "The answer was too short to measure delivery. Content was still scored, and no delivery grade is implied.",
} as const;

function cardClassName(): string {
  return "rounded-2xl border border-line bg-surface p-5";
}

function bandTone(band: number): string {
  if (band >= 3.5) return "border-good/40 bg-good/10 text-good";
  if (band >= 2.5) return "border-accent/40 bg-accent/10 text-accent";
  if (band >= 1.5) return "border-warn/40 bg-warn/10 text-warn";
  return "border-line bg-raised text-muted";
}

function overallLabel(band: number): string {
  if (band >= 3.5) return "Solid to strong";
  if (band >= 2.5) return "Solid";
  if (band >= 1.5) return "Developing";
  return "Needs work";
}

function formatMetric(
  value: number | null,
  render: (value: number) => string,
): string {
  return value === null || !Number.isFinite(value) ? "—" : render(value);
}

export default function InterviewReport({
  report,
  onRetry,
  onNextQuestion,
  hasNextQuestion,
  onSaveEvidence,
  evidenceSaved,
  approvedEvidenceIds,
  onToggleEvidence,
  evidenceStorageError = false,
}: {
  report: TurnReport;
  onRetry: () => void;
  onNextQuestion: () => void;
  hasNextQuestion: boolean;
  onSaveEvidence: () => void;
  evidenceSaved: boolean;
  approvedEvidenceIds: ReadonlySet<string>;
  onToggleEvidence: (item: InterviewEvidenceItem, approved: boolean) => void;
  evidenceStorageError?: boolean;
}) {
  const arabic = report.language === "ar";
  const judge = JUDGE_COPY[report.judge];
  const bandLabel = overallLabel(report.overallBand);

  const metrics = [
    {
      label: "Speech rate",
      value: formatMetric(
        report.delivery.speechRateWpm,
        (value) => `${Math.round(value)} wpm`,
      ),
      hint: "Words per minute of speech, pauses excluded.",
    },
    {
      label: "Fillers",
      value: formatMetric(
        report.delivery.fillerRate,
        (value) => `${value.toFixed(1)} / 100 words`,
      ),
      hint: "Conservative list of filler tokens. Accent and dialect affect this count.",
    },
    {
      label: "Pauses",
      value: formatMetric(
        report.delivery.pauseRatio,
        (value) => `${Math.round(value * 100)}%`,
      ),
      hint: "Share of the answer that was silence.",
    },
    {
      label: "Longest pause",
      value: formatMetric(
        report.delivery.longestPauseMs,
        (value) => `${(value / 1000).toFixed(1)}s`,
      ),
      hint: "Longest single silence inside the answer.",
    },
    {
      label: "Face not detected",
      value: formatMetric(
        report.delivery.offCameraRatio,
        (value) => `${Math.round(value * 100)}%`,
      ),
      hint: "Share of sampled frames where no face was found. Measured only when the optional face guide is on.",
    },
  ];

  return (
    <section className="mt-8 rounded-3xl border border-line bg-surface p-6 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-accent">
            Answer report
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-text md:text-3xl">
            What the panel heard
          </h2>
        </div>
        <span className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">
          Practice only · not a hiring decision
        </span>
      </div>

      <p
        dir={arabic ? "rtl" : "ltr"}
        className="mt-4 rounded-xl border border-line bg-raised p-4 text-sm text-text"
      >
        <span className="text-muted">Question: </span>
        {report.questionText}
      </p>

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        <div className="rounded-2xl border border-line bg-raised p-6 text-center">
          <div className="text-xs text-muted">Content band</div>
          <div className="mt-2 flex items-end justify-center gap-1">
            <span className="text-6xl font-bold leading-none text-text">
              {report.overallBand.toFixed(1)}
            </span>
            <span className="pb-2 text-sm text-muted">/ 4</span>
          </div>
          <div
            className={`mt-3 inline-flex rounded-full border px-3 py-1 text-sm font-semibold ${bandTone(report.overallBand)}`}
          >
            {bandLabel}
          </div>
          <p
            dir={arabic ? "rtl" : "ltr"}
            className="mt-4 text-xs leading-5 text-muted"
          >
            {report.readinessEvidence}
          </p>
          <p className="mt-3 text-[11px] leading-4 text-muted">
            Content and delivery are reported separately and never summed into
            one score.
          </p>
        </div>

        <div className="space-y-4 md:col-span-2">
          <div className={cardClassName()}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-text">
                Competencies
              </div>
              <span
                className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent"
                title={judge.detail}
              >
                {judge.label}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-4 text-muted">
              {judge.detail}
            </p>

            <ul className="mt-4 space-y-4">
              {report.competencies.map((competency) => (
                <li
                  key={competency.id}
                  className="rounded-xl border border-line bg-raised p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-text">
                      {arabic ? competency.labelAr : competency.labelEn}
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${bandTone(competency.band)}`}
                    >
                      Band {competency.band} · {BAND_LABEL[competency.band]}
                    </span>
                  </div>
                  <blockquote
                    dir={arabic ? "rtl" : "ltr"}
                    className={`mt-3 border-accent/40 text-sm italic leading-6 text-text ${
                      arabic ? "border-r-2 pr-3" : "border-l-2 pl-3"
                    }`}
                  >
                    “{competency.evidenceQuote}”
                  </blockquote>
                  <p
                    dir={arabic ? "rtl" : "ltr"}
                    className="mt-2 text-xs leading-5 text-muted"
                  >
                    {competency.why}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className={cardClassName()}>
            <div className="text-sm font-semibold text-text">
              Delivery observations
            </div>
            {report.delivery.reliability !== "ok" && (
              <p
                role="status"
                className="mt-2 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-xs leading-5 text-warn"
              >
                {RELIABILITY_COPY[report.delivery.reliability]}
              </p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {metrics.map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-xl border border-line bg-raised p-3"
                  title={metric.hint}
                >
                  <dt className="text-[11px] text-muted">{metric.label}</dt>
                  <dd className="mt-1 text-sm font-semibold text-text">
                    {metric.value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] leading-4 text-muted">
              These are observations, not grades. Faster or slower is not better
              on its own, and no emotion or confidence is inferred. A dash means
              that signal was not measured for this answer.
            </p>
          </div>

          <div className={cardClassName()}>
            <div className="text-sm font-semibold text-text">Next drill</div>
            <p className="mt-1 text-xs font-medium text-accent">
              {arabic ? report.nextDrill.labelAr : report.nextDrill.labelEn}
            </p>
            <p
              dir={arabic ? "rtl" : "ltr"}
              className="mt-2 text-sm leading-6 text-muted"
            >
              {arabic
                ? report.nextDrill.instructionAr
                : report.nextDrill.instructionEn}
            </p>
          </div>
        </div>
      </div>

      <InterviewEvidenceApproval
        status={report.evidenceStatus ?? "not_eligible"}
        evidence={report.evidence ?? []}
        approvedIds={approvedEvidenceIds}
        onToggle={onToggleEvidence}
        storageError={evidenceStorageError}
      />

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Answer this again
        </button>
        {hasNextQuestion && (
          <button
            type="button"
            onClick={onNextQuestion}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line px-5 py-2.5 text-sm font-semibold text-text transition hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Next question
          </button>
        )}
        <button
          type="button"
          onClick={onSaveEvidence}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 px-5 py-2.5 text-sm font-semibold text-accent transition hover:bg-accent/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {evidenceSaved ? "Saved to this browser ✓" : "Save to this browser"}
        </button>
      </div>
      <p className="mt-3 text-[11px] leading-4 text-muted">
        Saved locally in this browser for the demo. Nothing is stored on a server.
      </p>
    </section>
  );
}
