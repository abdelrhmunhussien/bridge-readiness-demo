"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import type { ApiError } from "../../../lib/api/client";
import { useRole, useSession, type Role } from "../../../lib/auth/session";
import { useT } from "../brand/i18n";

// Shared pieces for the trust and people screens (saved, shared, badges, mentors,
// reviews, mentor queue). Every value shown comes from the API as returned.

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export const BTN_PRIMARY =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:brightness-110 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
export const BTN_SECONDARY =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-4 py-2 text-sm font-semibold text-text transition-colors hover:bg-raised motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
export const BTN_QUIET =
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-warn/40 px-4 py-2 text-sm font-semibold text-warn transition-colors hover:bg-warn/10 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
export const LINK = `font-semibold text-accent underline-offset-4 hover:underline ${FOCUS}`;
export const CARD = "rounded-2xl border border-line bg-surface p-5";
export const INPUT =
  `min-h-11 w-full rounded-xl border border-line bg-ink px-3 py-2 text-sm text-text placeholder:text-muted ${FOCUS}`;

export const SAVING_NOT_CONFIGURED = "Saving is not configured.";

/** True when the backend has no storage yet: show saving as unavailable, not broken. */
export function isSavingUnavailable(error: ApiError): boolean {
  return error.status === 503 && error.detail === SAVING_NOT_CONFIGURED;
}

/** Shows the API's `detail` as it is, plus a short next step for the status. */
export function ApiErrorNotice({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const t = useT();
  let hint: ReactNode = null;
  if (error.status === 401) {
    hint = <Link href="/sign-in" className={LINK}>{t("Sign in")}</Link>;
  } else if (error.status === 403) {
    hint = t("Your account does not have access to this page.");
  } else if (error.status === 429) {
    hint = error.retryAfter
      ? `${t("Try again in")} ${error.retryAfter} ${t("seconds.")}`
      : t("Please wait a moment and try again.");
  } else if (isSavingUnavailable(error)) {
    hint = t("Saving is unavailable on this server for now. Everything else still works.");
  }
  return (
    <div role="alert" className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
      <p dir="auto" className="font-medium text-warn">{error.detail}</p>
      {hint && <p className="mt-1.5 text-muted">{hint}</p>}
      {onRetry && error.status !== 401 && error.status !== 403 && (
        <button type="button" onClick={onRetry} className={`${BTN_SECONDARY} mt-3`}>{t("Try again")}</button>
      )}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  const t = useT();
  return <p role="status" aria-live="polite" className="text-sm text-muted">{t(label)}</p>;
}

export function Empty({ title, body }: { title: string; body?: string }) {
  const t = useT();
  return (
    <div className="rounded-2xl border border-dashed border-line p-5 text-sm">
      <p className="font-semibold text-text">{t(title)}</p>
      {body && <p className="mt-1 text-muted">{t(body)}</p>}
    </div>
  );
}

export function SignInPrompt({ message }: { message: string }) {
  const t = useT();
  return (
    <div className={CARD}>
      <p className="text-sm text-text">{t(message)}</p>
      <Link href="/sign-in" className={`${BTN_PRIMARY} mt-4`}>{t("Sign in")}</Link>
      <p className="mt-3 text-xs text-muted">{t("You can still use BRIDGE without an account.")}</p>
    </div>
  );
}

export function PageHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useT();
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">{t(title)}</h1>
      {subtitle && <p className="mt-2 max-w-2xl text-sm text-muted">{t(subtitle)}</p>}
    </div>
  );
}

/**
 * Renders children only for a signed-in user (and, when `roles` is set, only for those
 * roles from /api/me). Otherwise the right prompt: sign in, sign-in unavailable, or
 * `wrongRole`. The API still decides access; this only avoids calls that would fail.
 */
export function SignedInGate({
  signInMessage,
  roles,
  wrongRole,
  children,
}: {
  signInMessage: string;
  roles?: readonly Role[];
  wrongRole?: string;
  children: (role: Role) => ReactNode;
}) {
  const t = useT();
  const session = useSession();
  const role = useRole();
  if (session.status === "loading") return <Loading label="Checking your account…" />;
  if (session.status === "unavailable") {
    return <Empty title="Sign-in is not available right now." body="You can still use BRIDGE without an account." />;
  }
  if (session.status === "signed-out" || role.status === "signed-out") return <SignInPrompt message={signInMessage} />;
  if (role.status === "loading") return <Loading label="Checking your account…" />;
  if (role.status === "error") return <ApiErrorNotice error={role.error} />;
  if (roles && !roles.includes(role.role)) {
    return (
      <div className={CARD}>
        <p className="text-sm font-semibold text-text">{t(wrongRole ?? "Your account does not have access to this page.")}</p>
        <Link href="/account" className={`${LINK} mt-3 inline-block text-sm`}>{t("Your account")}</Link>
      </div>
    );
  }
  return <>{children(role.role)}</>;
}

const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A date from an ISO string as returned (shown in UTC); the raw value when it does not parse. */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(date.getTime()) ? iso : dateTime.format(date);
}
