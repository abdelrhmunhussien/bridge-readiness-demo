"use client";

/**
 * Skill tracks and the market-based plan: hand-written types and client calls for
 *   GET  /api/skills/map
 *   POST /api/skills/profile
 *   POST /api/progression/market-plan
 *
 * Kept apart from the generated schema.ts until the backend's openapi.json lands;
 * at merge these types are reconciled with (or replaced by) the generated ones.
 * Same behaviour as client.ts: same-origin `/api/*` only, Bearer token when signed in,
 * never throws for HTTP errors, `error.detail` is the API's own message.
 *
 * Evidence items go out exactly as stored (signatures untouched). The UI computes
 * nothing from these responses: statuses, counts, order and wording are the API's.
 *
 * Dev only: with `?mock=1` in the URL (and NODE_ENV !== "production") the calls
 * resolve from a synthetic fixture (`__fixtures__/skills.mock.json`). That branch is
 * compiled out of production builds.
 */

import type { EvidenceItem, TrustLevel } from "../contract";
import { getBrowserAccessToken } from "../supabase/browser";
import type { ApiError, ApiResult, CallOptions } from "./client";

// ---- Types (mirror the backend contract exactly) --------------------------------------

export type MarketEvidence = "postings" | "market_sources" | "both";

export type SkillsMapSource = {
  id: string;
  title: string;
  url: string | null;
  publisher: string;
  checkedOn: string;
};

export type SkillsMapSkill = {
  id: string;
  label: string;
  labelAr: string | null;
  core: boolean;
  checkedPostings: number;
  totalCheckedPostings: number;
  marketEvidence: MarketEvidence;
  /** True when the market source behind it is older; shown only for market-source skills. */
  stale: boolean;
  sourceIds: string[];
  addedOn: string | null;
  lastChangedOn: string | null;
};

export type SkillsMapCategory = {
  id: string;
  label: string;
  labelAr: string | null;
  summary: string;
  positions: Array<{ id: string; label: string }>;
  skills: SkillsMapSkill[];
};

export type SkillsMapResponse = {
  version: number;
  generatedOn: string;
  reviewStatus: string;
  affectsScoring: false;
  sources: SkillsMapSource[];
  coreSkillIds: string[];
  categories: SkillsMapCategory[];
};

export type SkillStatus = "have" | "missing";

export type ProfileSkill = {
  id: string;
  label: string;
  core: boolean;
  status: SkillStatus;
  bestTrustLevel: TrustLevel | null;
  evidenceIds: string[];
  checkedPostings: number;
  totalCheckedPostings: number;
};

export type ProfileTrack = {
  categoryId: string;
  label: string;
  labelAr: string | null;
  coverage: { have: number; total: number };
  skills: ProfileSkill[];
};

export type SkillsProfileRequest = { evidence: EvidenceItem[] };

export type SkillsProfileResponse = {
  tracks: ProfileTrack[];
  unmatchedEvidenceIds: string[];
  ruleVersion: string;
};

export type SkillStep = {
  id: string;
  label: string;
  status: SkillStatus;
  bestTrustLevel: TrustLevel | null;
  why: string;
  proofArtifact: string;
  checkedPostings: number;
  totalCheckedPostings: number;
  /** True on items of `groups.optional`. */
  optional: boolean;
  /** True when the market source behind it is older (coordinator, 2026-11-20). */
  sourceStale?: boolean;
};

/** A skill the market added recently (`groups.emerging`, newest first). */
export type EmergingSkillStep = SkillStep & {
  addedOn: string;
  source: { title: string; url: string | null; publisher: string };
};

export type MarketPlanRequest = {
  evidence: EvidenceItem[];
  targetCategoryId?: string | null;
  targetRoleId?: string | null;
  /** Emerging or optional skills the student added to the plan; `steps` then include them. */
  chosenSkillIds?: string[];
};

