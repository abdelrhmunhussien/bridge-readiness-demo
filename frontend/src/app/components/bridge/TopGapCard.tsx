import { ArrowRight, Crosshair } from "lucide-react";

import type { CriterionResult } from "../../../lib/contract";
import Importance from "./Importance";
import TrustBadge from "./TrustBadge";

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
        <p className="text-sm text-slate-300">No gaps left to close: every selection criterion has the strongest evidence level.</p>
      </div>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-2xl border border-cyan-400/30 bg-cyan-400/[0.05] p-5 sm:p-6">
      <div className="absolute inset-y-0 left-0 w-1 bg-accent" aria-hidden />
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-cyan-300">
        <Crosshair aria-hidden className="h-4 w-4" /> Highest-impact gap
      </p>
      <h3 dir="auto" className="mt-2 text-xl font-semibold leading-snug text-white sm:text-2xl">{gap.label}</h3>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-xs text-slate-400">Best evidence now</span>
        <TrustBadge level={gap.bestTrustLevel} size="xs" />
        <Importance weight={gap.weight} maxWeight={maxWeight} />
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
        Stronger evidence here would raise your readiness more than any other criterion.
      </p>
      {onTryWhatIf && (
        <button
          type="button"
          onClick={onTryWhatIf}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-300 hover:text-cyan-200"
        >
          See what stronger evidence would change <ArrowRight aria-hidden className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
