"use client";

import type { EvidenceStatus, InterviewEvidenceItem } from "../../../lib/interviewApi";
import { useT } from "../brand/i18n";
import TrustBadge from "../bridge/TrustBadge";

const STATUS_LINE: Record<Exclude<EvidenceStatus, "proposed">, string> = {
  not_eligible:
    "This answer adds no evidence: only content bands of 3 or more, scored by the rubric model with a checked quote, can become evidence.",
  unavailable:
    "Evidence could not be prepared for this answer right now, because signing is not set up on this server. Your bands above are unaffected.",
};

/**
 * Approve step for interview evidence. Each proposed item is shown as "Demonstrated"
 * with its claim and verbatim quote; ticking it is the learner's approval. Only
 * `userApproved` changes; the signed item is otherwise kept exactly as returned.
 */
export default function InterviewEvidenceApproval({
  status,
  evidence,
  approvedIds,
  onToggle,
  storageError,
}: {
  status: EvidenceStatus;
  evidence: InterviewEvidenceItem[];
  approvedIds: ReadonlySet<string>;
  onToggle: (item: InterviewEvidenceItem, approved: boolean) => void;
  storageError: boolean;
}) {
  const t = useT();
  return (
    <section aria-labelledby="interview-evidence-heading" className="mt-6 rounded-2xl border border-line bg-surface p-5">
      <h3 id="interview-evidence-heading" className="text-sm font-semibold text-text">{t("Evidence from this answer")}</h3>
      {status !== "proposed" || evidence.length === 0 ? (
        <p className="mt-1 text-xs leading-5 text-muted">{t(STATUS_LINE[status === "proposed" ? "not_eligible" : status])}</p>
      ) : (
        <>
          <p className="mt-1 text-xs leading-5 text-muted">
            {t("Tick each item you want to count toward your readiness. Nothing counts until you approve it.")}
          </p>
          <ul className="mt-4 space-y-3">
            {evidence.map((item) => {
              const checked = approvedIds.has(item.id);
              return (
                <li key={item.id}>
                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors motion-reduce:transition-none ${checked ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-raised hover:border-accent/30"}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => onToggle(item, event.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 accent-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <TrustBadge level={item.trustLevel} size="xs" />
                        <span className="text-xs font-medium text-muted">{checked ? t("Approved") : t("Not approved yet")}</span>
                      </span>
                      <span dir="auto" className="mt-2 block break-words text-sm font-medium text-text">{item.claim}</span>
                      <span dir="auto" className="mt-2 block break-words border-s-2 border-accent/40 ps-3 text-sm italic leading-6 text-text">
                        “{item.quote}”
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11px] leading-4 text-muted">
            {t("Approved items are kept in this browser tab and added to your evidence for the readiness report.")}
          </p>
          {storageError && (
            <p role="alert" className="mt-2 text-xs text-warn">
              {t("This browser blocked storage, so your approval could not be kept.")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
