"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { signOut } from "../../../lib/auth/session";
import { useT } from "../../components/brand/i18n";
import AuthHeading from "../AuthHeading";

/** Visiting /sign-out ends the session in this browser, then offers the way back. */
export default function SignOutPage() {
  const t = useT();
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    void signOut().then(() => {
      if (active) setDone(true);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!done) return <p role="status" className="text-sm text-muted">{t("Signing out…")}</p>;
  return (
    <div role="status">
      <AuthHeading title="Sign out" subtitle="You are signed out." />
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/sign-in" className="font-semibold text-accent underline-offset-4 hover:underline">{t("Sign in")}</Link>
        <Link href="/" className="font-semibold text-accent underline-offset-4 hover:underline">{t("Continue without an account")}</Link>
      </div>
    </div>
  );
}
