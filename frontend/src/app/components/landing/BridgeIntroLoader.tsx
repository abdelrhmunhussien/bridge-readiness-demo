"use client";

import { useEffect, useSyncExternalStore } from "react";

import { MARK_PATH, MARK_VIEW_BOX } from "./shared";

const SEEN_KEY = "bridge-intro-seen";

/*
 * First paint decides, before React loads: on a first visit (and without reduced
 * motion) this inline script marks <html data-intro>, and CSS alone draws the mark and
 * fades the overlay out within 0.8 s. Repeat visits, reduced motion or blocked storage
 * never show it. Nothing waits on JavaScript, so the hero underneath is already painted.
 */
const INTRO_SCRIPT = `(function(){try{if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;if(localStorage.getItem("${SEEN_KEY}"))return;localStorage.setItem("${SEEN_KEY}","1");document.documentElement.setAttribute("data-intro","1");}catch(e){}})();`;

const subscribeNoop = () => () => {};

export default function BridgeIntroLoader() {
  // True only for the server render and hydration, so the inline script is part of the
  // server HTML but never rendered by the client (React does not run client-made scripts).
  const hydrating = useSyncExternalStore(subscribeNoop, () => false, () => true);

  useEffect(() => {
    const timer = window.setTimeout(() => document.documentElement.removeAttribute("data-intro"), 1000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      {hydrating && <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[70] hidden flex-col items-center justify-center gap-4 bg-ink motion-reduce:!hidden [html[data-intro='1']_&]:flex [html[data-intro='1']_&]:animate-intro-out"
      >
        <svg viewBox={MARK_VIEW_BOX} width="110" height="54" fill="none" style={{ direction: "ltr" }}>
          <path
            d={MARK_PATH}
            pathLength={1}
            stroke="var(--color-mark)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="1"
            strokeDashoffset="1"
            className="animate-intro-draw"
          />
        </svg>
        <span className="text-lg font-semibold lowercase tracking-[-0.045em] text-text">bridge</span>
      </div>
    </>
  );
}
