"use client";

import Link from "next/link";
import { UserRound } from "lucide-react";

import { useRole, useSession, type Role } from "../../../lib/auth/session";
import { useT } from "../brand/i18n";

export const ROLE_LABEL: Record<Role, string> = { learner: "Learner", mentor: "Mentor", company: "Company" };

const BUTTON =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-line px-3 text-sm font-semibold text-muted transition-colors hover:bg-raised hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Header button: "Sign in" when signed out, otherwise the role label from /api/me
 * linking to the account page. Hidden when sign-in is not configured, so the
 * anonymous flow looks exactly as before.
 */
export default function AccountButton({ className = "" }: { className?: string }) {
  const t = useT();
  const session = useSession();
  const role = useRole();

  if (session.status === "unavailable") return null;
  if (session.status === "loading") {
    return <span aria-hidden className={`${BUTTON} invisible ${className}`}>{t("Sign in")}</span>;
  }
  if (session.status === "signed-out") {
    return (
      <Link href="/sign-in" className={`${BUTTON} ${className}`}>
        {t("Sign in")}
      </Link>
    );
  }
  const label = role.status === "ready" ? t(ROLE_LABEL[role.role]) : t("Account");
  return (
    <Link href="/account" className={`${BUTTON} ${className}`} aria-label={`${t("Your account")}: ${label}`}>
      <UserRound aria-hidden className="h-[18px] w-[18px]" />
      <span>{label}</span>
    </Link>
  );
}
