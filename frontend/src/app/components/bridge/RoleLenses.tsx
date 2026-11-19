"use client";

// Two lenses on the checked roles (opportunities-v1): "Fits you now" and
// "Moves you toward your target". Order, numbers and their basis come from the API.

import { Compass, Info, Target } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { getOpportunities, postOpportunities, type ApiError, type Schemas } from "../../../lib/api/client";
import type { CriterionLink, EvidenceItem } from "../../../lib/contract";
import { GOAL_META } from "./FitMeter";
import { RoleCard, RoleListSkeleton } from "./RoleList";
import { ApiErrorNote, BasisScore, CARRIED_NOTE, fill, safeCall, toApiEvidence, toApiLinks, type ApiRole } from "./flow";
import { StateChip } from "./system";
import { useT } from "../brand/i18n";
import T from "../brand/T";

type Entry = Schemas["OpportunityEntry"];
type Lens = "now" | "goal";
type LensState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; entries: Entry[]; sortedBy: string }
  | { status: "error"; error: ApiError };

export type CurrentAnalysis = { roleId: string; evidence: EvidenceItem[]; links: readonly CriterionLink[] };

function useLens(lens: Lens, current: CurrentAnalysis | null, targetRoleId: string | null): [LensState, () => void] {
  const [state, setState] = useState<LensState>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  const enabled = lens === "now" ? current !== null : targetRoleId !== null;

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    (async () => {
      setState({ status: "loading" });
      const options = { signal: ctrl.signal };
      const result = await safeCall(() =>
        current
          ? postOpportunities(
              {
                lens,
                currentRoleId: current.roleId,
                evidence: toApiEvidence(current.evidence),
                links: toApiLinks(current.links),
                targetRoleId,
              },
              options,
            )
          : getOpportunities({ lens: "goal", targetRoleId }, options),
      );
      if (!result) return;
      if (result.error) setState({ status: "error", error: result.error });
      else setState({ status: "ready", entries: result.data.roles, sortedBy: result.data.sortedBy });
    })();
    return () => ctrl.abort();
  }, [enabled, lens, current, targetRoleId, attempt]);

  return [enabled ? state : { status: "idle" }, () => setAttempt((n) => n + 1)];
}

function EntryExtra({ entry }: { entry: Entry }) {
  const t = useT();
  const goal = GOAL_META[entry.goalAlignment];
  const carried = entry.fit?.basis === "carried" || entry.readiness?.basis === "carried";
  return (
    <div className="space-y-2">
      {(entry.fit || entry.readiness) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <BasisScore label="Fit" score={entry.fit} />
          <BasisScore label="Readiness" score={entry.readiness} />
        </div>
      )}
      {carried && <p className="text-[11px] leading-relaxed text-muted">{t(CARRIED_NOTE)}</p>}
      {entry.goalAlignment !== "no_target" && <StateChip icon={goal.icon} label={goal.label} tone={goal.tone} size="xs" />}
      {entry.sharedSkills.length > 0 && (
        <p className="text-[11px] text-muted">
          {t("Skills shared with your target")}: <span dir="auto" className="text-text">{entry.sharedSkills.join(", ")}</span>
        </p>
      )}
    </div>
  );
}

function EntryBadge({ entry }: { entry: Entry }) {
  if (entry.isCurrent) return <span className="rounded-full border border-accent/40 px-2 py-0.5 text-[11px] font-medium text-accent"><T>Your analysed role</T></span>;
  if (entry.isTarget) return <span className="rounded-full border border-accent/40 px-2 py-0.5 text-[11px] font-medium text-accent"><T>Your target</T></span>;
  return null;
}

