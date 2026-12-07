"use client";

import { useT } from "../brand/i18n";
import { MARK_PATH } from "./shared";

/*
 * Static SVG poster of the hero scene. It paints with the HTML (no wait for 3D), and
 * stays as the visual on phones, under reduced motion and without WebGL. Same
 * composition as BridgeScene: four columns on plinths, one per trust level, the mark's
 * stroke as the span across them, and a faint dashed second span toward the next role.
 * Illustration only. Colours are tokens, so both themes follow.
 */
const BASE_Y = 264;
const COLUMNS = [
  { level: "Claimed", x: 46, h: 72 },
  { level: "Supported", x: 136, h: 108 },
  { level: "Verified", x: 226, h: 146 },
  { level: "Demonstrated", x: 316, h: 188 },
] as const;

function Column({ index }: { index: number }) {
  const { x, h } = COLUMNS[index];
  const top = BASE_Y - h;
  const body = { x: x + 6, y: top, width: 48, height: h - 8, rx: 3 };
  return (
    <g>
      <rect x={x - 4} y={BASE_Y - 8} width="68" height="8" rx="2" fill="var(--color-raised)" stroke="var(--color-line)" />
      {index === 0 && <rect {...body} fill="none" stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="4 3" />}
      {index === 1 && <rect {...body} fill="var(--color-accent)" fillOpacity="0.2" stroke="var(--color-accent)" strokeOpacity="0.7" strokeWidth="1.2" />}
      {index === 2 && <rect {...body} fill="var(--color-good)" />}
      {index === 3 && (
        <>
          <rect {...body} x={x + 2} y={top - 4} width="56" height={h} rx="6" fill="var(--color-mark)" opacity="0.18" filter="url(#poster-glow)" />
          <rect {...body} fill="var(--color-mark)" />
        </>
      )}
      {/* Crown: a small diamond above each column, like the 3D scene. */}
      <path
        d={`M${x + 30} ${top - 22} l7 8 l-7 8 l-7 -8z`}
        fill={index === 0 ? "none" : index === 1 ? "var(--color-accent)" : index === 2 ? "var(--color-good)" : "var(--color-mark)"}
        fillOpacity={index === 1 ? 0.4 : 1}
        stroke={index === 0 ? "var(--color-muted)" : "none"}
        strokeDasharray={index === 0 ? "2 2" : undefined}
      />
    </g>
  );
}

export default function BridgeHeroPoster() {
  const t = useT();
  return (
    <svg
      viewBox="0 0 540 305"
      role="img"
      aria-label={t("Illustration: four evidence columns, from claimed to demonstrated, carry the BRIDGE span toward a role, with a faint second span toward the next role")}
      className="h-auto w-full"
      style={{ direction: "ltr" }}
    >
      <defs>
        <pattern id="poster-dots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="var(--color-line)" />
        </pattern>
        <filter id="poster-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
      </defs>
      <rect x="0" y="0" width="540" height="305" fill="url(#poster-dots)" opacity="0.7" />
      <line x1="20" y1={BASE_Y} x2="520" y2={BASE_Y} stroke="var(--color-line)" strokeWidth="1.5" />
      {COLUMNS.map((column, index) => (
        <g key={column.level}>
          <Column index={index} />
          <text x={column.x + 30} y={BASE_Y + 22} textAnchor="middle" fill="var(--color-muted)" fontSize="11" fontWeight="500">
            {t(column.level)}
          </text>
        </g>
      ))}
      {/* The span is the mark's own stroke, scaled evenly (never stretched or mirrored). */}
      <path
        d={MARK_PATH}
        transform="translate(-10.8 14) scale(3.4)"
        fill="none"
        stroke="var(--color-mark)"
        strokeWidth="5.5"
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M363 89 L395 108 C430 66 470 50 505 52"
        fill="none"
        stroke="var(--color-mark)"
        strokeOpacity="0.4"
        strokeWidth="3.5"
        strokeDasharray="6 6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="470" y={BASE_Y + 22} textAnchor="middle" fill="var(--color-accent)" fontSize="11" fontWeight="600">
        {t("Next role")}
      </text>
    </svg>
  );
}
