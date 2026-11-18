"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useT } from "./i18n";

/**
 * Light / dark switch. The first paint is set by the inline script in layout.tsx
 * (saved choice, then ?mode=, then the system setting), so there is no flash.
 * This button only flips html[data-mode] and remembers the choice.
 */

export const THEME_STORAGE_KEY = "bridge-theme";
type Mode = "dark" | "light";

const listeners = new Set<() => void>();

function readMode(): Mode {
  return document.documentElement.dataset.mode === "light" ? "light" : "dark";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setMode(mode: Mode) {
  document.documentElement.dataset.mode = mode;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
  listeners.forEach((listener) => listener());
}

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const mode = useSyncExternalStore(subscribe, readMode, () => "dark" as Mode);
  const t = useT();
  const next: Mode = mode === "dark" ? "light" : "dark";
  const Icon = mode === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={() => setMode(next)}
      aria-label={t(next === "light" ? "Switch to light mode" : "Switch to dark mode")}
      title={t(next === "light" ? "Light mode" : "Dark mode")}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted transition-colors hover:bg-raised hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      <Icon aria-hidden className="h-[18px] w-[18px]" />
    </button>
  );
}
