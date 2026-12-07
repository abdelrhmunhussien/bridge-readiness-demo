"use client";

import { useT } from "../brand/i18n";

const COPIES = [0, 1, 2, 3];

/**
 * Two rows moving in opposite directions: DECODE · PROVE · PROGRESS and the Arabic
 * verbs. Pure CSS transform; stops under prefers-reduced-motion. Screen readers get
 * one plain line instead of the repeated rows.
 */
export default function BridgeMarquee() {
  const t = useT();
  return (
    <div className="select-none overflow-hidden border-y border-line bg-surface py-7 sm:py-9">
      <p className="sr-only">{t("Decode, prove, progress")}</p>
      {/* dir="ltr" keeps both tracks moving the intended way in Arabic layouts too. */}
      <div aria-hidden="true" dir="ltr" className="space-y-3">
        <div className="flex overflow-hidden whitespace-nowrap">
          <div className="flex w-max animate-marquee-start items-center motion-reduce:animate-none">
            {[...COPIES, ...COPIES].map((_, index) => (
              <span key={index} lang="en" className="flex items-center gap-6 pe-6 text-2xl font-semibold uppercase tracking-tight sm:text-4xl">
                <span className="text-muted">Decode</span>
                <span className="text-line">·</span>
                <span className="text-accent">Prove</span>
                <span className="text-line">·</span>
                <span className="text-text">Progress</span>
                <span className="text-line">·</span>
              </span>
            ))}
          </div>
        </div>
        <div className="flex overflow-hidden whitespace-nowrap">
          <div className="flex w-max animate-marquee-end items-center motion-reduce:animate-none">
            {[...COPIES, ...COPIES].map((_, index) => (
              <span key={index} lang="ar" className="flex items-center gap-6 pe-6 text-xl font-semibold text-muted sm:text-3xl">
                <span>افهم</span>
                <span className="text-line">·</span>
                <span className="text-accent">أثبت</span>
                <span className="text-line">·</span>
                <span className="text-text">تقدّم</span>
                <span className="text-line">·</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
