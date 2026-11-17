import { cx } from "./system";

export function importanceLevel(weight: number, maxWeight: number): { label: string; bars: number } {
  const relative = maxWeight > 0 ? weight / maxWeight : 0;
  if (relative >= 0.75) return { label: "High importance", bars: 3 };
  if (relative >= 0.4) return { label: "Medium importance", bars: 2 };
  return { label: "Low importance", bars: 1 };
}

/** Criterion weight shown as relative importance (bars + text), not a raw number. */
export default function Importance({ weight, maxWeight }: { weight: number; maxWeight: number }) {
  const level = importanceLevel(weight, maxWeight);
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap">
      <span aria-hidden className="inline-flex items-end gap-[3px]">
        {[1, 2, 3].map((bar) => (
          <span
            key={bar}
            className={cx("w-1 rounded-sm", bar <= level.bars ? "bg-slate-300" : "bg-slate-700")}
            style={{ height: 4 + bar * 3 }}
          />
        ))}
      </span>
      {level.label}
    </span>
  );
}
