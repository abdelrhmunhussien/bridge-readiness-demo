"use client";

import { m, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

import useReducedMotionSafe from "./useReducedMotionSafe";
import { useT } from "../brand/i18n";
import { MARK_PATH, MARK_VIEW_BOX } from "./shared";

/**
 * The mark's single stroke, drawn as you scroll: from your CV (claims) to the role
 * (demonstrated). Illustration. The diagram stays left-to-right in Arabic so the
 * check never mirrors; under reduced motion the stroke is shown complete.
 */
export default function BridgeScrollSignature() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotionSafe();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 40%"] });
  const pathLength = useTransform(scrollYProgress, [0, 0.9], [0.06, 1]);

  return (
    <div ref={ref} className="rounded-2xl border border-line bg-surface px-5 py-8 sm:px-10 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
        <span>{t("The crossing")}</span>
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px]">{t("Illustration")} · {t("CV to role")}</span>
      </div>
      <div dir="ltr" className="grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-6">
        <div className="text-left">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{t("Start")}</p>
          <p className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">{t("CV")}</p>
          <p className="text-xs text-muted">{t("Claimed")}</p>
        </div>
        <svg viewBox={MARK_VIEW_BOX} className="mx-auto h-20 w-auto max-w-full sm:h-28" fill="none" aria-hidden="true">
          <path d={MARK_PATH} stroke="var(--color-line)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          {reduceMotion ? (
            <path d={MARK_PATH} stroke="var(--color-mark)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <m.path d={MARK_PATH} stroke="var(--color-mark)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" style={{ pathLength }} />
          )}
        </svg>
        <div className="text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">{t("Target")}</p>
          <p className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">{t("Role")}</p>
          <p className="text-xs text-muted">{t("Demonstrated")}</p>
        </div>
      </div>
    </div>
  );
}