function LensBody({
  state,
  onRetry,
  onPick,
  idle,
  empty,
}: {
  state: LensState;
  onRetry: () => void;
  onPick: (role: ApiRole) => void;
  idle: string;
  empty: string;
}) {
  if (state.status === "idle") return <p className="rounded-2xl border border-dashed border-line p-5 text-sm text-muted"><T>{idle}</T></p>;
  if (state.status === "loading") return <RoleListSkeleton />;
  if (state.status === "error") return <ApiErrorNote error={state.error} onRetry={onRetry} />;
  if (state.entries.length === 0) return <p className="rounded-2xl border border-dashed border-line p-5 text-sm text-muted"><T>{empty}</T></p>;
  return (
    <>
      <ul className="grid gap-3 md:grid-cols-2">
        {state.entries.map((entry) => (
          <li key={entry.role.roleId}>
            <RoleCard
              role={entry.role}
              onPick={onPick}
              badge={<EntryBadge entry={entry} />}
              highlighted={entry.isCurrent || entry.isTarget}
              extra={<EntryExtra entry={entry} />}
            />
          </li>
        ))}
      </ul>
      <p dir="auto" className="mt-2 font-mono text-[11px] text-muted">{state.sortedBy}</p>
    </>
  );
}

export default function RoleLenses({
  roles,
  current,
  targetRoleId,
  onTargetChange,
  onPick,
}: {
  roles: ApiRole[];
  current: CurrentAnalysis | null;
  targetRoleId: string | null;
  onTargetChange: (roleId: string | null) => void;
  onPick: (role: ApiRole) => void;
}) {
  const t = useT();
  const pickerId = useId();
  const [now, retryNow] = useLens("now", current, targetRoleId);
  const [goal, retryGoal] = useLens("goal", current, targetRoleId);
  const currentTitle = current ? roles.find((r) => r.roleId === current.roleId)?.title : undefined;

  return (
    <div className="space-y-10">
      <section aria-labelledby="lens-now-heading">
        <h2 id="lens-now-heading" className="flex items-center gap-2 text-xl font-semibold text-text">
          <Compass aria-hidden className="h-5 w-5 text-accent" /> <T>Fits you now</T>
        </h2>
        <p className="mt-1 text-sm text-muted">
          {currentTitle
            ? fill(t("Internships and entry-level roles your evidence already reaches, starting from your report for {title}."), { title: currentTitle })
            : t("Internships and entry-level roles your evidence already reaches. Experienced roles are never listed here.")}
        </p>
        <div className="mt-4">
          <LensBody
            state={now}
            onRetry={retryNow}
            onPick={onPick}
            idle="Open one role below first. This list starts from the evidence BRIDGE linked in that report."
            empty="No checked role fits your evidence yet. Add a source or approve more claims, then open a role again."
          />
        </div>
      </section>

      <section aria-labelledby="lens-goal-heading">
        <h2 id="lens-goal-heading" className="flex items-center gap-2 text-xl font-semibold text-text">
          <Target aria-hidden className="h-5 w-5 text-accent" /> <T>Moves you toward your target</T>
        </h2>
        <p className="mt-1 text-sm text-muted"><T>Pick the role you want to reach. Roles that share its skills are listed, including experienced roles.</T></p>
        <div className="mt-3 max-w-md">
          <label htmlFor={pickerId} className="mb-1.5 block text-sm font-medium text-text"><T>Target role</T></label>
          <select
            id={pickerId}
            dir="auto"
            value={targetRoleId ?? ""}
            onChange={(e) => onTargetChange(e.target.value || null)}
            className="block min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <option value="">{t("Choose a target role")}</option>
            {roles.map((role) => (
              <option key={role.roleId} value={role.roleId}>
                {`${role.title} · ${role.employer?.name ?? role.company}${role.type === "experienced_job" ? ` (${t("Experienced role")})` : ""}`}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-4">
          <LensBody
            state={goal}
            onRetry={retryGoal}
            onPick={onPick}
            idle="Choose a target role to see the checked roles that move you toward it."
            empty="No checked role shares skills with this target yet."
          />
        </div>
        {!current && targetRoleId && (
          <p className="mt-3 flex gap-2 text-xs text-muted">
            <Info aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <T>Fit and readiness appear here after you open one role and BRIDGE links your evidence to it.</T>
          </p>
        )}
      </section>
    </div>
  );
}
