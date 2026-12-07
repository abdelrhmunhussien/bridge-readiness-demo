"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { useLang } from "../brand/i18n";

/**
 * Block-wipe reveal: content is uncovered like an evidence block sliding into place,
 * from the reading start edge.
 *
 * Never leaves an empty gap: the server HTML is unclipped, and only content that is
 * still below the viewport after hydration is clipped, then revealed as soon as part
 * of it enters view. It does not depend on the motion features loading. Under reduced
 * motion nothing is clipped.
 */
export default function BlockWipeReveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const rtl = useLang() === "ar";
  const [state, setState] = useState<"shown" | "pending" | "revealing">("shown");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already in view: leave it
    let observer: IntersectionObserver | null = null;
    const pending = requestAnimationFrame(() => {
      setState("pending");
      observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer?.disconnect();
        setState("revealing");
      }, { rootMargin: "0px 0px -8% 0px" });
      observer.observe(el);
    });
    return () => {
      cancelAnimationFrame(pending);
      observer?.disconnect();
    };
  }, []);

  const hidden = rtl ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)";
  return (
    <div
      ref={ref}
      className={`motion-reduce:![clip-path:none] ${className}`}
      style={
        state === "pending"
          ? { clipPath: hidden }
          : state === "revealing"
            ? { clipPath: "inset(0 0 0 0)", transition: `clip-path 550ms cubic-bezier(0.16, 1, 0.3, 1) ${delay}s` }
            : undefined
      }
    >
      {children}
    </div>
  );
}
