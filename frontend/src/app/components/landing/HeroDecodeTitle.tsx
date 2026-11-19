"use client";

import { m } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { TrustLevel } from "../../../lib/contract";
import useReducedMotionSafe from "./useReducedMotionSafe";
import { useLang, useT } from "../brand/i18n";
import { BRIDGE_EASE, TRUST_SWATCH } from "./shared";

/*
 * Beat 1, Decode. An unclear new-role title scrambles, then resolves into the
 * requirement blocks it is made of. Everything here is an illustration: the role,
 * the requirements and their trust levels are examples, not data about anyone.
 */
const TITLE = "New role: Backend intern";
const BLOCKS: { label: string; level: TrustLevel; gap?: boolean }[] = [
  { label: "API design", level: "demonstrated" },
  { label: "SQL schema", level: "verified" },
  { label: "Auth and sessions", level: "supported" },
  { label: "Integration tests", level: "claimed", gap: true },
];
const TRUST_LABEL: Record<TrustLevel, string> = {
  claimed: "Claimed",
  supported: "Supported",
  verified: "Verified",
  demonstrated: "Demonstrated",
};
const GLYPHS = { en: "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/", ar: "ابتثجحخدذرزسشصضطظعغفقكلمنهوي" } as const;
const DURATION = 1600;

function scrambled(target: string, progress: number, tick: number, glyphs: string) {
  const revealed = Math.floor(progress * target.length);
  let out = "";
  for (let i = 0; i < target.length; i += 1) {
    const ch = target[i];
    out += ch === " " || ch === ":" || i < revealed ? ch : glyphs[(i * 7 + tick) % glyphs.length];
  }
  return out;
}

export default function HeroDecodeTitle() {
  const t = useT();
  const lang = useLang();
  const reduceMotion = useReducedMotionSafe();
  const rootRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);
  const [tick, setTick] = useState(0);
  const decoded = reduceMotion || progress >= 1;
  const target = t(TITLE);

  useEffect(() => {
    if (reduceMotion) return;
    const root = rootRef.current;
    if (!root) return;
    let frame = 0;
    let start = 0;
    let last = 0;
    const run = (now: number) => {
      if (!start) start = now;
      const p = Math.min(1, (now - start) / DURATION);
      if (now - last > 50 || p === 1) {
        last = now;
        setProgress(p);
        setTick((value) => value + 1);
      }
      if (p < 1) frame = requestAnimationFrame(run);
    };
    const begin = () => { frame = requestAnimationFrame(run); };
    if (typeof IntersectionObserver === "undefined") {
      begin();
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      begin();
    }, { threshold: 0.35 });
    observer.observe(root);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [reduceMotion]);

  const shown = decoded ? target : scrambled(target, progress, tick, GLYPHS[lang]);

  return (
    <div ref={rootRef} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]">
        <span className="text-accent" aria-hidden>
          {decoded ? t("Decoded into requirements") : t("Decoding an unclear role title…")}
        </span>
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px] text-muted">{t("Illustration")}</span>
      </div>

      <p className="sr-only">{target}</p>
      <p
        aria-hidden
        className={`mt-4 font-mono text-base tracking-wide transition-[filter,color] duration-500 sm:text-lg ${decoded ? "text-text blur-0" : "text-muted blur-[1.5px]"}`}
      >
        {shown}
      </p>

      <ul className="mt-5 grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        {BLOCKS.map((block, index) => (
          <m.li
            key={block.label}
            initial={false}
            animate={decoded ? { opacity: 1, y: 0 } : { opacity: 0.45, y: 4 }}
            transition={{ duration: reduceMotion ? 0 : 0.35, delay: decoded && !reduceMotion ? index * 0.08 : 0, ease: BRIDGE_EASE }}
            className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${block.gap && decoded ? "border-warn/70 bg-raised" : "border-line bg-ink/40"}`}
          >
            <span aria-hidden className={`h-7 w-7 shrink-0 rounded-md ${TRUST_SWATCH[block.level]}`} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-text">{t(block.label)}</span>
              <span className={`block text-xs ${block.gap ? "text-warn" : "text-muted"}`}>
                {t(TRUST_LABEL[block.level])}
                {block.gap ? ` · ${t("Gap to close first")}` : ""}
              </span>
            </span>
          </m.li>
        ))}
      </ul>
    </div>
  );
}
