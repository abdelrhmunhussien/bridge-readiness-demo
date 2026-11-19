"use client";

// /proof: the evidence wallet. Reads the flow saved by the home page (lib/flowStore.ts).
// Shows API values as returned; the only number computed here is a count of approved
// items per trust level. Approvals are written back through writeFlow (flow items) or
// lib/approvedEvidence.ts (items approved elsewhere), so the report stays in sync.

import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { withApproval } from "../../../lib/bridgeClient";
import { readFlow, useFlow, writeFlow } from "../../../lib/flowStore";
import type { Schemas } from "../../../lib/api/client";
import AccountButton from "../auth/AccountButton";
import ApprovedElsewhere from "../bridge/ApprovedElsewhere";
import { ApiErrorNote } from "../bridge/flow";
import { READINESS_DISCLAIMER } from "../bridge/system";
import LanguageToggle from "../brand/LanguageToggle";
import Logo from "../brand/Logo";
import ThemeToggle from "../brand/ThemeToggle";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import AccountNav from "../trust/AccountNav";
import BadgesPanel from "./BadgesPanel";
import ClaimsWallet from "./ClaimsWallet";
import NotInCvYet from "./NotInCvYet";
import TrustLadder from "./TrustLadder";
import { useMissingFromCv } from "./useMissingFromCv";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const noop = () => () => {};

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-ink text-text">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
        <Link href="/" className={`rounded-lg ${FOCUS}`}>
          <Logo size={22} />
        </Link>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <AccountButton />
          <LanguageToggle />
          <ThemeToggle />
        </div>
        <AccountNav className="w-full" />
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}

function Heading() {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl"><T>Your proof</T></h1>
      <p className="mt-1.5 max-w-2xl text-sm text-muted sm:text-base">
        <T>BRIDGE shows how much of each claim is backed, never how good you are.</T>
      </p>
    </div>
  );
}

export default function ProofView() {
  const t = useT();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const { flow, approved, elsewhere, hasEvidence } = useFlow();
  const evidence = useMemo(() => flow?.evidence ?? [], [flow]);
  const claims = useMemo(() => evidence.filter((item) => item.sourceType === "cv" || item.sourceType === "manual"), [evidence]);
  const hasOtherSources = evidence.some((item) => item.sourceType !== "cv" && item.sourceType !== "manual");
  const { state, result, retry } = useMissingFromCv(evidence);
  const [blocked, setBlocked] = useState(false);

  const backings = useMemo(
    () => new Map<string, Schemas["ClaimBacking"]>((result?.claims ?? []).map((claim) => [claim.evidenceId, claim])),
    [result],
  );

  /** Only `userApproved` changes; the last report is cleared, as the home flow does. */
  function setApproval(id: string, value: boolean) {
    const current = readFlow();
    if (!current) return;
    const next = current.evidence.map((item) => (item.id === id ? withApproval(item, value) : item));
    setBlocked(!writeFlow({ evidence: next, analysis: null, links: [] }));
  }

  if (!mounted) {
    return (
      <Shell>
        <Heading />
        <div className="mt-8 space-y-4" aria-busy="true">
          <span className="sr-only">{t("Loading…")}</span>
          <div className="skeleton h-48 rounded-2xl" aria-hidden />
          <div className="skeleton h-64 rounded-2xl" aria-hidden />
        </div>
      </Shell>
    );
  }

  if (!hasEvidence) {
    return (
      <Shell>
        <Heading />
        <Link href="/" className={`mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink hover:brightness-110 ${FOCUS}`}>
          <T>Start with your CV</T> <ArrowRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
        </Link>
      </Shell>
    );
  }

  const checking = state.status === "loading" || (state.status === "idle" && evidence.length > 0);

  return (
    <Shell>
      <div className="animate-rise space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Heading />
          {checking && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted" role="status">
              <LoaderCircle aria-hidden className="h-4 w-4 animate-spin text-accent" /> <T>Checking your sources…</T>
            </span>
          )}
        </div>

        {state.status === "error" && <ApiErrorNote error={state.error} onRetry={retry} />}

        <TrustLadder approved={approved} />

        <ClaimsWallet claims={claims} backings={backings} checking={checking} onApprove={setApproval} blocked={blocked} />

        <NotInCvYet result={result} evidence={evidence} hasOtherSources={hasOtherSources} />

        {elsewhere.length > 0 ? (
          <ApprovedElsewhere items={elsewhere} />
        ) : (
          <section aria-labelledby="elsewhere-heading" className="rounded-2xl border border-dashed border-line p-4 sm:p-5">
            <h2 id="elsewhere-heading" className="text-base font-semibold text-text"><T>Evidence from interview practice and reviews</T></h2>
            <p className="mt-1 text-sm text-muted">
              <T>Nothing approved from interview practice or reviews yet.</T>{" "}
              <Link href="/interview" className={`font-semibold text-accent underline-offset-4 hover:underline ${FOCUS}`}><T>Practise an interview</T></Link>
            </p>
          </section>
        )}

        <BadgesPanel />

        <footer className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted"><T>{READINESS_DISCLAIMER}</T></p>
          <Link href="/?resume=1" className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent underline-offset-4 hover:underline ${FOCUS}`}>
            <ArrowLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" /> <T>Back to your report</T>
          </Link>
        </footer>
      </div>
    </Shell>
  );
}
