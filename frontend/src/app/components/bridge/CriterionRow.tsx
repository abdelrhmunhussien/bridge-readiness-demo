"use client";

import { ChevronDown, Quote } from "lucide-react";
import { useId, useState } from "react";

import type { CriterionLink, CriterionResult, EvidenceItem } from "../../../lib/contract";
import IssueBadgeButton from "../trust/IssueBadgeButton";
import { toApiEvidence, toApiLinks } from "./flow";
import Importance from "./Importance";
import TrustBadge from "./TrustBadge";
import { SOURCE_LABELS, STATUS_META, TONE_TEXT, cx } from "./system";
import T from "../brand/T";

export default function CriterionRow({
  criterion,
  maxWeight,
  evidenceById,
  highlighted = false,
  badge,
}: {
  criterion: CriterionResult;
  maxWeight: number;
  evidenceById: Map<string, EvidenceItem>;
  highlighted?: boolean;
  /** The report's signed inputs, for "Issue pilot badge" (the API decides eligibility). */
  badge?: { roleId: string; evidence: readonly EvidenceItem[]; links: readonly CriterionLink[] };
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const status = STATUS_META[criterion.status];
  const StatusIcon = status.icon;
  const linked = criterion.evidenceIds
    .map((id) => evidenceById.get(id))
    .filter((item): item is EvidenceItem => Boolean(item));
  const hasDetail = criterion.quotes.length > 0 || linked.length > 0;

  return (
    <li className={cx("rounded-xl border bg-surface transition-colors", highlighted ? "border-accent/50" : "border-line")}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-start gap-3 rounded-xl px-4 py-3.5 text-left hover:bg-text/[0.02]"
      >
        <StatusIcon aria-hidden className={cx("mt-0.5 h-5 w-5 shrink-0", TONE_TEXT[status.tone])} strokeWidth={2.25} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <p dir="auto" className="break-words text-[15px] font-medium leading-snug text-text">{criterion.label}</p>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span className={cx("text-xs font-semibold", TONE_TEXT[status.tone])}><T>{status.label}</T></span>
              <TrustBadge level={criterion.bestTrustLevel} size="xs" />
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <Importance weight={criterion.weight} maxWeight={maxWeight} />
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              {hasDetail ? (open ? <T>Hide evidence</T> : <T>Show evidence</T>) : <T>No linked evidence</T>}
              {hasDetail && <ChevronDown aria-hidden className={cx("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />}
            </span>
          </div>
        </div>
      </button>
      {badge && linked.length > 0 && (
        <div className="px-4 pb-3.5 sm:ps-12">
          <IssueBadgeButton
            roleId={badge.roleId}
            criterionId={criterion.criterionId}
            evidence={toApiEvidence(badge.evidence)}
            links={toApiLinks(badge.links)}
          />
        </div>
      )}
      <div id={panelId} hidden={!open} className="border-t border-line px-4 pb-4 pt-3 sm:pl-12">
          {hasDetail ? (
            <div className="space-y-3">
              {criterion.quotes.map((quote, index) => (
                <blockquote key={index} dir="auto" className="flex gap-2 rounded-lg bg-raised px-3 py-2.5 text-sm leading-relaxed text-text">
                  <Quote aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                  <span className="min-w-0 break-words">{quote}</span>
                </blockquote>
              ))}
              {linked.length > 0 && (
                <ul className="space-y-1.5">
                  {linked.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <TrustBadge level={item.trustLevel} size="xs" />
                      <span><T>Source</T>: <T>{SOURCE_LABELS[item.sourceType]}</T></span>
                      <span dir="auto" className="min-w-0 truncate text-muted">· {item.sourceRef}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted"><T>No approved evidence is linked to this criterion yet.</T></p>
          )}
      </div>
    </li>
  );
}
