import type { EligibilityRow } from "../../../lib/contract";
import { ELIGIBILITY_META, TONE_TEXT, cx } from "./system";
import T from "../brand/T";

/** Eligibility: one state per mandatory requirement. Never a number. */
export default function EligibilityRows({ rows }: { rows: EligibilityRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">This role lists no mandatory requirements.</p>;
  }
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const meta = ELIGIBILITY_META[row.state];
        const Icon = meta.icon;
        return (
          <li key={row.criterionId} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
            <Icon aria-hidden className={cx("mt-0.5 h-4 w-4 shrink-0", TONE_TEXT[meta.tone])} strokeWidth={2.25} />
            <div className="min-w-0 flex-1">
              <p dir="auto" className="break-words text-sm leading-snug text-text">{row.label}</p>
              <p className={cx("mt-0.5 text-xs font-medium", TONE_TEXT[meta.tone])}><T>{meta.label}</T></p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
