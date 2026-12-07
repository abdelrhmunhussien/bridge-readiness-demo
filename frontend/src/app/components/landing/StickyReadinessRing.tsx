"use client";

import { useEffect, useState } from "react";

import { useT } from "../brand/i18n";
import { STORY_BEATS } from "./shared";

const RADIUS = 19;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A small corner ring that follows the story (Decode → Progression) on wide screens.
 * It is an illustration: it fills by story step, never shows a readiness number, and
 * says "Illustration". Hidden outside the story sections.
 */
export default function StickyReadinessRing() {
  const t = useT();
  const [beat, setBeat] = useState(-1);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => visible.set(entry.target.id, entry.isIntersecting));
      const index = STORY_BEATS.findIndex((item) => visible.get(item.id));
      setBeat(index);
    }, { rootMargin: "-45% 0px -45% 0px" });
    STORY_BEATS.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const active = beat >= 0;
  const fraction = active ? (beat + 1) / STORY_BEATS.length : 0;

  return (
    <aside
      aria-hidden={!active}
      className={`pointer-events-none fixed bottom-5 end-6 z-30 hidden items-center gap-3 rounded-xl border border-line bg-surface/95 px-3.5 py-2.5 shadow-lg backdrop-blur transition-[opacity,transform] duration-300 md:flex ${active ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"}`}
    >
      <svg viewBox="0 0 48 48" className="h-11 w-11 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r={RADIUS} fill="none" stroke="var(--color-line)" strokeWidth="3.5" />
        <circle
          cx="24"
          cy="24"
          r={RADIUS}
          fill="none"
          stroke="var(--color-mark)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
          className="transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase leading-none tracking-[0.14em] text-accent">{t("Illustration")}</p>
        <p className="mt-1 truncate text-xs font-semibold text-text">
          {active ? t(STORY_BEATS[beat].label) : ""}
        </p>
      </div>
    </aside>
  );
}
