"use client";

// "What your other sources add": POST /api/evidence/missing-from-cv with every item.
// Shows the response as returned: suggestions ("Add this to your CV."), disagreements
// ("Sources disagree, please check.", neutral, never fraud) and each CV claim's
// effective trust level. Changes no score; credit still comes from /api/analyze.

import { FilePlus2, LoaderCircle, Scale } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { missingFromCv, type ApiError, type Schemas } from "../../../lib/api/client";
import type { EvidenceItem } from "../../../lib/contract";
import TrustBadge from "./TrustBadge";
import { ApiErrorNote, safeCall, toApiEvidence } from "./flow";
import { SOURCE_LABELS } from "./system";
import { useT } from "../brand/i18n";
import T from "../brand/T";

type Result = Schemas["MissingFromCvResponse"];

const DEBOUNCE_MS = 350;

/** `evidence` must be a stable (memoised) array: the check re-runs whenever it changes. */
export default function MissingFromCv({ evidence }: { evidence: EvidenceItem[] }) {
  const t = useT();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ctrlRef = useRef<AbortController | null>(null);

  const hasOtherSources = evidence.some((item) => item.sourceType !== "cv" && item.sourceType !== "manual");

  useEffect(() => {
    if (!hasOtherSources) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      ctrlRef.current?.abort();
      ctrlRef.current = ctrl;
      setBusy(true);
      try {
        const response = await safeCall(() => missingFromCv({ evidence: toApiEvidence(evidence) }, { signal: ctrl.signal }));
        if (!response) return;
        if (response.error) {
          setError(response.error);
          return;
        }
        setError(null);
        setResult(response.data);
      } finally {
        if (ctrlRef.current === ctrl) setBusy(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [evidence, hasOtherSources, attempt]);

  if (!hasOtherSources) return null;

  const byId = new Map(evidence.map((item) => [item.id, item]));

  return (
    <section aria-labelledby="missing-heading" aria-busy={busy} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 id="missing-heading" className="text-base font-semibold text-text"><T>What your other sources add</T></h3>
        {busy && <LoaderCircle aria-label={t("Checking…")} className="h-4 w-4 animate-spin text-accent" />}
      </div>
      <p className="mt-1 text-sm text-muted">
        <T>BRIDGE compares your approved CV claims with your other sources. This changes no score by itself.</T>
      </p>

      {error && <ApiErrorNote error={error} onRetry={() => setAttempt((n) => n + 1)} className="mt-3" />}
      {!result && !error && busy && <div className="skeleton mt-4 h-24 rounded-xl" aria-hidden />}

      {result && (
        <div className="mt-4 space-y-5">
          {result.disagreements.length > 0 && (
            <div>
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-text">
                <Scale aria-hidden className="h-4 w-4 text-muted" /> <T>Please check</T>
              </h4>
              <ul className="mt-2 space-y-2">
                {result.disagreements.map((d) => (
                  <li key={`${d.cvEvidenceId}-${d.otherEvidenceId}`} className="rounded-xl border border-line bg-raised p-3 text-sm">
                    <p dir="auto" className="font-medium text-text">{d.message}</p>
                    <p dir="auto" className="mt-1 break-words text-xs text-muted">
                      {t("CV")}: {byId.get(d.cvEvidenceId)?.claim ?? d.cvEvidenceId}
                    </p>
                    <p dir="auto" className="mt-0.5 break-words text-xs text-muted">
                      {t(SOURCE_LABELS[byId.get(d.otherEvidenceId)?.sourceType ?? "manual"])}: {byId.get(d.otherEvidenceId)?.claim ?? d.otherEvidenceId}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-text">
              <FilePlus2 aria-hidden className="h-4 w-4 text-muted" /> <T>Not in your CV yet</T>
            </h4>
            {result.suggestions.length === 0 ? (
              <p className="mt-2 text-sm text-muted"><T>Every item from your other sources matches a CV claim.</T></p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.suggestions.map((s) => (
                  <li key={s.evidenceId} className="rounded-xl border border-line bg-raised p-3">
                    <p dir="auto" className="break-words text-sm text-text">{s.claim}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <TrustBadge level={s.trustLevel} size="xs" />
                      <span>{t(SOURCE_LABELS[s.sourceType])}</span>
                      <span dir="auto" className="font-medium text-text">{t(s.message)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h4 className="text-sm font-semibold text-text"><T>Your CV claims, with their other sources</T></h4>
            {result.claims.length === 0 ? (
              <p className="mt-2 text-sm text-muted"><T>Approve CV claims above to see which sources back them.</T></p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                {result.claims.map((c) => (
                  <li key={c.evidenceId} className="flex flex-col gap-1.5 p-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                    <div className="min-w-0">
                      <p dir="auto" className="break-words text-sm text-text">{c.claim}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {c.backedBy.length === 0
                          ? t("No other source backs this yet.")
                          : `${t("Backed by")}: ${[...new Set(c.backedBy.map((b) => t(SOURCE_LABELS[b.sourceType])))].join(", ")}`}
                      </p>
                    </div>
                    <span className="self-start"><TrustBadge level={c.effectiveTrustLevel} size="xs" /></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="font-mono text-[11px] text-muted">{result.ruleVersion}</p>
        </div>
      )}
    </section>
  );
}
