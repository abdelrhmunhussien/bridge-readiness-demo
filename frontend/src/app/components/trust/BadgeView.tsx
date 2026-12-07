"use client";

import { Award, CircleCheck, CircleX, Copy, History, Link2, Lock, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getBadge, setBadgeVisibility, type ApiError, type Schemas } from "../../../lib/api/client";
import { useSession } from "../../../lib/auth/session";
import { useLang, useT } from "../brand/i18n";
import TrustBadge from "../bridge/TrustBadge";
import { SOURCE_LABELS, StateChip } from "../bridge/system";
import { ApiErrorNotice, BTN_SECONDARY, CARD, LINK, Loading, shortDate } from "./ui";

type Badge = Schemas["BadgePage"];
type Load = { kind: "loading" } | { kind: "ready"; badge: Badge } | { kind: "error"; error: ApiError };

const STATUS: Record<Badge["status"], { label: string; icon: typeof CircleCheck; tone: "emerald" | "amber" | "rose" | "slate" }> = {
  active: { label: "Active", icon: CircleCheck, tone: "emerald" },
  renewal_due: { label: "Renewal due", icon: History, tone: "amber" },
  expired: { label: "Expired", icon: TriangleAlert, tone: "slate" },
  revoked: { label: "Revoked", icon: CircleX, tone: "rose" },
};

/**
 * Pilot badge page: scope, what it does not cover, evidence with trust levels, reviewer,
 * rubric version, dates, status and the "Pilot" label, all as returned by the API.
 * The visibility toggle is shown only when the API says this viewer is the holder
 * (`isHolder`); link viewers never see it.
 */
