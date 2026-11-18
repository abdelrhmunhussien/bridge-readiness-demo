"use client";

import { setLang, useLang, useT } from "./i18n";

/** English / Arabic switch. Sets <html lang> and dir, and remembers the choice. */
export default function LanguageToggle({ className = "" }: { className?: string }) {
  const lang = useLang();
  const t = useT();
  const next = lang === "ar" ? "en" : "ar";
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      lang={next}
      aria-label={t(next === "ar" ? "Switch to Arabic" : "Switch to English")}
      className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-line px-3 text-sm font-semibold text-muted transition-colors hover:bg-raised hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      {next === "ar" ? "عربي" : "EN"}
    </button>
  );
}
