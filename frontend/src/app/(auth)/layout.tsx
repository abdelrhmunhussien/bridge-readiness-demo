import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import LanguageToggle from "../components/brand/LanguageToggle";
import Logo from "../components/brand/Logo";
import ThemeToggle from "../components/brand/ThemeToggle";
import T from "../components/brand/T";

export const metadata: Metadata = {
  title: "BRIDGE account",
  robots: { index: false, follow: false },
};

/** Shell for sign-in, sign-up, account and sign-out. Same brand header as the main app. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-ink text-text">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
        <Link
          href="/"
          className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Logo size={22} />
        </Link>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        {children}
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-muted">
        <T>This is a readiness measure, not a hiring prediction.</T>
      </footer>
    </div>
  );
}
