import { ArrowRight, Crosshair } from "lucide-react";

import type { CriterionResult } from "../../../lib/contract";
import Importance from "./Importance";
import TrustBadge from "./TrustBadge";
import T from "../brand/T";

/** The single highest-impact gap, chosen by the server. */
export default function TopGapCard({
  gap,
  maxWeight,
  onTryWhatIf,
}: {
  gap: CriterionResult | null;
  maxWeight: number;
  onTryWhatIf?: () => void;
}) {
  if (!gap) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm text-muted"><T>No highest-impact gap was returned for this report.</T></p>
      </div>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-2xl border border-accent/30 bg-accent/[0.05] p-5 sm:p-6">
      <div className="absolute inset-y-0 left-0 w-1 bg-accent" aria-hidden />
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-accent">
        <Crosshair aria-hidden className="h-4 w-4" /> <T>Highest-impact gap</T>
      </p>
      <h3 dir="auto" className="mt-2 break-words text-xl font-semibold leading-snug text-text sm:text-2xl">{gap.label}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted"><T>Best evidence now</T></span>
        <TrustBadge level={gap.bestTrustLevel} size="xs" />
        <Importance weight={gap.weight} maxWeight={maxWeight} />
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
        <T>Stronger evidence here would raise your readiness more than any other criterion.</T>
      </p>
      {onTryWhatIf && (
        <button
          type="button"
          onClick={onTryWhatIf}
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-accent hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <T>See what stronger evidence would change</T> <ArrowRight aria-hidden className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
