"use client";

// Badges: there is no badge list endpoint, so signed-in users are sent to /saved,
// where badges are issued from saved analyses. The seal here is a labelled specimen,
// never an issued badge.

import Link from "next/link";

import { useSession } from "../../../lib/auth/session";
import { LogoMark } from "../brand/Logo";
import { useT } from "../brand/i18n";
import T from "../brand/T";

const LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-text hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function Seal() {
  const t = useT();
  const ring = `BRIDGE · ${t("Pilot")} · ${t("Specimen")} · BRIDGE · ${t("Pilot")} · ${t("Specimen")} · `;
  return (
    <div dir="ltr" className="relative mx-auto flex h-44 w-44 shrink-0 items-center justify-center rounded-full border border-line bg-raised/50">
      <svg viewBox="0 0 200 200" aria-hidden className="absolute inset-0 h-full w-full">
        <defs>
          <path id="proof-seal-ring" d="M 100,100 m -78,0 a 78,78 0 1,1 156,0 a 78,78 0 1,1 -156,0" />
        </defs>
        <circle cx="100" cy="100" r="62" fill="none" stroke="var(--color-mark)" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="92" fill="none" stroke="var(--color-line)" strokeWidth="1" strokeDasharray="2 4" />
        <text fill="var(--color-muted)" fontSize="10" letterSpacing="2" className="font-mono">
          <textPath href="#proof-seal-ring" textLength="486" lengthAdjust="spacing">{ring}</textPath>
        </text>
      </svg>
      <div className="relative flex flex-col items-center gap-1.5 text-center">
        <LogoMark size={34} />
        <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent"><T>Pilot</T></span>
        <span className="text-[11px] text-muted"><T>Specimen</T></span>
      </div>
    </div>
  );
}

export default function BadgesPanel() {
  const session = useSession();
  return (
    <section aria-labelledby="badges-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <Seal />
        <div className="min-w-0 flex-1">
          <h2 id="badges-heading" className="text-lg font-semibold text-text"><T>Badges</T></h2>
          <p className="mt-1 text-sm text-muted">
            <T>A Pilot badge covers one reviewed scope, shows its evidence, reviewer, rubric version and expiry, and stays private until you share it. Only Verified or Demonstrated evidence can earn one. Payment buys a review, never a badge.</T>
          </p>
          <p className="mt-2 text-xs text-muted"><T>The seal shown here is a specimen, not an issued badge.</T></p>
          <div className="mt-4">
            {session.status === "signed-in" ? (
              <Link href="/saved" className={LINK_CLASS}><T>See your badges in Saved</T></Link>
            ) : session.status === "loading" ? (
              <span className="skeleton inline-block h-11 w-48 rounded-xl" aria-hidden />
            ) : session.status === "signed-out" ? (
              <Link href="/sign-in" className={LINK_CLASS}><T>Sign in to keep and see your badges</T></Link>
            ) : (
              <p className="text-sm text-muted"><T>Sign-in is not available here, so badges cannot be kept.</T></p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
