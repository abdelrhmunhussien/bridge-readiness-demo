"use client";

import { FlaskConical, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

import { BridgeApiError, scoreWhatIf } from "../../../lib/bridgeClient";
import type {
  CandidateProfile,
  CriterionLink,
  CriterionResult,
  EvidenceItem,
  TrustLevel,
} from "../../../lib/contract";
import { TRUST_ORDER } from "../../../lib/contract";
import TrustBadge from "./TrustBadge";
import { TONE_TEXT, TRUST_META, cx } from "./system";
import T from "../brand/T";
import { useT } from "../brand/i18n";
import { fill } from "./flow";

const WHAT_IF_LEVELS: TrustLevel[] = ["supported", "verified", "demonstrated"];
const DEBOUNCE_MS = 300;

type Scores = { fit: number; readiness: number };

function levelsAbove(current: TrustLevel | null): TrustLevel[] {
  const rank = current ? TRUST_ORDER.indexOf(current) : -1;
  return WHAT_IF_LEVELS.filter((level) => TRUST_ORDER.indexOf(level) > rank);
}

function Delta({ value }: { value: number }) {
  const t = useT();
  if (value === 0) return <span className="text-xs text-muted"><T>No change</T></span>;
  const up = value > 0;
  return (
    <span className={cx("rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", up ? "bg-good/15 text-good" : "bg-warn/15 text-warn")}>
      {fill(t("{change} vs now"), { change: `${up ? "+" : "−"}${Math.abs(value)}` })}
    </span>
  );
}

function ScenarioStat({ label: english, value, baseline, active }: { label: string; value: number; baseline: number; active: boolean }) {
  const t = useT();
  const label = t(english);
  return (
    <div className="min-w-0 flex-1 rounded-xl border border-line bg-raised px-3.5 py-3" aria-live="polite">
      <p className="text-xs text-muted">{label}</p>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-3xl font-semibold tabular-nums text-text" aria-label={`${label} ${value}`}>{value}</span>
        {active ? <Delta value={value - baseline} /> : <span className="text-xs text-muted"><T>now</T></span>}
      </div>
    </div>
  );
}

export default function WhatIfPanel({
  roleId,
  profile,
  evidence,
  links,
  criteria,
  baseline,
  focusCriterionId,
}: {
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];
  links: CriterionLink[];
  criteria: CriterionResult[];
  baseline: Scores;
  focusCriterionId: string | null;
}) {
  const t = useT();
  const reduceMotion = useReducedMotion() ?? false;
  const [choices, setChoices] = useState<Record<string, TrustLevel>>({});
  const [scenario, setScenario] = useState<Scores>(baseline);
  const [serverBaseline, setServerBaseline] = useState<Scores>(baseline);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  const candidates = criteria.filter((c) => c.status === "missing" || c.status === "partial");
  const active = Object.keys(choices).length > 0;

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
  }, []);

  function schedule(next: Record<string, TrustLevel>) {
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
    const id = ++sequence.current;
    const entries = Object.entries(next);
    if (entries.length === 0) {
      setPending(false);
      setError(null);
      setScenario(serverBaseline);
      return;
    }
    setPending(true);
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      inflight.current = controller;
      try {
        const result = await scoreWhatIf({
          roleId,
          profile,
          evidence,
          links,
          whatIf: entries.map(([criterionId, assumeTrustLevel]) => ({ criterionId, assumeTrustLevel })),
        }, controller.signal);
        if (id !== sequence.current) return;
        setServerBaseline(result.baseline);
        setScenario({ fit: result.views.fit.score, readiness: result.views.readiness.score });
        setError(null);
      } catch (err) {
        if (controller.signal.aborted || id !== sequence.current) return;
        // Never leave a previous scenario's numbers on screen for the new selection.
        setScenario(serverBaseline);
        setError(err instanceof BridgeApiError ? err.message : t("The what-if score could not be calculated."));
      } finally {
        if (id === sequence.current) setPending(false);
      }
    }, DEBOUNCE_MS);
  }

  function choose(criterionId: string, level: TrustLevel) {
    const next = { ...choices };
    if (next[criterionId] === level) delete next[criterionId];
    else next[criterionId] = level;
    setChoices(next);
    schedule(next);
  }

  function reset() {
    setChoices({});
    schedule({});
  }

  return (
    <section aria-labelledby="whatif-heading" aria-busy={pending} className="rounded-2xl border border-line bg-surface">
      <div className="sticky top-[var(--banner-h,0px)] z-10 rounded-t-2xl lg:top-0 border-b border-line bg-surface/95 p-4 backdrop-blur sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="whatif-heading" className="flex items-center gap-2 text-base font-semibold text-text">
              <FlaskConical aria-hidden className="h-4 w-4 text-accent" /> <T>What if you added evidence?</T>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              <T>Recalculated by BRIDGE&apos;s scoring rules, with no AI. A scenario only: it adds no evidence.</T>
            </p>
          </div>
          <button
            type="button"
            onClick={reset}
            disabled={!active}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-muted hover:border-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw aria-hidden className="h-3.5 w-3.5" /> <T>Reset</T>
          </button>
        </div>
        <div className="mt-4 flex gap-3">
          <ScenarioStat label="Fit" value={active ? scenario.fit : serverBaseline.fit} baseline={serverBaseline.fit} active={active} />
          <ScenarioStat label="Readiness" value={active ? scenario.readiness : serverBaseline.readiness} baseline={serverBaseline.readiness} active={active} />
        </div>
        <p className="mt-2 flex min-h-5 items-center gap-1.5 text-xs leading-5 text-muted" role="status">
          {pending && <><LoaderCircle aria-hidden className={cx("h-3.5 w-3.5", !reduceMotion && "animate-spin")} /> <T>Recalculating…</T></>}
          {!pending && error && <span dir="auto" role="alert" className="break-words text-warn">{error}</span>}
          {!pending && !error && !active && candidates.length > 0 && t("Pick a level below to see the change.")}
        </p>
      </div>

      {candidates.length === 0 ? (
        <p className="p-5 text-sm text-muted"><T>No criteria are available for a what-if scenario.</T></p>
      ) : (
        <ul className="divide-y divide-line">
          {candidates.map((criterion) => {
            const options = levelsAbove(criterion.bestTrustLevel);
            const selected = choices[criterion.criterionId];
            return (
              <li
                key={criterion.criterionId}
                id={`whatif-${criterion.criterionId}`}
                className={cx("scroll-mt-48 p-4 sm:px-5", focusCriterionId === criterion.criterionId && "bg-accent/[0.04]")}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p dir="auto" className="min-w-0 break-words text-sm font-medium text-text">{criterion.label}</p>
                  <TrustBadge level={criterion.bestTrustLevel} size="xs" />
                </div>
                <p className="mt-2.5 text-xs text-muted"><T>If I add evidence at level</T></p>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5" role="group" aria-label={fill(t("Assumed evidence level for {criterion}"), { criterion: criterion.label })}>
                  {WHAT_IF_LEVELS.map((level) => {
                    const meta = TRUST_META[level];
                    const Icon = meta.icon;
                    const available = options.includes(level);
                    const isOn = selected === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        disabled={!available}
                        aria-pressed={isOn}
                        onClick={() => choose(criterion.criterionId, level)}
                        className={cx(
                          "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                          isOn
                            ? "border-accent bg-accent/15 text-text"
                            : "border-line bg-raised text-muted hover:border-muted",
                          !available && "cursor-not-allowed opacity-35 hover:border-line",
                        )}
                      >
                        <Icon aria-hidden className={cx("h-4 w-4 shrink-0", TONE_TEXT[meta.tone])} />
                        <span className="max-w-full truncate"><T>{meta.label}</T></span>
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
