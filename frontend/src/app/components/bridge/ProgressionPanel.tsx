"use client";

// "Your bridge extends": POST /api/progression for the role in the report. Other
// checked roles with the criteria your verified evidence carries to, each readiness
// labelled as an estimate (basis "carried"). Everything shown is as returned.

import { ArrowRight, Briefcase, Waypoints } from "lucide-react";
import { useEffect, useState } from "react";

import { progression, type ApiError, type Schemas } from "../../../lib/api/client";
import type { CriterionLink, EvidenceItem } from "../../../lib/contract";
import { GOAL_META } from "./FitMeter";
import RoleProvenance, { EmployerName } from "./RoleProvenance";
import TrustBadge from "./TrustBadge";
import { ApiErrorNote, BasisScore, RoleTypeLabel, fill, safeCall, toApiEvidence, toApiLinks } from "./flow";
import { StateChip, cx } from "./system";
import { useT } from "../brand/i18n";
import T from "../brand/T";

type Progression = Schemas["ProgressionResponse"];
type ProgressionRole = Schemas["ProgressionRole"];

type State = { status: "loading" } | { status: "ready"; data: Progression } | { status: "error"; error: ApiError };

function ProgressionCard({ role, onOpen }: { role: ProgressionRole; onOpen?: (roleId: string) => void }) {
  const t = useT();
  const goal = GOAL_META[role.goalAlignment];
  return (
    <li className="flex flex-col rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <EmployerName employer={role.employer} company={role.company} size={20} />
        <span className={cx("inline-flex items-center gap-1 text-xs", role.type === "experienced_job" && "font-semibold text-text")}>
          <Briefcase aria-hidden className="h-3.5 w-3.5" /> <RoleTypeLabel type={role.type} />
        </span>
      </div>
      <h4 dir="auto" className="mt-2 break-words text-sm font-semibold text-text">{role.title}</h4>
      <div className="mt-1.5"><RoleProvenance role={role} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <BasisScore label="Readiness" score={role.readiness} />
        {role.goalAlignment !== "no_target" && <StateChip icon={goal.icon} label={goal.label} tone={goal.tone} size="xs" />}
      </div>
      {role.carriedCriteria.length > 0 ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-text"><T>Your bridge extends to</T></p>
          <ul className="mt-1.5 space-y-1.5">
            {role.carriedCriteria.map((c) => (
              <li key={c.criterionId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-raised px-2.5 py-1.5">
                <span className="min-w-0">
                  <span dir="auto" className="block break-words text-xs text-text">{c.label}</span>
                  <span dir="auto" className="block font-mono text-[11px] text-muted">{c.sharedSkills.join(" · ")}</span>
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
      {onOpen && (
        <button
          type="button"
          onClick={() => onOpen(role.roleId)}
          aria-label={fill(t("See my readiness for {title}"), { title: role.title })}
          className="group mt-auto inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg pt-3 text-xs font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <T>Analyse this role</T> <ArrowRight aria-hidden className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}

export default function ProgressionPanel({
  roleId,
  evidence,
  links,
  targetRoleId,
  onOpenRole,
}: {
  roleId: string;
  evidence: EvidenceItem[];
  links: readonly CriterionLink[];
  targetRoleId: string | null;
  onOpenRole?: (roleId: string) => void;
}) {
  const t = useT();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      const result = await safeCall(() =>
        progression(
          { currentRoleId: roleId, evidence: toApiEvidence(evidence), links: toApiLinks(links), targetRoleId },
          { signal: ctrl.signal },
        ),
      );
      if (!result) return;
      setState(result.error ? { status: "error", error: result.error } : { status: "ready", data: result.data });
    })();
    return () => ctrl.abort();
  }, [roleId, evidence, links, targetRoleId, attempt]);

  return (
    <section aria-labelledby="progression-heading" className="rounded-2xl border border-line bg-surface/50 p-4 sm:p-6">
      <h2 id="progression-heading" className="flex items-center gap-2 text-xl font-semibold text-text">
        <Waypoints aria-hidden className="h-5 w-5 text-accent" /> <T>Where your bridge extends</T>
      </h2>
      <p className="mt-1 text-sm text-muted">
        <T>Other checked roles that share skills with the evidence linked in this report.</T>
      </p>

      {state.status === "loading" && (
        <div aria-busy="true" className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="skeleton h-40 rounded-2xl" />
          <div className="skeleton h-40 rounded-2xl" />
        </div>
      )}
      {state.status === "error" && (
        <ApiErrorNote
          error={state.error}
          onRetry={() => {
            setState({ status: "loading" });
            setAttempt((n) => n + 1);
          }}
          className="mt-4"
        />
      )}
      {state.status === "ready" && (
        <>
          <p className="mt-3 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
            <span className="font-medium text-text"><T>Note from BRIDGE&apos;s rules</T>:</span>{" "}
            <span dir="auto">{state.data.note}</span>
          </p>
          <p className="mt-3 text-sm text-muted">
            {fill(t("Analysed readiness for this role: {score}"), { score: state.data.current.readiness.score })}
          </p>
          {state.data.roles.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-line p-5 text-sm text-muted">
              <T>No other checked role is listed right now.</T>
            </p>
          ) : (
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {state.data.roles.map((role) => (
                <ProgressionCard key={role.roleId} role={role} onOpen={onOpenRole} />
              ))}
            </ul>
          )}
          <p className="mt-3 font-mono text-[11px] text-muted">
            {state.data.rule} · {state.data.readinessRule} · {state.data.sortedBy}
          </p>
        </>
      )}
    </section>
  );
}
