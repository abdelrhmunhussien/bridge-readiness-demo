"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { signOut, useRole, useSession } from "../../../lib/auth/session";
import { ROLE_LABEL } from "../../components/auth/AccountButton";
import { useT } from "../../components/brand/i18n";
import AccountNav from "../../components/trust/AccountNav";
import AuthHeading from "../AuthHeading";

const LINK = "font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Who is signed in and their role (from /api/me only), with a sign-out button. */
export default function AccountPage() {
  const t = useT();
  const router = useRouter();
  const session = useSession();
  const role = useRole();
  const [busy, setBusy] = useState(false);

  async function onSignOut() {
    setBusy(true);
    await signOut();
    router.replace("/sign-in?notice=signed_out");
    router.refresh();
  }

  if (session.status === "loading") {
    return <p role="status" className="text-sm text-muted">{t("Checking your account…")}</p>;
  }
  if (session.status === "unavailable") {
    return <p role="status" className="text-sm text-muted">{t("Sign-in is not available right now.")}</p>;
  }
  if (session.status === "signed-out") {
    return (
      <div>
        <AuthHeading title="Your account" subtitle="You are signed out." />
        <Link href="/sign-in" className={LINK}>{t("Sign in")}</Link>
      </div>
    );
  }

  return (
    <div>
      <AuthHeading title="Your account" />
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-2xl border border-line bg-surface p-6 text-sm">
        <dt className="text-muted">{t("Signed in as")}</dt>
        <dd dir="ltr" className="break-all text-start font-medium text-text">{session.user.email ?? "—"}</dd>
        <dt className="text-muted">{t("Role")}</dt>
        <dd className="font-medium text-text" aria-live="polite">
          {role.status === "ready" && t(ROLE_LABEL[role.role])}
          {role.status === "loading" && t("Checking your account…")}
          {role.status === "error" && <span className="text-warn">{role.error.detail || t("Your role could not be loaded.")}</span>}
          {role.status === "signed-out" && t("You are signed out.")}
        </dd>
      </dl>
      <p className="mt-3 text-xs text-muted">
        {t("Your role is set by BRIDGE, not by you. Mentor and company accounts are set up by invitation.")}
      </p>
      <AccountNav className="mt-6" />
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={onSignOut}
          disabled={busy}
          aria-busy={busy}
          className="inline-flex h-12 items-center justify-center rounded-xl border border-line px-5 text-base font-semibold text-text transition-colors hover:bg-raised disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {busy ? t("Signing out…") : t("Sign out")}
        </button>
        <Link href="/" className={LINK}>{t("Back to BRIDGE")}</Link>
      </div>
    </div>
  );
}
