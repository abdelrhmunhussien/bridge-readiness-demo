/**
 * BRIDGE logo, drawn from the brand kit ("the check that crosses").
 *
 * Rules from the kit: one stroke, one colour (Bridge blue), round ends; never
 * mirrored (also in Arabic), tilted, thinned, squared or given a gradient.
 * Minimum size: mark 16 px, full logo 96 px wide. The mark keeps Bridge blue in
 * both modes; the wordmark follows the text colour (Ivory on navy, navy on Ivory).
 *
 * Replace MARK_PATH with the designer's SVG export when available; this path was
 * traced from the PNG kit.
 */

const MARK_PATH = "M6 31 L20 44 C33 28 51 9 73 9 C83 9 90 12 95 16";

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
      viewBox="0 0 100 52"
      width={Math.round((size * 100) / 52)}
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
        strokeWidth={size < 24 ? 10 : 8.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Logo({ size = 20, variant = "full", className = "" }: LogoProps) {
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
    </span>
  );
}
