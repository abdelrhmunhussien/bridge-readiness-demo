import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import AccountButton from "../components/auth/AccountButton";
import LanguageToggle from "../components/brand/LanguageToggle";
import Logo from "../components/brand/Logo";
import T from "../components/brand/T";
import ThemeToggle from "../components/brand/ThemeToggle";
import AccountNav from "../components/trust/AccountNav";

export const metadata: Metadata = {
  title: "BRIDGE",
  robots: { index: false, follow: false },
};

/** Shell for the trust and people pages: saved, shared, badges, mentors, reviews, mentor queue. */
export default function TrustLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-ink text-text">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
        <Link
          href="/"
          className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Logo size={22} />
        </Link>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <AccountButton />
          <LanguageToggle />
          <ThemeToggle />
        </div>
        <AccountNav className="w-full" />
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-muted">
        <T>This is a readiness measure, not a hiring prediction.</T>
      </footer>
    </div>
  );
}
