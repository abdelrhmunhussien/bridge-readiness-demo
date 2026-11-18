"use client";

import type { JudgeKind, TurnReport } from "../../lib/interviewApi";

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
  return "rounded-2xl border border-[#00F5FF]/20 bg-[#0A1436]/70 p-5 backdrop-blur";
}

function bandTone(band: number): string {
  if (band >= 3.5) return "border-emerald-300/40 bg-emerald-400/10 text-emerald-200";
  if (band >= 2.5) return "border-[#00F5FF]/45 bg-[#00F5FF]/10 text-[#9FFBFF]";
  if (band >= 1.5) return "border-amber-300/40 bg-amber-400/10 text-amber-200";
  return "border-rose-300/40 bg-rose-400/10 text-rose-200";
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
}: {
  report: TurnReport;
  onRetry: () => void;
  onNextQuestion: () => void;
  hasNextQuestion: boolean;
  onSaveEvidence: () => void;
  evidenceSaved: boolean;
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
    <section className="mt-8 rounded-3xl border border-[#00F5FF]/25 bg-[#071233]/90 p-6 md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-[#7DF9FF]">
            Answer report
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-white md:text-3xl">
            What the panel heard
          </h2>
        </div>
        <span className="rounded-full border border-[#00F5FF]/30 bg-[#00F5FF]/10 px-3 py-1 text-xs font-semibold text-[#9FFBFF]">
          Practice only · not a hiring decision
        </span>
      </div>

      <p
        dir={arabic ? "rtl" : "ltr"}
        className="mt-4 rounded-xl border border-[#00F5FF]/20 bg-[#081129] p-4 text-sm text-[#DFF6FF]"
      >
        <span className="text-[#9BB7C9]">Question: </span>
        {report.questionText}
      </p>

      <div className="mt-5 grid gap-5 md:grid-cols-3">
        <div className="rounded-2xl border border-[#00F5FF]/25 bg-[#081129] p-6 text-center">
          <div className="text-xs text-[#9BB7C9]">Content band</div>
          <div className="mt-2 flex items-end justify-center gap-1">
            <span className="text-6xl font-bold leading-none text-white">
              {report.overallBand.toFixed(1)}
            </span>
            <span className="pb-2 text-sm text-[#9BB7C9]">/ 4</span>
          </div>
          <div
            className={`mt-3 inline-flex rounded-full border px-3 py-1 text-sm font-semibold ${bandTone(report.overallBand)}`}
          >
            {bandLabel}
          </div>
          <p
            dir={arabic ? "rtl" : "ltr"}
            className="mt-4 text-xs leading-5 text-[#CFE6F3]"
          >
            {report.readinessEvidence}
          </p>
          <p className="mt-3 text-[11px] leading-4 text-[#9BB7C9]">
            Content and delivery are reported separately and never summed into
            one score.
          </p>
        </div>

        <div className="md:col-span-2 space-y-4">
          <div className={cardClassName()}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-white">
                Competencies
              </div>
              <span
                className="rounded-full border border-[#00F5FF]/25 px-2.5 py-1 text-[11px] text-[#9FFBFF]"
                title={judge.detail}
              >
                {judge.label}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-4 text-[#9BB7C9]">
              {judge.detail}
            </p>

            <ul className="mt-4 space-y-4">
              {report.competencies.map((competency) => (
                <li
                  key={competency.id}
                  className="rounded-xl border border-[#00F5FF]/15 bg-[#081129] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-white">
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
                    className={`mt-3 border-[#00F5FF]/40 text-sm italic leading-6 text-[#DFF6FF] ${
                      arabic ? "border-r-2 pr-3" : "border-l-2 pl-3"
                    }`}
                  >
                    “{competency.evidenceQuote}”
                  </blockquote>
                  <p
                    dir={arabic ? "rtl" : "ltr"}
                    className="mt-2 text-xs leading-5 text-[#9BB7C9]"
                  >
                    {competency.why}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className={cardClassName()}>
            <div className="text-sm font-semibold text-white">
              Delivery observations
            </div>
            {report.delivery.reliability !== "ok" && (
              <p
                role="status"
                className="mt-2 rounded-lg border border-amber-300/40 bg-amber-400/10 p-2.5 text-xs leading-5 text-amber-100"
              >
                {RELIABILITY_COPY[report.delivery.reliability]}
              </p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {metrics.map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-xl border border-[#00F5FF]/15 bg-[#081129] p-3"
                  title={metric.hint}
                >
                  <dt className="text-[11px] text-[#9BB7C9]">{metric.label}</dt>
                  <dd className="mt-1 text-sm font-semibold text-white">
                    {metric.value}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] leading-4 text-[#9BB7C9]">
              These are observations, not grades. Faster or slower is not better
              on its own, and no emotion or confidence is inferred. A dash means
              that signal was not measured for this answer.
            </p>
          </div>

          <div className={cardClassName()}>
            <div className="text-sm font-semibold text-white">Next drill</div>
            <p className="mt-1 text-xs text-[#7DF9FF]">
              {arabic ? report.nextDrill.labelAr : report.nextDrill.labelEn}
            </p>
            <p
              dir={arabic ? "rtl" : "ltr"}
              className="mt-2 text-sm leading-6 text-[#CFE6F3]"
            >
              {arabic
                ? report.nextDrill.instructionAr
                : report.nextDrill.instructionEn}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl bg-[#00F5FF] px-5 py-3 text-sm font-semibold text-[#031023] transition hover:bg-[#6AFCFF]"
        >
          Answer this again
        </button>
        {hasNextQuestion && (
          <button
            type="button"
            onClick={onNextQuestion}
            className="rounded-xl border border-[#00F5FF]/30 px-5 py-3 text-sm font-semibold text-[#CFE6F3] transition hover:bg-[#00F5FF]/10"
          >
            Next question
          </button>
        )}
        <button
          type="button"
          onClick={onSaveEvidence}
          className="rounded-xl border border-[#00F5FF]/25 px-5 py-3 text-sm font-semibold text-[#9FFBFF] transition hover:bg-[#00F5FF]/10"
        >
          {evidenceSaved ? "Evidence saved ✓" : "Save as readiness evidence"}
        </button>
      </div>
      <p className="mt-3 text-[11px] leading-4 text-[#9BB7C9]">
        Saved locally in this browser for the demo. Nothing is stored on a server.
      </p>
    </section>
  );
}
