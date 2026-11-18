import { Check } from "lucide-react";

import { cx } from "./system";
import { useLang } from "../brand/i18n";
import T from "../brand/T";

export const STEPS = ["Your CV", "Review evidence", "Choose a role", "Report"] as const;

/** Four-step progress. Completed steps can be revisited. */
export default function Stepper({ current, onGo }: { current: number; onGo: (index: number) => void }) {
  const lang = useLang();
  return (
    <nav aria-label="Progress">
      <p className="text-xs text-muted sm:hidden">
        {lang === "ar" ? `الخطوة ${current + 1} من ${STEPS.length}` : `Step ${current + 1} of ${STEPS.length}`} · <span className="text-text"><T>{STEPS[current]}</T></span>
      </p>
      <div className="mt-2 flex gap-1.5 sm:hidden" aria-hidden>
        {STEPS.map((step, i) => (
          <span key={step} className={cx("h-1 flex-1 rounded-full", i <= current ? "bg-accent" : "bg-line")} />
        ))}
      </div>
      <ol className="hidden items-center gap-2 sm:flex">
        {STEPS.map((step, i) => {
          const done = i < current;
          const here = i === current;
          return (
            <li key={step} className="flex items-center gap-2">
              <button
                type="button"
                disabled={!done}
                onClick={() => onGo(i)}
                aria-current={here ? "step" : undefined}
                className={cx(
                  "inline-flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  here && "bg-raised text-text ring-1 ring-line",
                  done && "text-muted hover:text-text",
                  !done && !here && "text-muted",
                )}
              >
                <span className={cx(
                  "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                  here ? "bg-accent text-accent-ink" : done ? "bg-accent/15 text-accent" : "bg-line text-muted",
                )}>
                  {done ? <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                </span>
                {step}
              </button>
              {i < STEPS.length - 1 && <span aria-hidden className="h-px w-6 bg-line" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
