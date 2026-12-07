"use client";

// Evidence approved outside the CV flow (interview answers, reviewed projects), kept in
// this browser tab by lib/approvedEvidence.ts. Shown as returned, with its trust level;
// switching one off removes the approval, and it then stops counting.

import { useState } from "react";

import type { EvidenceItem } from "../../../lib/contract";
import { unapproveEvidence } from "../../../lib/approvedEvidence";
import { ApproveSwitch } from "./ClaimReview";
import TrustBadge from "./TrustBadge";
import { SOURCE_LABELS } from "./system";
import { useT } from "../brand/i18n";
import T from "../brand/T";

export default function ApprovedElsewhere({ items }: { items: EvidenceItem[] }) {
  const t = useT();
  const [blocked, setBlocked] = useState(false);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="approved-elsewhere-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h2 id="approved-elsewhere-heading" className="text-base font-semibold text-text">
        <T>Evidence from interview practice and reviews</T>
      </h2>
      <p className="mt-1 text-sm text-muted">
        <T>You approved these elsewhere in BRIDGE. They count toward your readiness while approved. Switch one off to stop it counting.</T>
      </p>
      <ul className="mt-4 space-y-2.5">
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-3 rounded-xl border border-accent/30 bg-surface p-3.5 sm:p-4">
            <div className="min-w-0 flex-1">
              <p dir="auto" className="break-words text-[15px] leading-snug text-text">{item.claim}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <TrustBadge level={item.trustLevel} size="xs" />
                <span className="text-[11px] text-muted"><T>{SOURCE_LABELS[item.sourceType]}</T></span>
              </div>
            </div>
            <ApproveSwitch
              checked
              onChange={(value) => {
                if (!value) setBlocked(!unapproveEvidence(item.id));
              }}
              label={t("Approved. Switch off to stop this counting.")}
            />
          </li>
        ))}
      </ul>
      {blocked && (
        <p role="alert" className="mt-2 text-xs text-warn">
          <T>This browser blocked storage, so your change could not be kept.</T>
        </p>
      )}
    </section>
  );
}
