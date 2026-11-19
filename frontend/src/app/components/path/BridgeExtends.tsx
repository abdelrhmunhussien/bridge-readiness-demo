"use client";

// "Where your bridge extends": POST /api/progression for the analysed role. Other
// checked roles with the criteria your evidence carries to; every readiness there is
// an estimate (basis "carried"), shown as such. Order and numbers as returned.

import Link from "next/link";
import { ArrowRight, Briefcase } from "lucide-react";

import { writeFlow } from "../../../lib/flowStore";
import { GOAL_META } from "../bridge/FitMeter";
import RoleProvenance, { EmployerName } from "../bridge/RoleProvenance";
import TrustBadge from "../bridge/TrustBadge";
import { ApiErrorNote, BasisScore, CARRIED_NOTE, RoleTypeLabel, fill } from "../bridge/flow";
import { StateChip, cx } from "../bridge/system";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { SectionHeading } from "./ui";
import type { Loadable, Progression } from "./usePathData";

type Role = Progression["roles"][number];

/** Where "Analyse this role" goes: the home flow, which analyses the role saved as `pendingRoleId`. */
export const ANALYSE_HREF = "/?resume=1";

/** Saves `roleId` as the flow's pending role; call it right before navigating to ANALYSE_HREF. */
export function pickForAnalysis(roleId: string) {
  writeFlow({ pendingRoleId: roleId });
}

function RoleRow({ role }: { role: Role }) {
  const t = useT();
  const goal = GOAL_META[role.goalAlignment];
  return (
    <li className="flex flex-col rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <EmployerName employer={role.employer} company={role.company} size={20} />
        <span className={cx("inline-flex items-center gap-1 text-xs", role.type === "experienced_job" && "font-semibold text-text")}>
          <Briefcase aria-hidden className="h-3.5 w-3.5" /> <RoleTypeLabel type={role.type} />
        </span>
      </div>
      <h3 dir="auto" className="mt-2 break-words text-base font-semibold leading-snug text-text">{role.title}</h3>
      <div className="mt-1.5"><RoleProvenance role={role} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <BasisScore label="Readiness" score={role.readiness} />
        {role.goalAlignment !== "no_target" && <StateChip icon={goal.icon} label={goal.label} tone={goal.tone} size="xs" />}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{t(CARRIED_NOTE)}</p>
      {role.carriedCriteria.length > 0 ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-text"><T>Your bridge extends to</T></p>
          <ul className="mt-1.5 space-y-1.5">
            {role.carriedCriteria.map((c) => (
              <li key={c.criterionId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-raised px-2.5 py-1.5">
                <span className="min-w-0">
                  <span dir="auto" className="block break-words text-xs text-text">{c.label}</span>
                  <span dir="auto" className="block break-words font-mono text-[11px] text-muted">{c.sharedSkills.join(" · ")}</span>
                </span>
                <TrustBadge level={c.bestTrustLevel} size="xs" />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted"><T>None of your linked evidence carries to this role yet.</T></p>
      )}
      {role.topGap && (
        <p className="mt-3 text-xs text-muted">
          {t("Biggest gap there")}: <span dir="auto" className="text-text">{role.topGap.label}</span>
        </p>
      )}
      <Link
        href={ANALYSE_HREF}
        onClick={() => pickForAnalysis(role.roleId)}
        aria-label={fill(t("Analyse {title}"), { title: role.title })}
        className="mt-auto inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg pt-3 text-sm font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <T>Analyse this role</T> <ArrowRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
      </Link>
    </li>
  );
}

export default function BridgeExtends({ state, onRetry }: { state: Loadable<Progression>; onRetry: () => void }) {
  return (
    <section aria-labelledby="path-extends-heading">
      <SectionHeading id="path-extends-heading" step={4} title="Where your bridge extends">
        <T>Other checked roles that share skills with the evidence linked in your report.</T>
      </SectionHeading>
      <div className="mt-4">
        {state.status === "loading" && (
          <div aria-busy="true" className="grid gap-3 md:grid-cols-2">
            <span className="sr-only" role="status"><T>Loading…</T></span>
            <div className="skeleton h-48 rounded-2xl" />
            <div className="skeleton h-48 rounded-2xl" />
          </div>
        )}
        {state.status === "error" && <ApiErrorNote error={state.error} onRetry={onRetry} />}
        {state.status === "ready" && (
          <>
            <p className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
              <span className="font-medium text-text"><T>Note from BRIDGE&apos;s rules</T>:</span>{" "}
              <span dir="auto">{state.data.note}</span>
            </p>
            {state.data.roles.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-line p-5 text-sm text-muted">
                <T>No other checked role is listed right now.</T>
              </p>
            ) : (
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {state.data.roles.map((role) => <RoleRow key={role.roleId} role={role} />)}
              </ul>
            )}
            <p dir="ltr" className="mt-3 break-words text-start font-mono text-[11px] text-muted">
              {state.data.rule} · {state.data.readinessRule} · {state.data.sortedBy}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
