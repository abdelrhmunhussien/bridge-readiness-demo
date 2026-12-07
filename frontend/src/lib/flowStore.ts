"use client";

import { useMemo, useSyncExternalStore } from "react";

import {
  APPROVED_EVIDENCE_EVENT,
  APPROVED_EVIDENCE_KEY,
  approvedEvidenceSnapshot,
  parseApprovedEvidence,
} from "./approvedEvidence";
import {
  ROLE_FAMILIES,
  type AnalyzeResponse,
  type CandidateProfile,
  type CriterionLink,
  type EvidenceItem,
  type RoleFamily,
  type ScoreResponse,
} from "./contract";

/**
 * The student flow's current state, kept in this browser tab so other pages
 * (/proof, /path) can use it and the flow can restore it when the user comes back.
 *
 * Storage: sessionStorage, key `bridge.flow.v1`, value `FlowSnapshot` (JSON).
 * Only API results the flow already holds are stored: the signed evidence items
 * exactly as received (signatures untouched), the profile, the target family,
 * the report's signed links, the chosen role id and the last analysis.
 * Never stored: CV or LinkedIn text, file objects, transcripts, tokens.
 *
 * Evidence approved elsewhere (lib/approvedEvidence.ts) stays in its own key; it is
 * merged in on read by `useFlow()` (field `approved`), never copied into this one.
 *
 * A missing, unreadable, malformed or older-version value reads as `null`.
 */

export const FLOW_KEY = "bridge.flow.v1";
export const FLOW_EVENT = "bridge:flow";

export type FlowAnalysis = AnalyzeResponse | ScoreResponse;

export type FlowSnapshot = {
  version: 1;
  profile: CandidateProfile | null;
  /** undefined = not chosen yet; null = "Not sure yet". */
  targetFamily?: RoleFamily | null;
  /** The flow's own items (CV, LinkedIn, GitHub), approved or not, as the API signed them. */
  evidence: EvidenceItem[];
  links: CriterionLink[];
  roleId: string | null;
  /** The last /api/analyze (or /api/score) response, or null. */
  analysis: FlowAnalysis | null;
  /**
   * A role picked on another page (/path) for the home flow to analyse on its next
   * `/?resume=1`. Absent when nothing is pending; older snapshots simply lack it.
   */
  pendingRoleId?: string;
  /**
   * Skill ids the student added to their market plan on /skills or /path ("Add to your
   * plan" on a new-in-the-market or optional skill), sent as `chosenSkillIds` to
   * POST /api/progression/market-plan. Added without a version bump: absent when none.
   */
  chosenSkillIds?: string[];
  /**
   * The lane (a market category id) the student picked on /coach; sent as `targetCategoryId`
   * to POST /api/progression/market-plan there. Added without a version bump: absent when none.
   */
  coachLaneId?: string;
  /** ISO timestamp of the last write. */
  updatedAt: string;
};

export type FlowUpdate = Partial<Omit<FlowSnapshot, "version" | "updatedAt">>;

// --- validation -------------------------------------------------------------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isItem(value: unknown): value is EvidenceItem {
  if (!isObject(value)) return false;
  return typeof value.id === "string" && typeof value.claim === "string" && typeof value.signature === "string" &&
    typeof value.sourceType === "string" && typeof value.trustLevel === "string" &&
    typeof value.quote === "string" && typeof value.userApproved === "boolean";
}

function isLink(value: unknown): value is CriterionLink {
  if (!isObject(value)) return false;
  return typeof value.criterionId === "string" && typeof value.evidenceId === "string" &&
    typeof value.quote === "string" && typeof value.signature === "string";
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function isProfile(value: unknown): value is CandidateProfile {
  if (!isObject(value)) return false;
  return isNullableString(value.educationLevel) && isNullableString(value.major) &&
    isNullableString(value.location) && isNullableString(value.englishLevel) &&
    (value.graduationYear === null || typeof value.graduationYear === "number") &&
    (value.targetRoleFamily === null || isFamily(value.targetRoleFamily));
}

function isFamily(value: unknown): value is RoleFamily {
  return typeof value === "string" && (ROLE_FAMILIES as readonly string[]).includes(value);
}

function isAnalysis(value: unknown): value is FlowAnalysis {
  return isObject(value) && isObject(value.views);
}

/** The snapshot in `raw`, or null when it is missing, malformed or another version. */
export function parseFlow(raw: string | null): FlowSnapshot | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(value) || value.version !== 1) return null;
  if (value.profile !== null && !isProfile(value.profile)) return null;
  if (value.targetFamily !== undefined && value.targetFamily !== null && !isFamily(value.targetFamily)) return null;
  if (!Array.isArray(value.evidence) || !Array.isArray(value.links)) return null;
  if (!isNullableString(value.roleId) || typeof value.updatedAt !== "string") return null;
  if (value.analysis !== null && !isAnalysis(value.analysis)) return null;
  const pendingRoleId = typeof value.pendingRoleId === "string" && value.pendingRoleId ? value.pendingRoleId : undefined;
  const chosenSkillIds = Array.isArray(value.chosenSkillIds)
    ? value.chosenSkillIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [];
  const coachLaneId = typeof value.coachLaneId === "string" && value.coachLaneId ? value.coachLaneId : undefined;
  return {
    version: 1,
    profile: value.profile as CandidateProfile | null,
    targetFamily: value.targetFamily as RoleFamily | null | undefined,
    evidence: value.evidence.filter(isItem),
    links: value.links.filter(isLink),
    roleId: value.roleId as string | null,
    analysis: value.analysis as FlowAnalysis | null,
    ...(pendingRoleId ? { pendingRoleId } : {}),
    ...(chosenSkillIds.length ? { chosenSkillIds } : {}),
    ...(coachLaneId ? { coachLaneId } : {}),
    updatedAt: value.updatedAt,
  };
}

