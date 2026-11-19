"use client";

// "What closing it would change": POST /api/score with a what-if for the top gap at
// each trust level above its current best. Numbers are BRIDGE's recalculation as
// returned (baseline and scenario side by side); the UI does no arithmetic.

import { FlaskConical } from "lucide-react";

import type { CriterionResult } from "../../../lib/contract";
import TrustBadge from "../bridge/TrustBadge";
import { ApiErrorNote, fill } from "../bridge/flow";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { SectionHeading } from "./ui";
import type { Scenario } from "./usePathData";

function Pair({ label, before, after }: { label: string; before: number; after: number }) {
  const t = useT();
  return (
    <div className="min-w-0 rounded-xl border border-line bg-raised px-3 py-2.5">
      <p className="text-xs text-muted">{t(label)}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-sm text-muted" aria-label={fill(t("{label}: {before} now, {after} in this scenario"), { label: t(label), before, after })}>
        <span aria-hidden className="tabular-nums">{before}</span>
        <span aria-hidden className="inline-block rtl:-scale-x-100">→</span>
        <span aria-hidden className="text-2xl font-semibold tabular-nums text-text">{after}</span>
      </p>
    </div>
  );
}

export default function GapWhatIf({
  gap,
  scenarios,
  onRetry,
}: {
  gap: CriterionResult | null;
  scenarios: Scenario[];
  onRetry: () => void;
}) {
  const t = useT();
  return (
    <section aria-labelledby="path-whatif-heading">
      <SectionHeading id="path-whatif-heading" step={3} title="What closing it would change">
        <span className="inline-flex items-center gap-1.5">
          <FlaskConical aria-hidden className="h-4 w-4 shrink-0 text-accent" />
          <T>Recalculated by BRIDGE&apos;s rules, no AI. A scenario only.</T>
        </span>
      </SectionHeading>
      {!gap ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line p-5 text-sm text-muted"><T>No highest-impact gap was returned for this report.</T></p>
      ) : scenarios.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line p-5 text-sm text-muted"><T>Your evidence for this criterion is already at the highest level.</T></p>
      ) : (
        <ul className="mt-4 grid gap-3 md:grid-cols-3" aria-live="polite">
          {scenarios.map(({ level, result }) => (
            <li key={level} className="flex flex-col rounded-2xl border border-line bg-surface p-4">
              <p className="text-xs text-muted"><T>If this criterion had evidence at</T></p>
              <div className="mt-1.5"><TrustBadge level={level} size="xs" /></div>
              {result.status === "loading" && (
                <div aria-busy="true" className="mt-3 space-y-2">
                  <span className="sr-only" role="status">{t("Recalculating…")}</span>
                  <div className="skeleton h-14 rounded-xl" />
                  <div className="skeleton h-14 rounded-xl" />
                </div>
              )}
              {result.status === "error" && <ApiErrorNote error={result.error} onRetry={onRetry} className="mt-3" />}
              {result.status === "ready" && (
                <>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Pair label="Readiness" before={result.data.baseline.readiness} after={result.data.views.readiness.score} />
                    <Pair label="Fit" before={result.data.baseline.fit} after={result.data.views.fit.score} />
                  </div>
                  {result.data.views.topGap && result.data.views.topGap.criterionId !== gap.criterionId && (
                    <p className="mt-3 text-xs text-muted">
                      {t("Your next gap would be")}: <span dir="auto" className="text-text">{result.data.views.topGap.label}</span>
                    </p>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted"><T>A scenario adds no evidence. Only real, approved evidence changes your report.</T></p>
    </section>
  );
}
