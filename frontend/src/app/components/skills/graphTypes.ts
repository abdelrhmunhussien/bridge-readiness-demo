import type { TrustLevel } from "../../../lib/contract";

/** Graph view input (components/skills/SkillMapGraph.tsx). Labels, counts, order and levels are the API's. */
export type GraphSkill = { id: string; label: string; key: TrustLevel | "missing" };
export type GraphTrack = { id: string; label: string; have: number; total: number; skills: GraphSkill[] };
