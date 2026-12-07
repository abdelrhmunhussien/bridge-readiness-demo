"use client";

import { CircleCheck, CircleHelp, CircleX } from "lucide-react";

import type { Schemas } from "../../../lib/api/client";
import { useLang, useT } from "../brand/i18n";
import { StateChip } from "../bridge/system";
import { shortDate } from "./ui";

type Precheck = Schemas["PrecheckResponse"];
type Check = Schemas["PrecheckCheck"];

const CHECK_META: Record<Check["status"], { label: string; icon: typeof CircleCheck; tone: "emerald" | "rose" | "amber" }> = {
  pass: { label: "Pass", icon: CircleCheck, tone: "emerald" },
  fail: { label: "Fail", icon: CircleX, tone: "rose" },
  needs_human: { label: "Needs a person", icon: CircleHelp, tone: "amber" },
};

function isPrecheck(value: unknown): value is Precheck {
  if (typeof value !== "object" || value === null) return false;
  const data = value as Record<string, unknown>;
  return typeof data.repo === "string" && Array.isArray(data.checks) && typeof data.readyForMentor === "boolean";
}

/**
 * The automated pre-check as returned by /api/plan/precheck (or stored on a review
 * request). Always labelled "Automated pre-check, not a review": it never changes a
 * trust level, score, plan step or badge.
 */
export default function PrecheckResult({ data }: { data: unknown }) {
  const t = useT();
  const lang = useLang();
  if (!isPrecheck(data)) return null;
  return (
    <section aria-label={t("Automated pre-check, not a review")} className="rounded-xl border border-dashed border-line bg-raised/40 p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{t("Automated pre-check, not a review")}</p>
      <p dir="ltr" className="mt-1 break-all text-start text-sm font-medium text-text">{data.repo}</p>
      <ul className="mt-3 space-y-2">
        {data.checks.map((check) => {
          const meta = CHECK_META[check.status];
          return (
            <li key={check.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <StateChip icon={meta.icon} tone={meta.tone} label={meta.label} size="xs" />
                <span dir="auto" className="min-w-0 break-words text-text">{check.label}</span>
              </div>
              <p dir="auto" className="mt-0.5 break-words text-xs text-muted">{check.reason}</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">
        {data.readyForMentor ? t("Ready for a mentor to review.") : t("Not ready for a mentor yet. Fix the failed checks first.")}
        {" · "}{t("Checked on")} {shortDate(data.checkedAt, lang)} · <span className="font-mono">{data.ruleVersion}</span>
      </p>
      <p className="mt-1 text-xs text-muted">{t("A pass here raises nothing. Only a mentor's rubric review creates demonstrated evidence.")}</p>
    </section>
  );
}
