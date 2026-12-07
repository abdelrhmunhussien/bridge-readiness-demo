"use client";

import { useT } from "../brand/i18n";

/**
 * Beat 5 visual (from the prototype's progression end): the span you crossed, then a
 * faint dashed second span toward the next role. Illustration, no role names.
 */
export default function NextRoleSpan() {
  const t = useT();
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="mb-3 flex justify-end">
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{t("Illustration")}</span>
      </div>
      <svg
        viewBox="0 0 760 175"
        role="img"
        aria-label={t("Illustration: the span to the role you prove, then a dashed second span toward the next role")}
        className="h-auto w-full"
        style={{ direction: "ltr" }}
        fill="none"
      >
        <line x1="24" y1="132" x2="736" y2="132" stroke="var(--color-line)" strokeWidth="1.5" />
        <path d="M48 106 L86 130 C165 50 275 34 376 62" stroke="var(--color-mark)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="48" cy="106" r="5" fill="var(--color-text)" />
        <circle cx="376" cy="62" r="7" fill="var(--color-mark)" />
        <path d="M376 62 L414 90 C492 22 602 12 698 40" stroke="var(--color-mark)" strokeOpacity="0.45" strokeWidth="4" strokeDasharray="7 7" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="698" cy="40" r="7" fill="var(--color-ink)" stroke="var(--color-mark)" strokeWidth="2" strokeDasharray="3 3" />
        <text x="48" y="158" textAnchor="middle" fill="var(--color-muted)" fontSize="13">{t("Start")}</text>
        <text x="376" y="158" textAnchor="middle" fill="var(--color-text)" fontSize="13" fontWeight="600">{t("The role you prove")}</text>
        <text x="698" y="158" textAnchor="middle" fill="var(--color-accent)" fontSize="13" fontWeight="600">{t("Next role")}</text>
      </svg>
      <p className="mt-4 text-sm leading-6 text-muted">{t("Evidence you have already backed comes with you. The next role starts from it, not from zero.")}</p>
    </div>
  );
}
