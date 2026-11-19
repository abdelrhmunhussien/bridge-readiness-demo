"use client";

// The path as one span: "You now" → "Gap closed" → "Next role". Decorative SVG
// (tokens only); every label and number sits in HTML below it, as returned by the API.
// In RTL the span is flipped so it reads right to left; the BRIDGE mark is drawn in
// HTML outside the flipped SVG, so it is never mirrored.

import { motion, useReducedMotion } from "motion/react";

import { LogoMark } from "../brand/Logo";
import T from "../brand/T";

export type SpanStop = { title: string; detail?: string };

const FIRST = "M 40 112 L 70 128 C 150 64, 270 46, 380 70";
const SECOND = "M 380 70 L 412 92 C 490 34, 610 22, 720 44";

export default function BridgeSpan({ now, gap, next }: { now: SpanStop; gap: SpanStop; next: SpanStop | null }) {
  const reduce = useReducedMotion() ?? false;
  const draw = (delay: number) =>
    reduce
      ? { initial: false as const }
      : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.9, delay, ease: "easeOut" as const } };

  return (
    <figure className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <svg
        viewBox="0 0 760 150"
        className="h-auto w-full rtl:-scale-x-100"
        fill="none"
        aria-hidden
        focusable="false"
      >
        <line x1="16" y1="134" x2="744" y2="134" stroke="var(--color-line)" strokeWidth="1.5" />
        <motion.path d={FIRST} stroke="var(--color-accent)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" {...draw(0)} />
        <motion.path
          d={SECOND}
          stroke="var(--color-accent)"
          strokeOpacity={0.5}
          strokeWidth="4"
          strokeDasharray="8 8"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...draw(0.6)}
        />
        <circle cx="40" cy="112" r="6" fill="var(--color-text)" />
        <circle cx="380" cy="70" r="8" fill="var(--color-accent)" />
        <circle cx="720" cy="44" r="8" fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth="2" strokeDasharray="3 3" />
      </svg>
      <figcaption>
        <ol className="mt-3 grid grid-cols-3 gap-2 text-xs sm:gap-4">
          <li className="min-w-0">
            <p className="flex items-center gap-1.5 font-semibold text-text">
              <LogoMark size={12} /> <T>You now</T>
            </p>
            <p dir="auto" className="mt-1 break-words text-muted">{now.title}</p>
            {now.detail && <p className="mt-0.5 break-words text-muted">{now.detail}</p>}
          </li>
          <li className="min-w-0 text-center">
            <p className="font-semibold text-text"><T>Gap closed</T></p>
            <p dir="auto" className="mt-1 break-words text-muted">{gap.title}</p>
            {gap.detail && <p className="mt-0.5 break-words text-muted">{gap.detail}</p>}
          </li>
          <li className="min-w-0 text-end">
            <p className="font-semibold text-text"><T>Next role</T></p>
            {next ? (
              <>
                <p dir="auto" className="mt-1 break-words text-muted">{next.title}</p>
                {next.detail && <p className="mt-0.5 break-words text-muted">{next.detail}</p>}
              </>
            ) : (
              <p className="mt-1 text-muted"><T>No other checked role yet</T></p>
            )}
          </li>
        </ol>
      </figcaption>
    </figure>
  );
}
