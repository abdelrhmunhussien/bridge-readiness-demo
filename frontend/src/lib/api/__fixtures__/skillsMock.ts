// SYNTHETIC, DEV-ONLY mock for the skill-track screens (`?mock=1`, NODE_ENV !== "production").
// Not real data: every label, count and source here is made up for local UI work and
// screenshots. lib/api/skills.ts imports this module only inside a NODE_ENV guard, so
// production builds never include it. The plan logic below exists only to give the mock
// varied responses; the real ordering and wording come from the backend.

import type { EvidenceItem } from "../../contract";
import type { ApiResult } from "../client";
import type { MarketPlanRequest, MarketPlanResponse, SkillStep, SkillsMapResponse, SkillsProfileResponse } from "../skills";
import fixture from "./skills.mock.json";

const MAP = fixture.map as unknown as SkillsMapResponse;
const PROFILE = fixture.profile as unknown as SkillsProfileResponse;
export const MOCK_EVIDENCE = fixture.evidence as unknown as EvidenceItem[];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function step(categoryId: string, skillId: string): SkillStep | null {
  const category = MAP.categories.find((c) => c.id === categoryId) ?? MAP.categories.find((c) => c.skills.some((s) => s.id === skillId));
  const skill = category?.skills.find((s) => s.id === skillId);
  const owned = PROFILE.tracks.flatMap((t) => t.skills).find((s) => s.id === skillId);
  if (!skill) return null;
  const have = owned?.status === "have";
  return {
    id: skill.id,
    label: skill.label,
    status: have ? "have" : "missing",
    bestTrustLevel: owned?.bestTrustLevel ?? null,
    why: have
      ? `SYNTHETIC: you have this at ${owned?.bestTrustLevel}; stronger evidence would help.`
      : `SYNTHETIC: asked for in ${skill.checkedPostings} of ${skill.totalCheckedPostings} checked postings.`,
    proofArtifact: `SYNTHETIC: a small public project that shows ${skill.label}.`,
    checkedPostings: skill.checkedPostings,
    totalCheckedPostings: skill.totalCheckedPostings,
    optional: false,
    sourceStale: skill.stale,
  };
}

function plan(body: MarketPlanRequest): MarketPlanResponse {
  const target = body.targetCategoryId && MAP.categories.some((c) => c.id === body.targetCategoryId) ? body.targetCategoryId : "software_engineering";
  const lane = MAP.categories.find((c) => c.id === target)!;
  const everyone = MAP.coreSkillIds.map((id) => step("core_human", id)).filter((s): s is SkillStep => !!s);
  const laneSteps = lane.skills.filter((s) => !s.core && s.id !== "ai_assisted_coding").map((s) => step(target, s.id)).filter((s): s is SkillStep => !!s);
  const role = body.targetRoleId ? laneSteps.slice(0, 2) : [];
  const notNeeded = MAP.categories
    .filter((c) => c.id !== target && c.id !== "core_human")
    .slice(0, 2)
    .flatMap((c) => c.skills.filter((s) => !s.core).slice(0, 2))
    .map((s) => ({ id: s.id, label: s.label, reason: "SYNTHETIC: not asked for in the checked postings for this lane." }));
  const emerging = [
    { id: "ai_assisted_coding", label: "AI-assisted coding", addedOn: "2026-11-10" },
    { id: "prompt_writing", label: "Prompt writing", addedOn: "2026-10-28" },
  ].map((e) => ({
    id: e.id, label: e.label, status: "missing" as const, bestTrustLevel: null, optional: false, sourceStale: e.id === "ai_assisted_coding",
    why: "SYNTHETIC: newly seen in the made-up posting set.",
    proofArtifact: `SYNTHETIC: a short write-up showing ${e.label}.`,
    checkedPostings: 2, totalCheckedPostings: 12, addedOn: e.addedOn,
    source: { title: "SYNTHETIC fixture: sample market report (not real)", url: "https://example.org/synthetic-market-report", publisher: "Synthetic fixture" },
  }));
  const optional = [
    { id: "typescript", label: "TypeScript" },
    { id: "figma_basics", label: "Figma basics" },
  ].map((o) => ({
    id: o.id, label: o.label, status: "missing" as const, bestTrustLevel: null, optional: true,
    why: "SYNTHETIC: sometimes asked for; useful but not required.",
    proofArtifact: `SYNTHETIC: a small project using ${o.label}.`,
    checkedPostings: 3, totalCheckedPostings: 12,
  }));
  const chosen = new Set(body.chosenSkillIds ?? []);
  const base = [...laneSteps, ...everyone].filter((s) => s.status === "missing" || s.bestTrustLevel === "claimed").slice(0, 5);
  const steps = [...base, ...[...emerging, ...optional].filter((s) => chosen.has(s.id)).map((s) => ({ ...s, why: `SYNTHETIC: you added this. ${s.why}` }))];
  return {
    dataVersion: "SYNTHETIC-MOCK-1",
    ruleVersion: "market-plan-v1",
    targetCategoryId: target,
    targetRoleId: body.targetRoleId ?? null,
    optionalTotal: 14,
    affectsScoring: false,
    groups: { everyone, lane: laneSteps, role, emerging, optional, notNeeded },
    steps,
    marketUpdatedOn: "2026-11-12",
    disclaimer: "SYNTHETIC mock data for local development. Based on made-up postings; not a hiring prediction.",
  };
}

export async function mockSkillsResponse(kind: "map" | "profile" | "plan", body: unknown): Promise<ApiResult<unknown>> {
  await wait(350);
  if (kind === "map") return { data: MAP };
  if (kind === "profile") return { data: PROFILE };
  return { data: plan((body ?? { evidence: [] }) as MarketPlanRequest) };
}
