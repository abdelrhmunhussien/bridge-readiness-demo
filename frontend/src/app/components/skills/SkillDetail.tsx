"use client";

// One skill, opened from a track: the evidence that backs it (claim, source, trust, as
// stored), how many checked postings ask for it (counts as returned by /api/skills/map),
// and what to do next. Links go to /proof, where "How to move this up" lives per claim.

import { ArrowUpRight, FileSearch, Quote } from "lucide-react";
import Link from "next/link";

import type { ProfileSkill, SkillStep, SkillsMapSkill } from "../../../lib/api/skills";
import type { EvidenceItem } from "../../../lib/contract";
import TrustBadge from "../bridge/TrustBadge";
import { fill } from "../bridge/flow";
import { SOURCE_LABELS, cx } from "../bridge/system";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { FOCUS, LevelMark } from "./ui";

const LINK = cx("inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-accent underline-offset-4 hover:underline", FOCUS);

/** "Asked for in 7 of 12 checked postings", with the market-source wording from `marketEvidence`. */
export function PostingsLine({ checked, total, kind, stale }: {
  checked: number;
  total: number;
  kind?: SkillsMapSkill["marketEvidence"];
  /** `stale` (map) or `sourceStale` (plan step); shown only next to the market-source wording. */
  stale?: boolean;
}) {
  const t = useT();
  const postings = fill(t("Asked for in {checked} of {total} checked postings"), { checked, total });
  const older = stale ? (
    <span className="ms-1.5 inline-flex rounded border border-line px-1 text-[11px] text-muted">{t("Older source")}</span>
  ) : null;
  if (kind === "market_sources") return <>{t("Listed in recorded market sources")}{older}</>;
  if (kind === "both") return <>{`${postings} · ${t("Also listed in recorded market sources")}`}{older}</>;
  return <>{postings}</>;
}

/** Claims from a CV or a manual entry have their own card on /proof with "How to move this up". */
function proofHref(item: EvidenceItem): string {
  return item.sourceType === "cv" || item.sourceType === "manual" ? `/proof#claim-${encodeURIComponent(item.id)}` : "/proof";
}

export default function SkillDetail({
  id,
  label,
  skill,
  market,
  evidenceById,
  planStep,
}: {
  id: string;
  label: string;
  skill: ProfileSkill;
  market: SkillsMapSkill | undefined;
  evidenceById: ReadonlyMap<string, EvidenceItem>;
  planStep: SkillStep | undefined;
}) {
  const t = useT();
  const have = skill.status === "have";
  const backing = skill.evidenceIds.map((evidenceId) => ({ evidenceId, item: evidenceById.get(evidenceId) }));
  const claimLink = backing.find((b) => b.item && (b.item.sourceType === "cv" || b.item.sourceType === "manual"))?.item;

  return (
    <article id={id} aria-labelledby={`${id}-title`} tabIndex={-1} className={cx("animate-rise rounded-2xl border border-accent/30 bg-accent/[0.05] p-4 sm:p-5", FOCUS)}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 id={`${id}-title`} dir="auto" className="min-w-0 break-words text-lg font-semibold text-text">{label}</h4>
        {have ? (
          <TrustBadge level={skill.bestTrustLevel} size="xs" />
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-raised/50 px-2 py-0.5 text-[11px] font-medium text-muted">
            <LevelMark status="missing" level={null} className="h-3 w-3" /> <span aria-hidden><T>Missing</T></span>
          </span>
        )}
        {skill.core && (
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted"><T>Needed for everyone</T></span>
        )}
      </div>

      {market && (
        <p className="mt-2 flex items-start gap-1.5 text-sm text-muted">
          <FileSearch aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span><PostingsLine checked={market.checkedPostings} total={market.totalCheckedPostings} kind={market.marketEvidence} stale={market.stale} /></span>
        </p>
      )}

      <h5 className="mt-4 text-sm font-semibold text-text"><T>Evidence behind it</T></h5>
      {backing.length === 0 ? (
        <p className="mt-1 text-sm text-muted"><T>No approved evidence backs this skill yet.</T></p>
      ) : (
        <ul className="mt-2 space-y-2">
          {backing.map(({ evidenceId, item }) => (
            <li key={evidenceId} className="rounded-xl border border-line bg-surface p-3">
              {item ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p dir="auto" className="min-w-0 break-words text-sm font-medium text-text">{item.claim}</p>
                    <TrustBadge level={item.trustLevel} size="xs" />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    <T>{SOURCE_LABELS[item.sourceType] ?? item.sourceType}</T>
                    {item.sourceRef ? <> · <span dir="auto" className="break-all">{item.sourceRef}</span></> : null}
                  </p>
                  {item.quote && (
                    <p dir="auto" className="mt-2 flex gap-1.5 break-words text-xs text-muted">
                      <Quote aria-hidden className="mt-0.5 h-3 w-3 shrink-0" /> <span>{item.quote}</span>
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">
                  {t("Evidence item")} <span dir="auto" className="break-all font-mono text-xs">{evidenceId}</span> · <T>not in this browser tab</T>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {planStep && (
        <div className="mt-4 rounded-xl border border-line bg-surface p-3 text-sm">
          <p className="font-semibold text-text"><T>From your market plan</T></p>
          <p dir="auto" className="mt-1 text-muted">{planStep.why}</p>
          <p dir="auto" className="mt-1 text-text"><span className="font-medium"><T>What would prove it</T>:</span> {planStep.proofArtifact}</p>
        </div>
      )}

      <h5 className="mt-4 text-sm font-semibold text-text"><T>Next actions</T></h5>
      <ul className="mt-1 flex flex-col items-start">
        {have ? (
          <li>
            <Link href={claimLink ? proofHref(claimLink) : "/proof"} className={LINK}>
              <T>How to move this up</T> <ArrowUpRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
            </Link>
          </li>
        ) : (
          <>
            <li>
              <Link href="/?resume=1&step=evidence&source=github" className={LINK}>
                <T>Add evidence from GitHub</T> <ArrowUpRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
              </Link>
            </li>
            <li>
              <Link href="/proof" className={LINK}>
                <T>See how evidence moves up the trust ladder</T> <ArrowUpRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
              </Link>
            </li>
          </>
        )}
      </ul>
    </article>
  );
}
