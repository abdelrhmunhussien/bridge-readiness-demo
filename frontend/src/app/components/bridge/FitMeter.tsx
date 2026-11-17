"use client";

import { Compass, Minus, Shuffle, Target, type LucideIcon } from "lucide-react";

import type { GoalAlignment } from "../../../lib/contract";
import { StateChip, type Tone } from "./system";

export const GOAL_META: Record<GoalAlignment, { label: string; icon: LucideIcon; tone: Tone }> = {
  toward_target: { label: "Moves you toward your target role", icon: Target, tone: "cyan" },
  adjacent: { label: "Adjacent to your target role", icon: Shuffle, tone: "sky" },
  off_path: { label: "Off your target path", icon: Compass, tone: "slate" },
  no_target: { label: "No target role chosen", icon: Minus, tone: "slate" },
};

/** Fit 0–100 from the server, plus the goal-alignment tag. */
export default function FitMeter({ score, goalAlignment }: { score: number; goalAlignment: GoalAlignment }) {
  const goal = GOAL_META[goalAlignment];
  const visualProgress = Math.max(0, Math.min(100, score));
  return (
    <div>
      <div className="flex items-baseline gap-2" role="img" aria-label={`Fit ${score} out of 100`}>
        <span aria-hidden className="text-5xl font-semibold tabular-nums tracking-tight text-text">{score}</span>
        <span aria-hidden className="text-sm text-muted">/ 100</span>
      </div>
      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out" style={{ width: `${visualProgress}%` }} />
      </div>
      <div className="mt-4">
        <StateChip icon={goal.icon} label={goal.label} tone={goal.tone} />
      </div>
    </div>
  );
}
