// Mirrors PROJECT_BRIEF.md "Learning tracks".
export type TrackResource = {
  title: string; provider: string; url: string; language: "en" | "ar";
  format: "video" | "article" | "course" | "docs" | "exercise"; free: boolean;
};
export type SubSkill = {
  id: string; titleEn: string; titleAr: string; level: "beginner" | "intermediate" | "advanced";
  project: { briefEn: string; briefAr: string; artifact: "repo" | "demo" | "write-up"; rubric: string[]; estimatedHours: number };
  resources: TrackResource[];
  checkpoints: Array<{ afterDays: number; checkEn: string; checkAr: string }>;
  mentorCheckpoint: boolean;
};
export type Track = {
  skill: string; titleEn: string; titleAr: string; whyEn: string; whyAr: string;
  checkedBy: string; checkedOn: string; subSkills: SubSkill[];
};
/** One bar in the 3D graph. height is 0..1; tone picks the colour. */
export type GraphBar = { id: string; label: string; height: number; tone: 0 | 1 | 2 | 3 | 4 };
