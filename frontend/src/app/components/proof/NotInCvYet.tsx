"use client";

// Suggestions ("Add this to your CV.") and neutral disagreements from
// /api/evidence/missing-from-cv, as returned. Suggestions earn no credit.

import { FilePlus2, Scale } from "lucide-react";

import type { EvidenceItem } from "../../../lib/contract";
import TrustBadge from "../bridge/TrustBadge";
import { SOURCE_LABELS } from "../bridge/system";
import type { MissingResult } from "./useMissingFromCv";
import { useT } from "../brand/i18n";
import T from "../brand/T";

export default function NotInCvYet({ result, evidence, hasOtherSources }: {
  result: MissingResult | null;
  evidence: readonly EvidenceItem[];
  hasOtherSources: boolean;
}) {
  const t = useT();
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const suggestions = result?.suggestions ?? [];
  const disagreements = result?.disagreements ?? [];

  return (
    <section id="not-in-cv" aria-labelledby="not-in-cv-heading" className="scroll-mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <h2 id="not-in-cv-heading" className="flex items-center gap-2 text-lg font-semibold text-text">
        <FilePlus2 aria-hidden className="h-5 w-5 text-muted" /> <T>Not in your CV yet</T>
      </h2>
      <p className="mt-1 text-sm text-muted">
        <T>Items your other sources show that no CV claim covers. They earn no credit until a matching claim is in your CV.</T>
      </p>

      {!hasOtherSources ? (
        <p className="mt-4 text-sm text-muted"><T>Add a LinkedIn PDF or your GitHub to see what your other sources add.</T></p>
      ) : !result ? (
        <div className="skeleton mt-4 h-20 rounded-xl" aria-hidden />
      ) : suggestions.length === 0 ? (
        <p className="mt-4 text-sm text-muted"><T>Every item from your other sources matches a CV claim.</T></p>
      ) : (
        <ul className="mt-4 space-y-2">
          {suggestions.map((s) => (
            <li key={s.evidenceId} className="rounded-xl border border-line bg-raised p-3">
              <p dir="auto" className="break-words text-sm text-text">{s.claim}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <TrustBadge level={s.trustLevel} size="xs" />
                <span><T>{SOURCE_LABELS[s.sourceType]}</T></span>
                <span dir="auto" className="font-medium text-text">{t(s.message)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {disagreements.length > 0 && (
        <div className="mt-6">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-text">
            <Scale aria-hidden className="h-4 w-4 text-muted" /> <T>Please check</T>
          </h3>
          <ul className="mt-2 space-y-2">
            {disagreements.map((d) => (
              <li key={`${d.cvEvidenceId}-${d.otherEvidenceId}`} className="rounded-xl border border-line bg-raised p-3 text-sm">
                <p dir="auto" className="font-medium text-text">{t(d.message)}</p>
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
    </section>
  );
}
