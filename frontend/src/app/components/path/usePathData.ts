"use client";

// Data for /path. Every number comes from the API as returned:
// - progression: POST /api/progression for the analysed role (carried estimates).
// - what-if: POST /api/score for the top gap, one call per trust level above its
//   current best (BRIDGE's own recalculation, no AI). The UI only chooses which
//   levels to ask about; it never computes a score.
// - plan: POST /api/plan for the top gap, plus GET /api/tracks for the checked content.

import { useEffect, useState } from "react";

import { getPlan, getTracks, progression, score, type ApiError, type Schemas } from "../../../lib/api/client";
import {
  TRUST_ORDER,
  type CandidateProfile,
  type CriterionLink,
  type CriterionResult,
  type EvidenceItem,
  type TrustLevel,
} from "../../../lib/contract";
import { safeCall, toApiEvidence, toApiLinks } from "../bridge/flow";

/**
 * A request body as a JSON string. Effects depend on it instead of array identity: every
 * flow-store write (it stamps updatedAt) rebuilds evidence, links and profile with the same
 * content, which used to send the same POST again. Retry still re-sends it.
 */
export function requestKey(body: object): string {
  return JSON.stringify(body);
}

export type Loadable<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; error: ApiError };

// --- progression ----------------------------------------------------------------

export type Progression = Schemas["ProgressionResponse"];

export function useProgression(
  roleId: string,
  evidence: EvidenceItem[],
  links: readonly CriterionLink[],
  targetRoleId: string | null,
): [Loadable<Progression>, () => void] {
  const [state, setState] = useState<Loadable<Progression>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // Keyed by content (see requestKey): a flow-store write rebuilds the arrays unchanged.
  const bodyKey = requestKey({
    currentRoleId: roleId, evidence: toApiEvidence(evidence), links: toApiLinks(links), targetRoleId,
  });

  useEffect(() => {
    const ctrl = new AbortController();
    const body = JSON.parse(bodyKey) as Parameters<typeof progression>[0];
    (async () => {
      setState({ status: "loading" });
      const result = await safeCall(() => progression(body, { signal: ctrl.signal }));
      if (!result) return;
      setState(result.error ? { status: "error", error: result.error } : { status: "ready", data: result.data });
    })();
    return () => ctrl.abort();
  }, [bodyKey, attempt]);

  return [state, () => setAttempt((n) => n + 1)];
}

// --- what-if for the top gap -----------------------------------------------------

/** The levels a what-if can assume, as in the report's what-if panel. */
const WHAT_IF_LEVELS: TrustLevel[] = ["supported", "verified", "demonstrated"];

/** Levels above the gap's current best: the ones a student could reach next. */
export function levelsAbove(current: TrustLevel | null): TrustLevel[] {
  const rank = current ? TRUST_ORDER.indexOf(current) : -1;
  return WHAT_IF_LEVELS.filter((level) => TRUST_ORDER.indexOf(level) > rank);
}

export type Scenario = { level: TrustLevel; result: Loadable<Schemas["ScoreResponse"]> };

export function useGapScenarios(
  roleId: string,
  profile: CandidateProfile,
  evidence: EvidenceItem[],
  links: readonly CriterionLink[],
  gap: CriterionResult | null,
): [Scenario[], () => void] {
  const levels = gap ? levelsAbove(gap.bestTrustLevel) : [];
  const levelKey = levels.join(",");
  const gapId = gap?.criterionId ?? null;
  const [results, setResults] = useState<Record<string, Loadable<Schemas["ScoreResponse"]>>>({});
  const [attempt, setAttempt] = useState(0);
  const baseKey = requestKey({
    roleId, profile: profile as Schemas["ScoreRequest"]["profile"], evidence: toApiEvidence(evidence),
    links: toApiLinks(links),
  });

  useEffect(() => {
    if (!gapId || !levelKey) return;
    const ctrl = new AbortController();
    const wanted = levelKey.split(",") as TrustLevel[];
    const base = JSON.parse(baseKey) as Omit<Schemas["ScoreRequest"], "whatIf">;
    (async () => {
      setResults({});
    })();
    for (const level of wanted) {
      (async () => {
        const result = await safeCall(() =>
          score({ ...base, whatIf: [{ criterionId: gapId, assumeTrustLevel: level }] }, { signal: ctrl.signal }),
        );
        if (!result) return;
        setResults((prev) => ({
          ...prev,
          [level]: result.error ? { status: "error", error: result.error } : { status: "ready", data: result.data },
        }));
      })();
    }
    return () => ctrl.abort();
  }, [baseKey, gapId, levelKey, attempt]);

  return [
    levels.map((level) => ({ level, result: results[level] ?? { status: "loading" } })),
    () => setAttempt((n) => n + 1),
  ];
}

// --- plan for the top gap -----------------------------------------------------------

export type GapPlan = { plans: Schemas["Plan"][]; tracks: Schemas["Track"][] };

export function useGapPlan(gap: CriterionResult | null, evidence: EvidenceItem[]): [Loadable<GapPlan> | null, () => void] {
  const skills = gap?.skills ?? [];
  const skillKey = skills.join(",");
  const gapId = gap?.criterionId ?? null;
  const best = gap?.bestTrustLevel ?? null;
  const [state, setState] = useState<Loadable<GapPlan>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const enabled = gapId !== null && skillKey !== "";
  const evidenceKey = requestKey(toApiEvidence(evidence));

  useEffect(() => {
    if (!gapId || !skillKey) return;
    const ctrl = new AbortController();
    const tags = skillKey.split(",");
    const apiEvidence = JSON.parse(evidenceKey) as ReturnType<typeof toApiEvidence>;
    (async () => {
      setState({ status: "loading" });
      const result = await safeCall(() =>
        Promise.all([
          getPlan(
            { criteria: [{ criterionId: gapId, skills: tags, bestTrustLevel: best }], evidence: apiEvidence },
            { signal: ctrl.signal },
          ),
          getTracks(tags, { signal: ctrl.signal }),
        ]),
      );
      if (!result) return;
      const [plan, tracks] = result;
      if (plan.error) return setState({ status: "error", error: plan.error });
      if (tracks.error) return setState({ status: "error", error: tracks.error });
      setState({ status: "ready", data: { plans: plan.data.plans, tracks: tracks.data.tracks } });
    })();
    return () => ctrl.abort();
  }, [gapId, skillKey, best, evidenceKey, attempt]);

  // No skill tags on the gap: there is nothing to ask /api/plan for.
  return [enabled ? state : null, () => setAttempt((n) => n + 1)];
}
