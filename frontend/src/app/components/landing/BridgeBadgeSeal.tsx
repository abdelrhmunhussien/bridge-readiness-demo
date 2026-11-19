"use client";

import { LogoMark } from "../brand/Logo";
import { useT } from "../brand/i18n";

/*
 * Visual specimen of the pilot badge. It is not a record: no name, skill, reviewer or
 * date is shown, only what a real badge must state. Labelled "Pilot" and "Illustration".
 */
const SPEC = [
  { label: "Covers", value: "The exact skill scope that was reviewed" },
  { label: "Does not cover", value: "What sits outside that review, stated plainly" },
  { label: "Evidence", value: "The work that was reviewed, linked" },
  { label: "Reviewer", value: "Who or what reviewed it: a named mentor or BRIDGE's rubric" },
  { label: "Rubric", value: "The rubric used, with its version" },
  { label: "Issued and expires", value: "Both dates, shown on the badge" },
];

export default function BridgeBadgeSeal() {
  const t = useT();
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12">
      <div className="flex justify-center">
        <div
          role="img"
          aria-label={t("Illustration: a BRIDGE pilot badge specimen")}
          dir="ltr"
          className="relative flex h-64 w-64 items-center justify-center rounded-full border border-line bg-surface sm:h-72 sm:w-72"
        >
          <svg viewBox="0 0 240 240" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <path id="bridge-seal-path" d="M 120,120 m -94,0 a 94,94 0 1,1 188,0 a 94,94 0 1,1 -188,0" />
            </defs>
            <circle cx="120" cy="120" r="76" fill="none" stroke="var(--color-mark)" strokeWidth="1.5" />
            <circle cx="120" cy="120" r="108" fill="none" stroke="var(--color-line)" strokeDasharray="2 5" />
            <text fill="var(--color-muted)" fontSize="10" letterSpacing="3" fontWeight="600">
              <textPath href="#bridge-seal-path">BRIDGE BADGE · PILOT · ILLUSTRATION · SPECIMEN ·</textPath>
            </text>
          </svg>
          <div className="relative z-10 space-y-2 px-6 text-center">
            <div className="flex justify-center"><LogoMark size={40} /></div>
            <p className="text-base font-semibold leading-tight text-text">{t("Pilot badge")}</p>
            <p className="text-xs text-muted">{t("Specimen")} · {t("Illustration")}</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t("What a badge states")}</p>
          <span className="flex gap-1.5">
            <span className="rounded-full border border-accent/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">{t("Pilot")}</span>
            <span className="rounded-full border border-line px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{t("Illustration")}</span>
          </span>
        </div>
        <dl className="mt-5 grid gap-5 text-sm sm:grid-cols-2">
          {SPEC.map((row) => (
            <div key={row.label}>
              <dt className="text-xs text-muted">{t(row.label)}</dt>
              <dd className="mt-1 font-medium leading-6 text-text">{t(row.value)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 border-t border-line pt-4 text-xs leading-5 text-muted">
          {t("No ranking of people. A badge is issued only for verified or demonstrated evidence, shows who or what reviewed it, and you choose who can see it.")}
        </p>
      </div>
    </div>
  );
}