// --- read / write -------------------------------------------------------------

function rawFlow(): string | null {
  try {
    return window.sessionStorage.getItem(FLOW_KEY);
  } catch {
    return null;
  }
}

/** The stored snapshot, or null (nothing stored, bad value, storage blocked, server). */
export function readFlow(): FlowSnapshot | null {
  if (typeof window === "undefined") return null;
  return parseFlow(rawFlow());
}

function notify() {
  try {
    window.dispatchEvent(new Event(FLOW_EVENT));
  } catch {
    // no window (tests, server): nothing to notify
  }
}

/**
 * Merges `update` into the stored snapshot (or an empty one) and saves it.
 * Only the snapshot's own fields are written; anything else on `update` is dropped.
 * False when storage is blocked or full.
 */
export function writeFlow(update: FlowUpdate): boolean {
  if (typeof window === "undefined") return false;
  const current = readFlow();
  const pick = <K extends keyof FlowUpdate>(key: K, fallback: FlowSnapshot[K]): FlowSnapshot[K] =>
    (key in update ? update[key] : current ? current[key] : fallback) as FlowSnapshot[K];
  const next: FlowSnapshot = {
    version: 1,
    profile: pick("profile", null) ?? null,
    targetFamily: pick("targetFamily", undefined),
    evidence: pick("evidence", []) ?? [],
    links: pick("links", []) ?? [],
    roleId: pick("roleId", null) ?? null,
    analysis: pick("analysis", null) ?? null,
    updatedAt: new Date().toISOString(),
  };
  const pendingRoleId = pick("pendingRoleId", undefined);
  if (pendingRoleId) next.pendingRoleId = pendingRoleId;
  const chosenSkillIds = pick("chosenSkillIds", undefined);
  if (chosenSkillIds && chosenSkillIds.length) next.chosenSkillIds = [...chosenSkillIds];
  const coachLaneId = pick("coachLaneId", undefined);
  if (coachLaneId) next.coachLaneId = coachLaneId;
  try {
    window.sessionStorage.setItem(FLOW_KEY, JSON.stringify(next));
  } catch {
    return false;
  }
  notify();
  return true;
}

/** Removes the snapshot ("New CV"). Approved-elsewhere evidence is left alone. */
export function clearFlow(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(FLOW_KEY);
  } catch {
    return;
  }
  notify();
}

// --- merging approved evidence ------------------------------------------------

/** Flow evidence first, then items approved elsewhere (interview, reviews) whose id is not already in it. */
export function mergeApproved(
  flowApproved: readonly EvidenceItem[],
  flowIds: ReadonlySet<string>,
  stored: readonly EvidenceItem[],
): EvidenceItem[] {
  const seen = new Set(flowApproved.map((item) => item.id));
  const extra: EvidenceItem[] = [];
  for (const item of stored) {
    if (flowIds.has(item.id) || seen.has(item.id)) continue;
    seen.add(item.id);
    extra.push(item);
  }
  return [...flowApproved, ...extra];
}

// --- hook -------------------------------------------------------------------------

export type FlowState = {
  /** The stored snapshot, or null. */
  flow: FlowSnapshot | null;
  /** Approved flow items plus items approved elsewhere, merged by id (what the flow sends to the API). */
  approved: EvidenceItem[];
  /** Items approved elsewhere that are not in the flow. */
  elsewhere: EvidenceItem[];
  /** True once the flow holds at least one evidence item. */
  hasEvidence: boolean;
  /**
   * False on the server render and the hydration pass (browser storage not read yet),
   * true from the first client read on. Pages show a skeleton until then, not an empty state.
   */
  ready: boolean;
};

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === FLOW_KEY || event.key === APPROVED_EVIDENCE_KEY) listener();
  };
  window.addEventListener(FLOW_EVENT, listener);
  window.addEventListener(APPROVED_EVIDENCE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(FLOW_EVENT, listener);
    window.removeEventListener(APPROVED_EVIDENCE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

// Both raw strings joined: a primitive, so it is a stable snapshot for useSyncExternalStore.
const SEP = "\u0000";
function snapshot(): string {
  return `${rawFlow() ?? ""}${SEP}${approvedEvidenceSnapshot()}`;
}
// Never produced by snapshot() (which always contains SEP): marks "storage not read yet".
const SERVER_SNAPSHOT = "\u0001";
function serverSnapshot(): string {
  return SERVER_SNAPSHOT;
}

/**
 * The current flow for any client component. Re-renders on writes in this tab
 * (FLOW_EVENT, APPROVED_EVIDENCE_EVENT) and on `storage` events from other
 * windows sharing this sessionStorage. On the server and first paint: empty, with
 * `ready: false`.
 */
export function useFlow(): FlowState {
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  return useMemo(() => {
    if (raw === SERVER_SNAPSHOT) return { flow: null, approved: [], elsewhere: [], hasEvidence: false, ready: false };
    const cut = raw.indexOf(SEP);
    const flow = parseFlow(raw.slice(0, cut));
    const stored = parseApprovedEvidence(raw.slice(cut + 1)) as unknown as EvidenceItem[];
    const evidence = flow?.evidence ?? [];
    const flowIds = new Set(evidence.map((item) => item.id));
    return {
      flow,
      approved: mergeApproved(evidence.filter((item) => item.userApproved), flowIds, stored),
      elsewhere: stored.filter((item) => !flowIds.has(item.id)),
      hasEvidence: evidence.length > 0,
      ready: true,
    };
  }, [raw]);
}