export type MarketPlanResponse = {
  dataVersion: string;
  ruleVersion: string;
  targetCategoryId: string | null;
  targetRoleId: string | null;
  groups: {
    everyone: SkillStep[];
    lane: SkillStep[];
    role: SkillStep[];
    emerging: EmergingSkillStep[];
    optional: SkillStep[];
    notNeeded: Array<{ id: string; label: string; reason: string }>;
  };
  /** How many optional skills exist; `groups.optional` is capped (12). */
  optionalTotal?: number;
  steps: SkillStep[];
  disclaimer: string;
  marketUpdatedOn: string;
  affectsScoring: false;
};

// ---- Request (same rules as client.ts) ------------------------------------------------

const NETWORK_ERROR = "Could not reach BRIDGE. Check your connection and try again.";
const UNREADABLE = "BRIDGE returned an unreadable response. Please try again.";
const GENERIC = "Something went wrong. Please try again.";

function detailOf(payload: unknown): string {
  if (typeof payload === "object" && payload !== null && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.length > 0 && detail.length <= 300) return detail;
  }
  return GENERIC;
}

async function request<T>(method: "GET" | "POST", path: string, json: unknown, options?: CallOptions): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = await getBrowserAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: string | undefined;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  let response: Response;
  try {
    response = await fetch(path, { method, headers, body, cache: "no-store", signal: options?.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { error: { status: 0, detail: NETWORK_ERROR } };
  }
  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const retry = Number(response.headers.get("retry-after") ?? "");
    const error: ApiError = { status: response.status, detail: detailOf(payload) };
    if (Number.isFinite(retry) && retry > 0) error.retryAfter = retry;
    return { error };
  }
  if (payload === undefined) return { error: { status: 502, detail: UNREADABLE } };
  return { data: payload as T };
}

// ---- Dev-only synthetic mock ----------------------------------------------------------

type MockKind = "map" | "profile" | "plan";

/** True only in development, in the browser, with `?mock=1` in the URL. */
export function isSkillsMock(): boolean {
  if (process.env.NODE_ENV !== "production") {
    if (typeof window === "undefined") return false;
    try {
      return new URLSearchParams(window.location.search).get("mock") === "1";
    } catch {
      return false;
    }
  }
  return false;
}

async function viaMock<T>(kind: MockKind, body: unknown, real: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  if (process.env.NODE_ENV !== "production") {
    if (isSkillsMock()) {
      const { mockSkillsResponse } = await import("./__fixtures__/skillsMock");
      return mockSkillsResponse(kind, body) as Promise<ApiResult<T>>;
    }
  }
  return real();
}

/** Synthetic evidence for `?mock=1` (dev only); null otherwise. */
export async function mockEvidence(): Promise<EvidenceItem[] | null> {
  if (process.env.NODE_ENV !== "production") {
    if (isSkillsMock()) {
      const { MOCK_EVIDENCE } = await import("./__fixtures__/skillsMock");
      return MOCK_EVIDENCE;
    }
  }
  return null;
}

// ---- Calls ---------------------------------------------------------------------------

/** GET /api/skills/map: the reviewed track and skill map with its market sources. Code only. */
export const getSkillsMap = (o?: CallOptions) =>
  viaMock<SkillsMapResponse>("map", undefined, () => request<SkillsMapResponse>("GET", "/api/skills/map", undefined, o));

/** POST /api/skills/profile `{ evidence }`: the student's skills grouped under tracks. Code only. */
export const skillsProfile = (body: SkillsProfileRequest, o?: CallOptions) =>
  viaMock<SkillsProfileResponse>("profile", body, () => request<SkillsProfileResponse>("POST", "/api/skills/profile", body, o));

/** POST /api/progression/market-plan `{ evidence, targetCategoryId?, targetRoleId? }`. Code only. */
export const marketPlan = (body: MarketPlanRequest, o?: CallOptions) =>
  viaMock<MarketPlanResponse>("plan", body, () => request<MarketPlanResponse>("POST", "/api/progression/market-plan", body, o));
