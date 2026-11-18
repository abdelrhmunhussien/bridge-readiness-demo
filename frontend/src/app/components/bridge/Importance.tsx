/** API-returned weight shown as visual progress only; no rank is inferred in the browser. */
export default function Importance({ weight, maxWeight }: { weight: number; maxWeight: number }) {
  const progress = maxWeight > 0 ? Math.max(0, Math.min(100, (weight / maxWeight) * 100)) : 0;
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted whitespace-nowrap" role="img" aria-label="Relative criterion weight">
      <span aria-hidden className="h-1.5 w-14 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-muted" style={{ width: `${progress}%` }} />
      </span>
      Relative weight
    </span>
  );
}
