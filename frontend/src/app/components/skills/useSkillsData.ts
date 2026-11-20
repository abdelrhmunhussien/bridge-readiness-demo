"use client";

// Data for /skills and the market plan panel on /path. Every status, count, order and
// wording comes from the API as returned (lib/api/skills.ts); nothing is computed here.

import { useEffect, useMemo, useState } from "react";

import type { ApiError } from "../../../lib/api/client";
import {
  getSkillsMap,
  isSkillsMock,
  marketPlan,
  mockEvidence,
  skillsProfile,
  type MarketPlanResponse,
  type SkillsMapResponse,
  type SkillsProfileResponse,
} from "../../../lib/api/skills";
import type { EvidenceItem } from "../../../lib/contract";
import { useFlow, writeFlow } from "../../../lib/flowStore";
import { safeCall } from "../bridge/flow";
import { requestKey } from "../path/usePathData";

export type Loadable<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; error: ApiError };

/**
 * The evidence the skill screens send: the approved items as the flow sends them to the
 * API (`useFlow().approved`), exactly as stored. `all` also holds unapproved flow items,
 * only to show an item's claim and source next to its id. In dev `?mock=1` the synthetic
 * fixture's evidence replaces both.
 */
export function useSkillsEvidence(): {
  ready: boolean;
  mock: boolean;
  approved: EvidenceItem[];
  all: EvidenceItem[];
  roleId: string | null;
} {
  const { flow, approved, elsewhere, ready } = useFlow();
  const [mock, setMock] = useState<EvidenceItem[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void mockEvidence().then((items) => { if (live) setMock(items); });
    return () => { live = false; };
  }, []);
  const all = useMemo(() => [...(flow?.evidence ?? []), ...elsewhere], [flow, elsewhere]);
  const analysed = flow?.analysis && "role" in flow.analysis && flow.analysis.role?.roleId ? flow.analysis.role.roleId : null;
  if (mock) return { ready: true, mock: true, approved: mock, all: mock, roleId: null };
  return { ready: ready && mock !== undefined, mock: false, approved, all, roleId: analysed };
}

const NO_IDS: string[] = [];

/**
 * Skills the student added to the market plan ("Add to your plan"). Kept in the flow store
 * (`chosenSkillIds`); in dev `?mock=1` they stay in this page's memory only.
 * `blocked` is true when the browser refused to save the change.
 */
export function useChosenSkills(mock: boolean): { chosen: string[]; toggle: (id: string) => void; blocked: boolean } {
  const { flow } = useFlow();
  const [local, setLocal] = useState<string[]>(NO_IDS);
  const [blocked, setBlocked] = useState(false);
  const chosen = mock ? local : flow?.chosenSkillIds ?? NO_IDS;
  function toggle(id: string) {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    if (mock || isSkillsMock()) {
      setLocal(next);
      return;
    }
    setBlocked(!writeFlow({ chosenSkillIds: next }));
  }
  return { chosen, toggle, blocked };
}

export function useSkillsMap(): [Loadable<SkillsMapResponse>, () => void] {
  const [state, setState] = useState<Loadable<SkillsMapResponse>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      setState({ status: "loading" });
      const result = await safeCall(() => getSkillsMap({ signal: ctrl.signal }));
      if (!result) return;
      setState(result.error ? { status: "error", error: result.error } : { status: "ready", data: result.data });
    })();
    return () => ctrl.abort();
  }, [attempt]);
  return [state, () => setAttempt((n) => n + 1)];
}

export function useSkillsProfile(evidence: EvidenceItem[], enabled: boolean): [Loadable<SkillsProfileResponse>, () => void] {
  const [state, setState] = useState<Loadable<SkillsProfileResponse>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const bodyKey = requestKey({ evidence });
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const body = JSON.parse(bodyKey) as { evidence: EvidenceItem[] };
    (async () => {
      setState({ status: "loading" });
      const result = await safeCall(() => skillsProfile(body, { signal: ctrl.signal }));
      if (!result) return;
      setState(result.error ? { status: "error", error: result.error } : { status: "ready", data: result.data });
    })();
    return () => ctrl.abort();
  }, [bodyKey, enabled, attempt]);
  return [state, () => setAttempt((n) => n + 1)];
}

export function useMarketPlan(
  evidence: EvidenceItem[],
  targetCategoryId: string | null,
  targetRoleId: string | null,
  chosenSkillIds: string[],
  enabled: boolean,
): [Loadable<MarketPlanResponse>, () => void] {
  const [state, setState] = useState<Loadable<MarketPlanResponse>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const bodyKey = requestKey({
    evidence,
    ...(targetCategoryId ? { targetCategoryId } : {}),
    ...(targetRoleId ? { targetRoleId } : {}),
    ...(chosenSkillIds.length ? { chosenSkillIds } : {}),
  });
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const body = JSON.parse(bodyKey) as Parameters<typeof marketPlan>[0];
    (async () => {
      setState({ status: "loading" });
      const result = await safeCall(() => marketPlan(body, { signal: ctrl.signal }));
      if (!result) return;
      setState(result.error ? { status: "error", error: result.error } : { status: "ready", data: result.data });
    })();
    return () => ctrl.abort();
  }, [bodyKey, enabled, attempt]);
  return [state, () => setAttempt((n) => n + 1)];
}
