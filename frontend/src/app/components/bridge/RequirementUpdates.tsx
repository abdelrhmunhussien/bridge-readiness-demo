"use client";

// "Requirements updated": GET /api/roles/{roleId}/requirement-sets (public, code only).
// Shown in the report and on /path when the role's current requirement version is newer
// than the version this analysis used, with what changed and why, and a button that
// re-runs the analysis against the new version. Everything shown is as returned; the
// change note is the operator's public text and is never translated.

import { ArrowDown, ArrowUp, Plus, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { getRequirementSets, type Schemas } from "../../../lib/api/client";
import { fill, safeCall } from "./flow";
import { formatDate } from "./system";
import { useLang, useT } from "../brand/i18n";
import T from "../brand/T";

type Versions = Schemas["RequirementSetsResponse"];
type VersionView = Schemas["RequirementVersionView"];
type Change = Schemas["VersionChange"];

function weight(value: number | null | undefined): string {
  return value == null ? "–" : String(Number(value.toFixed(2)));
}

function ChangeRow({ change }: { change: Change }) {
  const t = useT();
  const lang = useLang();
  const label = (lang === "ar" && change.labelAr) || change.label;
  const icon =
    change.kind === "added" ? <Plus aria-hidden className="h-3.5 w-3.5 text-accent" />
      : change.kind === "removed" ? <ArrowDown aria-hidden className="h-3.5 w-3.5 text-muted" />
        : (change.newWeight ?? 0) >= (change.oldWeight ?? 0) ? <ArrowUp aria-hidden className="h-3.5 w-3.5 text-accent" />
          : <ArrowDown aria-hidden className="h-3.5 w-3.5 text-muted" />;
  const detail =
    change.kind === "added" ? fill(t("New criterion, weight {weight}"), { weight: weight(change.newWeight) })
      : change.kind === "removed" ? t("Removed from the requirements")
        : fill(t("Weight {old} → {new}"), { old: weight(change.oldWeight), new: weight(change.newWeight) });
  return (
    <li className="flex items-start gap-2 rounded-lg bg-raised px-3 py-2">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0">
        <span dir="auto" className="block break-words text-sm text-text">{label}</span>
        <span className="block text-xs text-muted">{detail}</span>
      </span>
    </li>
  );
}

function VersionBlock({ version }: { version: VersionView }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="mt-4">
      <p className="text-xs text-muted">
        {fill(t("Version {version} · {date}"), { version: version.version, date: formatDate(version.changedOn, lang) ?? version.changedOn })}
        {version.origin === "market_signals" && version.supportingSignals > 0 && (
          <> · {fill(t("Based on {count} recorded market signals"), { count: version.supportingSignals })}</>
        )}
      </p>
      <p className="mt-1 text-xs font-semibold text-text"><T>Why</T></p>
      <p dir="auto" className="mt-0.5 break-words text-sm text-muted">{version.changeNote}</p>
      {version.changes.length > 0 ? (
        <>
          <p className="mt-3 text-xs font-semibold text-text"><T>What changed</T></p>
          <ul className="mt-1.5 space-y-1.5">
            {version.changes.map((change) => <ChangeRow key={`${change.kind}-${change.criterionId}`} change={change} />)}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-xs text-muted"><T>No criterion or weight changed in this version.</T></p>
      )}
    </div>
  );
}

export default function RequirementUpdates({
  roleId,
  analysedVersion,
  onRecheck,
}: {
  roleId: string;
  /** The requirement-set version the analysis and its signed links were computed with. */
  analysedVersion: number;
  /** Re-runs /api/analyze for the role with the same profile and approved evidence. */
  onRecheck?: () => void | Promise<void>;
}) {
  const t = useT();
  const lang = useLang();
  const [data, setData] = useState<Versions | null>(null);
  const [rechecking, setRechecking] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      const result = await safeCall(() => getRequirementSets(roleId, { signal: ctrl.signal }));
      // Quiet on errors: this panel only adds information, it never blocks the report.
      if (result && !result.error) setData(result.data);
    })();
    return () => ctrl.abort();
  }, [roleId, analysedVersion]);

  if (!data || data.currentVersion <= analysedVersion) return null;
  const newer = data.versions.filter((v) => v.version > analysedVersion);
  const latest = newer[newer.length - 1];
  if (!latest) return null;
  const date = formatDate(latest.changedOn, lang) ?? latest.changedOn;

  async function recheck() {
    if (!onRecheck) return;
    setRechecking(true);
    try {
      await onRecheck();
    } finally {
      setRechecking(false);
    }
  }

  return (
    <section
      aria-labelledby={`requirements-updated-${roleId}`}
      role="status"
      className="rounded-2xl border border-warn/40 bg-warn/[0.06] p-4 sm:p-5"
    >
      <h3 id={`requirements-updated-${roleId}`} className="text-sm font-semibold text-text">
        {fill(t("Requirements updated on {date}"), { date })}
      </h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        {fill(t("This analysis used version {old} of the requirements. The role now uses version {new}. Your scores below are from the older version until you re-check."), { old: analysedVersion, new: data.currentVersion })}
      </p>
      {newer.map((version) => <VersionBlock key={version.version} version={version} />)}
      <p className="mt-3 text-[11px] text-muted"><T>Applies to this role in every region. Requirement changes come from the official posting or from recorded market signals reviewed by BRIDGE.</T></p>
      {onRecheck && (
        <button
          type="button"
          onClick={recheck}
          disabled={rechecking}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <RefreshCw aria-hidden className={rechecking ? "h-4 w-4 animate-spin motion-reduce:animate-none" : "h-4 w-4"} />
          {rechecking ? t("Re-checking…") : t("Re-check with the new requirements")}
        </button>
      )}
    </section>
  );
}
