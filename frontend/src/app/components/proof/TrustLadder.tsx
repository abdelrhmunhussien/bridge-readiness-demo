"use client";

// The trust ladder as a stepped bar: Claimed → Supported → Verified → Demonstrated.
// Counts are the user's approved items that count, per level, from `trustLevel` exactly
// as the API returned it. A GitHub or LinkedIn item counts only when it backs an approved
// CV or manual claim (`claims[].backedBy` from /api/evidence/missing-from-cv); approved
// ones that back none are shown apart, as "not counted yet". No score is computed here.

import type { EvidenceItem, TrustLevel } from "../../../lib/contract";
import { TRUST_ORDER } from "../../../lib/contract";
import { TONE_CHIP, TRUST_META, cx } from "../bridge/system";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { fill } from "../bridge/flow";
import type { MissingResult } from "./useMissingFromCv";

/** Sources that count only when they back an approved CV or manual claim. */
const BACKING_SOURCES = new Set<EvidenceItem["sourceType"]>(["github", "linkedin_pdf"]);

/** Per level: approved items that count, and approved backing-source items that do not (yet). */
export function ladderCounts(
  approved: readonly EvidenceItem[],
  flowEvidence: readonly EvidenceItem[],
  result: MissingResult | null,
) {
  const counted = new Map<TrustLevel, number>(TRUST_ORDER.map((level) => [level, 0]));
  const notCounted = new Map<TrustLevel, number>(TRUST_ORDER.map((level) => [level, 0]));
  const approvedClaims = new Set(
    flowEvidence.filter((item) => item.userApproved && (item.sourceType === "cv" || item.sourceType === "manual")).map((item) => item.id),
  );
  const backing = new Set(
    (result?.claims ?? []).filter((claim) => approvedClaims.has(claim.evidenceId)).flatMap((claim) => claim.backedBy.map((b) => b.evidenceId)),
  );
  for (const item of approved) {
    if (!counted.has(item.trustLevel)) continue;
    if (BACKING_SOURCES.has(item.sourceType) && !backing.has(item.id)) {
      // Until the check returns, these are neither counted nor reported as not counted.
      if (result) notCounted.set(item.trustLevel, (notCounted.get(item.trustLevel) ?? 0) + 1);
      continue;
    }
    counted.set(item.trustLevel, (counted.get(item.trustLevel) ?? 0) + 1);
  }
  return { counted, notCounted };
}

/** One sentence per level (AGENTS.md section 4) and the sources that can reach it. */
export const LEVEL_COPY: Record<TrustLevel, { meaning: string; sources: string }> = {
  claimed: {
    meaning: "Only you say it.",
    sources: "Your CV or a manual entry.",
  },
  supported: {
    meaning: "A second source you supplied agrees.",
    sources: "A LinkedIn PDF, a social media export, screenshots of your own posts, uploaded certificates or letters.",
  },
  verified: {
    meaning: "BRIDGE confirmed the evidence exists with an independent source.",
    sources: "Public GitHub activity fetched by BRIDGE, a credential link BRIDGE resolves, or a referee who confirms through BRIDGE.",
  },
  demonstrated: {
    meaning: "Shown inside BRIDGE and reviewed.",
    sources: "Plan projects reviewed against a rubric, assessment answers, or recorded interview answers scored on content.",
  },
};

// Step heights for the stair (visual only; the rung, not a value).
const STEP_PAD = ["sm:mt-12", "sm:mt-8", "sm:mt-4", "sm:mt-0"];

export default function TrustLadder({ approved, flowEvidence, result }: {
  approved: readonly EvidenceItem[];
  flowEvidence: readonly EvidenceItem[];
  result: MissingResult | null;
}) {
  const t = useT();
  const { counted: counts, notCounted } = ladderCounts(approved, flowEvidence, result);

  return (
    <section aria-labelledby="ladder-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <h2 id="ladder-heading" className="text-lg font-semibold text-text"><T>Your trust ladder</T></h2>
      <p className="mt-1 text-sm text-muted">
        <T>How many of your approved items count at each level. The level comes from the source type, never from the AI.</T>
      </p>

      <ol className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-start">
        {TRUST_ORDER.map((level, index) => {
          const meta = TRUST_META[level];
          const Icon = meta.icon;
          const count = counts.get(level) ?? 0;
          const pending = notCounted.get(level) ?? 0;
          return (
            <li key={level} className={cx("flex flex-col", STEP_PAD[index])}>
              <div
                className={cx(
                  "flex items-center justify-between gap-3 rounded-t-xl border px-3.5 py-3",
                  level === "claimed" ? "border-dashed" : "border-solid",
                  TONE_CHIP[meta.tone],
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <Icon aria-hidden className="h-4 w-4" strokeWidth={2.25} />
                  <T>{meta.label}</T>
                </span>
                <span className="text-2xl font-semibold tabular-nums text-text" aria-hidden>{count}</span>
                <span className="sr-only">{fill(t("Items that count: {count}"), { count })}</span>
              </div>
              <div className="flex-1 rounded-b-xl border border-t-0 border-line bg-raised/50 p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  {fill(t("Step {n} of 4"), { n: meta.rung })}
                </p>
                <p className="mt-1 text-sm text-text"><T>{LEVEL_COPY[level].meaning}</T></p>
                <p className="mt-2 text-xs text-muted">
                  <span className="font-medium text-text"><T>Can reach it:</T></span> <T>{LEVEL_COPY[level].sources}</T>
                </p>
                {pending > 0 && (
                  <a
                    href="#not-in-cv"
                    className="mt-2 block rounded text-xs font-medium text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {fill(
                      t(pending === 1
                        ? "{count} {level} item not counted yet: add it to your CV"
                        : "{count} {level} items not counted yet: add them to your CV"),
                      { count: pending, level: t(meta.label).toLowerCase() },
                    )}
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-xs text-muted">
        <T>Anything you upload is at most Supported. Verified means BRIDGE confirmed the evidence exists; GitHub activity shows activity, not mastery.</T>
      </p>
    </section>
  );
}
