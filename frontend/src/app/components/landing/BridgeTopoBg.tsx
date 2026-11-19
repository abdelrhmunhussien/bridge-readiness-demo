/** Contour lines behind the hero, drawn in the `line` token. Decorative. */
export default function BridgeTopoBg({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1440 820"
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    >
      <g fill="none" stroke="var(--color-line)" strokeWidth="1.15" strokeOpacity="0.6">
        <path d="M-80 140 C 200 40, 460 220, 740 120 C 1020 20, 1260 190, 1520 95" />
        <path d="M-80 215 C 220 115, 480 295, 760 195 C 1040 95, 1280 260, 1520 165" />
        <path d="M-80 295 C 240 200, 500 375, 780 275 C 1060 175, 1300 335, 1520 245" />
        <path d="M-80 385 C 260 295, 520 465, 800 365 C 1080 265, 1320 420, 1520 335" />
        <path d="M-80 480 C 280 395, 540 560, 820 460 C 1100 360, 1340 510, 1520 430" />
        <path d="M-80 580 C 300 500, 560 660, 840 560 C 1120 460, 1360 605, 1520 530" />
        <path d="M-80 685 C 320 610, 580 765, 860 665 C 1140 565, 1380 700, 1520 635" />
        <ellipse cx="290" cy="400" rx="210" ry="110" transform="rotate(-12 290 400)" />
        <ellipse cx="290" cy="400" rx="135" ry="70" transform="rotate(-12 290 400)" />
        <ellipse cx="1140" cy="330" rx="240" ry="130" transform="rotate(14 1140 330)" />
        <ellipse cx="1140" cy="330" rx="155" ry="82" transform="rotate(14 1140 330)" />
      </g>
    </svg>
  );
}
