"use client";

import { Palette } from "lucide-react";
import { useSyncExternalStore } from "react";

const PALETTES = [
  { id: "nile", label: "Nile" },
  { id: "trust-blue", label: "Trust blue" },
  { id: "plum-apricot", label: "Plum + apricot" },
  { id: "evergreen-mint", label: "Evergreen + mint" },
] as const;

type PaletteId = (typeof PALETTES)[number]["id"];
type Mode = "dark" | "light";
type ThemeChoice = { palette: PaletteId; mode: Mode };
const STORAGE_KEY = "bridge-palette-choice";
const DEFAULT_CHOICE: ThemeChoice = { palette: "nile", mode: "dark" };
let choiceSnapshot = DEFAULT_CHOICE;
let choiceInitialized = false;
const listeners = new Set<() => void>();
const isPalette = (value: string | null): value is PaletteId =>
  PALETTES.some((palette) => palette.id === value);

function readStoredChoice(): ThemeChoice | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "palette" in parsed &&
      "mode" in parsed &&
      isPalette(parsed.palette as string) &&
      (parsed.mode === "dark" || parsed.mode === "light")
    ) {
      return { palette: parsed.palette as PaletteId, mode: parsed.mode };
    }
  } catch {
    // Storage can be disabled by browser privacy settings.
  }
  return null;
}

function getChoiceSnapshot(): ThemeChoice {
  if (typeof window === "undefined") return DEFAULT_CHOICE;
  if (choiceInitialized) return choiceSnapshot;
  choiceInitialized = true;
  const url = new URL(window.location.href);
  const saved = readStoredChoice();
  const paletteParam = url.searchParams.get("palette");
  const modeParam = url.searchParams.get("mode");
  choiceSnapshot = {
    palette: isPalette(paletteParam) ? paletteParam : saved?.palette ?? "nile",
    mode: modeParam === "light" || modeParam === "dark" ? modeParam : saved?.mode ?? "dark",
  };
  if (isPalette(paletteParam) || modeParam === "light" || modeParam === "dark") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choiceSnapshot));
    } catch {
      // Storage is optional; the URL still selects the requested look.
    }
  }
  document.documentElement.dataset.palette = choiceSnapshot.palette;
  document.documentElement.dataset.mode = choiceSnapshot.mode;
  return choiceSnapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function updateChoice(next: ThemeChoice) {
  choiceSnapshot = next;
  choiceInitialized = true;
  document.documentElement.dataset.palette = next.palette;
  document.documentElement.dataset.mode = next.mode;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The URL remains shareable even when storage is unavailable.
  }
  const url = new URL(window.location.href);
  url.searchParams.set("palette", next.palette);
  url.searchParams.set("mode", next.mode);
  window.history.replaceState(window.history.state, "", url);
  listeners.forEach((listener) => listener());
}

export default function PaletteSwitcher() {
  const choice = useSyncExternalStore(subscribe, getChoiceSnapshot, () => DEFAULT_CHOICE);
  const visible = process.env.NEXT_PUBLIC_PALETTE_SWITCHER === "true" || process.env.NODE_ENV === "development";

  if (!visible) return null;

  return (
    <aside
      aria-label="Palette switcher"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-50 text-text sm:bottom-4 sm:right-4"
    >
      <details className="group relative">
        <summary
          aria-label="Toggle palette settings"
          className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-semibold shadow-lg transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
        >
          <Palette aria-hidden className="h-4 w-4 text-accent" />
          Palette
        </summary>
        <div className="absolute bottom-[calc(100%+0.55rem)] right-0 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-3 shadow-xl">
          <label className="mb-2 block text-xs font-semibold" htmlFor="bridge-palette">Choose a palette</label>
          <select
            id="bridge-palette"
            value={choice.palette}
            onChange={(event) => updateChoice({ ...choice, palette: event.target.value as PaletteId })}
            className="min-h-11 w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-text focus-visible:outline"
          >
            {PALETTES.map((palette) => (
              <option key={palette.id} value={palette.id}>{palette.label}</option>
            ))}
          </select>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-raised p-1" role="group" aria-label="Color mode">
            {(["dark", "light"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={choice.mode === mode}
                onClick={() => updateChoice({ ...choice, mode })}
                className={`min-h-11 rounded-md px-2 py-1.5 text-xs font-medium capitalize transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  choice.mode === mode ? "bg-accent text-accent-ink" : "text-muted hover:text-text"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </details>
    </aside>
  );
}
