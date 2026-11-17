"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Animates from the previously shown value to `target`. The final rendered value
 * is always exactly `target` (the server number); nothing is computed here.
 */
export function useCountUp(target: number, durationMs = 900, from = 0): number {
  const [value, setValue] = useState(from);
  const shown = useRef(from);

  useEffect(() => {
    const reduce = typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const start = shown.current;
    if (reduce || start === target) {
      shown.current = target;
      const id = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(id);
    }
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = t >= 1 ? target : Math.round(start + (target - start) * eased);
      shown.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return value;
}
