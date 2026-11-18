"use client";

import { useLang } from "./i18n";

/**
 * BRIDGE logo, drawn from the brand kit ("the check that crosses").
 *
 * Rules from the kit: one stroke, one colour (Bridge blue), round ends; never
 * mirrored (also in Arabic), tilted, thinned, squared or given a gradient.
 * Minimum size: mark 16 px, full logo 96 px wide. The mark keeps Bridge blue in
 * both modes; the wordmark follows the text colour (Ivory on navy, navy on Ivory).
 *
 * MARK_PATH and the stroke are copied from the official export
 * (bridge-fb-profile.svg, 2026-11-17): one 10-unit round stroke.
 */

const MARK_PATH = "M12 40 L27 54 C42 36 60 18 82 16 C94 15 103 18 110 22";
// Path bounds plus half the stroke on every side.
const VIEW_BOX = { x: 6, y: 8, w: 110, h: 54 };

type LogoProps = {
  /** Height of the mark in px. The wordmark scales with it. */
  size?: number;
  /** "full" = mark + wordmark (default); "mark" = check only. */
  variant?: "full" | "mark";
  className?: string;
};

export function LogoMark({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox={`${VIEW_BOX.x} ${VIEW_BOX.y} ${VIEW_BOX.w} ${VIEW_BOX.h}`}
      width={Math.round((size * VIEW_BOX.w) / VIEW_BOX.h)}
      height={size}
      aria-hidden
      focusable="false"
      // Explicit ltr keeps the check from ever being mirrored in RTL layouts.
      style={{ direction: "ltr" }}
      className={`shrink-0 ${className}`}
    >
      <path
        d={MARK_PATH}
        fill="none"
        stroke="var(--color-mark)"
        // Kit: below 32 px the stroke thickens so the check still reads.
        strokeWidth={size < 32 ? 11.5 : 10}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Logo({ size = 20, variant = "full", className = "" }: LogoProps) {
  const lang = useLang();
  if (variant === "mark") {
    return (
      <span role="img" aria-label="BRIDGE" className={`inline-flex ${className}`}>
        <LogoMark size={size} />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label="BRIDGE"
      dir="ltr"
      className={`inline-flex items-center text-text ${className}`}
      style={{ gap: size * 0.45 }}
    >
      <LogoMark size={size} />
      <span
        aria-hidden
        className="font-semibold lowercase leading-none tracking-[-0.045em]"
        style={{ fontSize: size * 1.2 }}
      >
        bridge
      </span>
      {lang === "ar" && (
        <>
          <span aria-hidden className="self-stretch border-s border-line" />
          <span aria-hidden lang="ar" className="font-semibold leading-none" style={{ fontSize: size * 1.15 }}>
            بريدج
          </span>
        </>
      )}
    </span>
  );
}
