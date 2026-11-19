"use client";

import type { ReactNode } from "react";

import { useT } from "../brand/i18n";

/** Numbered section heading for the /path steps. */
export function SectionHeading({ id, step, title, children }: { id: string; step: number; title: string; children?: ReactNode }) {
  const t = useT();
  return (
    <div>
      <h2 id={id} className="flex items-center gap-3 text-xl font-semibold tracking-tight text-text">
        <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent/40 font-mono text-xs text-accent">
          {step}
        </span>
        <span>{t(title)}</span>
      </h2>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}

export const LINK_BUTTON =
  "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line px-4 text-sm font-semibold text-text transition-colors motion-reduce:transition-none hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const LINK_TEXT =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
