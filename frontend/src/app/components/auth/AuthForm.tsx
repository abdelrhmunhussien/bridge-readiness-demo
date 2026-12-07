"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { signInWithPassword, signUpWithPassword } from "../../../lib/auth/session";
import { useT } from "../brand/i18n";

type Mode = "sign-in" | "sign-up";

const INPUT =
  "h-12 w-full rounded-xl border border-line bg-surface px-4 text-base text-text placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Email + password form for sign-in and sign-up. Messages come from a fixed list in lib/auth/session.ts. */
export default function AuthForm({ mode, notice }: { mode: Mode; notice?: string | null }) {
  const t = useT();
  const router = useRouter();
  const id = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = mode === "sign-in" ? await signInWithPassword(email, password) : await signUpWithPassword(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (result.needsConfirmation) {
      setSent(true);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  if (sent) {
    return (
      <div role="status" className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="text-lg font-semibold text-text">{t("Check your email")}</h2>
        <p className="mt-2 text-sm text-muted">
          {t("We sent you a confirmation link. Open it on this device to finish creating your account.")}
        </p>
        <Link href="/" className="mt-4 inline-block text-sm font-semibold text-accent underline-offset-4 hover:underline">
          {t("Back to BRIDGE")}
        </Link>
      </div>
    );
  }

  const isSignIn = mode === "sign-in";
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {notice && (
        <p role="status" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-text">
          {t(notice)}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-email`} className="text-sm font-semibold text-text">{t("Email")}</label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          dir="ltr"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={INPUT}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-password`} className="text-sm font-semibold text-text">{t("Password")}</label>
        <div className="relative">
          <input
            id={`${id}-password`}
            type={showPassword ? "text" : "password"}
            name="password"
            dir="ltr"
            autoComplete={isSignIn ? "current-password" : "new-password"}
            minLength={isSignIn ? undefined : 8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={`${INPUT} pe-12`}
            aria-invalid={error ? true : undefined}
            aria-describedby={[!isSignIn ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={t(showPassword ? "Hide password" : "Show password")}
            aria-pressed={showPassword}
            className="absolute inset-y-0 end-0 inline-flex w-12 items-center justify-center rounded-e-xl text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {showPassword ? <EyeOff aria-hidden className="h-[18px] w-[18px]" /> : <Eye aria-hidden className="h-[18px] w-[18px]" />}
          </button>
        </div>
        {!isSignIn && <p id={`${id}-hint`} className="text-xs text-muted">{t("At least 8 characters.")}</p>}
      </div>

      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-warn">
          {t(error)}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="inline-flex h-12 items-center justify-center rounded-xl bg-accent px-5 text-base font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {busy ? t(isSignIn ? "Signing in…" : "Creating your account…") : t(isSignIn ? "Sign in" : "Sign up")}
      </button>

      <p className="text-sm text-muted">
        {t(isSignIn ? "No account yet?" : "Already have an account?")}{" "}
        <Link
          href={isSignIn ? "/sign-up" : "/sign-in"}
          className="font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t(isSignIn ? "Sign up" : "Sign in")}
        </Link>
      </p>
    </form>
  );
}
