import T from "../brand/T";
/** Readiness score is passed through from the API; only the arc is normalized visually. */
export default function ReadinessRing({ score, size = 168, label = "Readiness" }: { score: number; size?: number; label?: string }) {
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const visualProgress = Math.max(0, Math.min(100, score));
  const offset = circumference * (1 - visualProgress / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label} ${score} out of 100`}>
      <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-line)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{label}</span>
        <span className="text-5xl font-semibold tabular-nums tracking-tight text-text">{score}</span>
        <span className="mt-0.5 text-xs text-muted"><T>out of 100</T></span>
      </div>
    </div>
  );
}