export default function BadgeView({ badgeId }: { badgeId: string }) {
  const t = useT();
  const lang = useLang();
  const session = useSession();
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [toggleError, setToggleError] = useState<ApiError | null>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await getBadge(badgeId);
    setState(result.error ? { kind: "error", error: result.error } : { kind: "ready", badge: result.data });
  }, [badgeId]);

  useEffect(() => {
    // Wait for the session so a private badge is requested with the holder's token.
    if (session.status === "loading") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, session.status]);

  async function onVisibility(visibility: Badge["visibility"]) {
    setBusy(true);
    setToggleError(null);
    const result = await setBadgeVisibility(badgeId, { visibility });
    setBusy(false);
    if (result.error) return setToggleError(result.error);
    setState({ kind: "ready", badge: result.data });
  }

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  }

  if (state.kind === "loading") return <Loading label="Loading badge…" />;
  if (state.kind === "error") {
    return (
      <div className="space-y-3">
        <ApiErrorNotice error={state.error} onRetry={state.error.status === 404 ? undefined : load} />
        {state.error.status === 404 && session.status !== "signed-in" && (
          <p className="text-sm text-muted">
            {t("A private badge can be seen only by its holder.")}{" "}
            <Link href="/sign-in" className={LINK}>{t("Sign in")}</Link>
          </p>
        )}
      </div>
    );
  }

  const { badge } = state;
  const status = STATUS[badge.status];

  return (
    <article className="space-y-5" aria-labelledby="badge-title">
      <header className={CARD}>
        <div className="flex flex-wrap items-center gap-2">
          {badge.pilot && (
            <span className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-accent">
              {t("Pilot")}
            </span>
          )}
          <StateChip icon={status.icon} tone={status.tone} label={status.label} />
        </div>
        <h1 id="badge-title" className="mt-3 flex items-start gap-2 text-2xl font-semibold tracking-tight text-text">
          <Award aria-hidden className="mt-1 h-6 w-6 shrink-0 text-accent" />
          <span dir="auto" className="min-w-0 break-words">{badge.scope.criterionLabel}</span>
        </h1>
        <p dir="auto" className="mt-1 break-words text-sm text-muted">
          {t("Skill evidence badge for")} {badge.scope.roleTitle} · {badge.scope.company}
        </p>
        {badge.statusReason && <p dir="auto" className="mt-3 text-sm text-warn">{badge.statusReason}</p>}
        {badge.appeal && (
          <p dir="auto" className="mt-1 text-sm text-muted">{t("Appeal")}: {badge.appeal}</p>
        )}
        <p className="mt-4 text-xs text-muted">{t(badge.disclaimer)}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className={CARD} aria-labelledby="badge-scope">
          <h2 id="badge-scope" className="text-sm font-semibold text-text">{t("Scope")}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">{t("Role")}</dt>
            <dd dir="auto" className="break-words text-text">{badge.scope.roleTitle}</dd>
            <dt className="text-muted">{t("Employer")}</dt>
            <dd dir="auto" className="break-words text-text">{badge.scope.company}</dd>
            <dt className="text-muted">{t("Criterion")}</dt>
            <dd dir="auto" className="break-words text-text">{badge.scope.criterionLabel}</dd>
            <dt className="text-muted">{t("Requirement set")}</dt>
            <dd className="text-text">v{badge.scope.requirementVersion}</dd>
          </dl>
        </section>
        <section className={CARD} aria-labelledby="badge-not">
          <h2 id="badge-not" className="text-sm font-semibold text-text">{t("Does not cover")}</h2>
          <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-muted">
            {badge.notCovered.map((item) => <li key={item} dir="auto" className="break-words">{t(item)}</li>)}
          </ul>
        </section>
      </div>

      <section className={CARD} aria-labelledby="badge-evidence">
        <h2 id="badge-evidence" className="text-sm font-semibold text-text">{t("Evidence")}</h2>
        <ul className="mt-3 space-y-2.5">
          {badge.evidence.map((item) => (
            <li key={item.id} className="rounded-xl border border-line p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <TrustBadge level={item.trustLevel} size="xs" />
                <span className="text-xs text-muted">{t("Source")}: {t(SOURCE_LABELS[item.sourceType])}</span>
              </div>
              <p dir="auto" className="mt-2 break-words text-sm font-medium text-text">{item.claim}</p>
              <p dir="auto" className="mt-1 text-xs text-muted">{t("Reviewer")}: {item.reviewer}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={CARD} aria-labelledby="badge-record">
        <h2 id="badge-record" className="text-sm font-semibold text-text">{t("Record")}</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">{t("Reviewer")}</dt>
          <dd dir="auto" className="break-words text-text">{badge.reviewer}</dd>
          <dt className="text-muted">{t("Rubric version")}</dt>
          <dd className="font-mono text-text">{badge.rubricVersion}</dd>
          <dt className="text-muted">{t("Issued on")}</dt>
          <dd className="text-text">{shortDate(badge.issuedOn, lang)}</dd>
          <dt className="text-muted">{t("Expires on")}</dt>
          <dd className="text-text">{shortDate(badge.expiresOn, lang)}</dd>
          {badge.revokedOn && (
            <>
              <dt className="text-muted">{t("Revoked on")}</dt>
              <dd className="text-text">{shortDate(badge.revokedOn, lang)}</dd>
            </>
          )}
          <dt className="text-muted">{t("Status")}</dt>
          <dd className="text-text">{t(status.label)}</dd>
        </dl>
      </section>

      <section className={CARD} aria-labelledby="badge-share">
        <h2 id="badge-share" className="text-sm font-semibold text-text">{t("Sharing")}</h2>
        <p className="mt-1 flex items-center gap-2 text-sm text-text">
          {badge.visibility === "private" ? <Lock aria-hidden className="h-4 w-4" /> : <Link2 aria-hidden className="h-4 w-4" />}
          {badge.visibility === "private"
            ? t("Private: only you can open this page.")
            : t("Anyone with the link can open this page.")}
        </p>
        {badge.isHolder && (
          <fieldset className="mt-4">
            <legend className="text-xs text-muted">{t("Visibility (badge holder only)")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["private", "link"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={badge.visibility === value}
                  disabled={busy || badge.visibility === value}
                  onClick={() => onVisibility(value)}
                  className={`${BTN_SECONDARY} aria-pressed:border-accent/60 aria-pressed:bg-accent/10`}
                >
                  {value === "private" ? t("Private") : t("Anyone with the link")}
                </button>
              ))}
            </div>
            {toggleError && <div className="mt-3"><ApiErrorNotice error={toggleError} /></div>}
          </fieldset>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={onCopy} className={BTN_SECONDARY}>
            <Copy aria-hidden className="h-4 w-4" /> {t("Copy link")}
          </button>
          <span role="status" aria-live="polite" className="text-sm text-muted">
            {copied === "done" && t("Link copied.")}
            {copied === "failed" && t("Copy did not work. Copy the address from your browser.")}
          </span>
        </div>
      </section>
    </article>
  );
}
