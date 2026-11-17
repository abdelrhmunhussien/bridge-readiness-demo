"use client";

import { useCountUp } from "./useCountUp";

/** Readiness 0–100 from the server, animated as a count-up. Never computed client-side. */
export default function ReadinessRing({ score, size = 168, label = "Readiness" }: { score: number; size?: number; label?: string }) {
  const shown = useCountUp(score);
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, shown)) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label} ${score} out of 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#1f2a40" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#22d3ee"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-5xl font-semibold tabular-nums tracking-tight text-white">{shown}</span>
        <span className="mt-0.5 text-xs text-slate-400">out of 100</span>
      </div>
    </div>
  );
}
