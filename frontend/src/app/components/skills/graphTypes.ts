/** Graph view input (components/skills/SkillTrackCanvas.tsx). Labels and counts are the API's. */
export type GraphSkill = { id: string; label: string; tone: 0 | 1 | 2 | 3 | 4 };
export type GraphTrack = { id: string; label: string; have: number; total: number; skills: GraphSkill[] };
