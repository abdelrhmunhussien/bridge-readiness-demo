"use client";

// /path: the career progression page. Reads the flow saved by the home page
// (lib/flowStore.ts) and shows, in order: where you are, the one gap to close first
// and its plan, what closing it would change, where your bridge extends, and the two
// lenses. Every number is from /api/analyze, /api/score, /api/progression or
// /api/opportunities as returned; this page computes none.

import Link from "next/link";
import { ArrowLeft, Compass, Route } from "lucide-react";
import { useMemo, useState } from "react";

import { analyzeRole } from "../../../lib/bridgeClient";
import { useFlow, writeFlow, type FlowSnapshot } from "../../../lib/flowStore";
import type { AnalyzeResponse, CandidateProfile, EvidenceItem } from "../../../lib/contract";
import AccountButton from "../auth/AccountButton";
import FlowLinks from "../bridge/FlowLinks";
import RequirementUpdates from "../bridge/RequirementUpdates";
import { fill } from "../bridge/flow";
import { READINESS_DISCLAIMER, TRUST_META } from "../bridge/system";
import LanguageToggle from "../brand/LanguageToggle";
import Logo from "../brand/Logo";
import ThemeToggle from "../brand/ThemeToggle";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { MarketPlanSection } from "../skills/MarketPlan";
import BridgeExtends from "./BridgeExtends";
import BridgeSpan from "./BridgeSpan";
import GapPlan from "./GapPlan";
import GapWhatIf from "./GapWhatIf";
import PathLenses from "./PathLenses";
import WhereYouAre from "./WhereYouAre";
import { LINK_BUTTON, LINK_TEXT, SectionHeading } from "./ui";
import { useGapScenarios, useProgression } from "./usePathData";

const REPORT_HREF = "/?resume=1";

/** The analysed report in the flow, or null when no role has been analysed yet. */
function analysedReport(flow: FlowSnapshot | null): AnalyzeResponse | null {
  const analysis = flow?.analysis;
  if (!analysis || !("role" in analysis) || !analysis.role?.roleId) return null;
  return analysis;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-clip bg-ink text-text">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
        <Link href="/" className="rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <Logo size={22} />
        </Link>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <AccountButton />
          <LanguageToggle />
          <ThemeToggle />
        </div>
        <FlowLinks className="w-full" />
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-5xl border-t border-line px-4 py-6 text-center text-xs text-muted sm:px-6">
        <T>{READINESS_DISCLAIMER}</T>
      </footer>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="mt-8 rounded-2xl border border-dashed border-line bg-surface p-6 sm:p-8">
      <h2 className="text-lg font-semibold text-text"><T>Choose a role first</T></h2>
      <p className="mt-1.5 max-w-xl text-sm text-muted">
        <T>Your path starts from one analysed role. Go back to your report, choose a role and let BRIDGE link your evidence to it.</T>
      </p>
      <Link
        href={REPORT_HREF}
        className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <T>Choose a role</T>
      </Link>
    </div>
  );
}

function PathSkeleton() {
  return (
    <div className="mt-8 space-y-6" aria-busy="true">
      <span className="sr-only" role="status"><T>Loading…</T></span>
      <div className="skeleton h-44 rounded-2xl" aria-hidden />
      <div className="skeleton h-56 rounded-2xl" aria-hidden />
      <div className="skeleton h-40 rounded-2xl" aria-hidden />
    </div>
  );
}

function PathBody({
  report,
  flow,
  profile,
  approved,
}: {
  report: AnalyzeResponse;
  flow: FlowSnapshot;
  profile: CandidateProfile;
  approved: EvidenceItem[];
}) {
  const t = useT();
  const roleId = report.role.roleId;
  const links = flow.links;
  const gap = report.views.topGap;
  const maxWeight = Math.max(0, ...report.views.criteria.map((c) => c.weight));
  const [targetRoleId, setTargetRoleId] = useState<string | null>(null);
  const [recheckError, setRecheckError] = useState<string | null>(null);
  const current = useMemo(() => ({ roleId, evidence: approved, links }), [roleId, approved, links]);

  // The role's requirements changed since this analysis: re-run /api/analyze with the
  // same profile and approved evidence, and save the new report and links to the flow.
  async function recheck() {
    setRecheckError(null);
    try {
      const result = await analyzeRole({ roleId, profile, evidence: approved });
      writeFlow({ analysis: result, links: result.links, roleId });
    } catch {
      setRecheckError(t("The re-check could not be completed. Please try again."));
    }
  }

  const [progressionState, retryProgression] = useProgression(roleId, approved, links, targetRoleId);
  const [scenarios, retryScenarios] = useGapScenarios(roleId, profile, approved, links, gap);

  // Span stops: labels and numbers exactly as the API returned them.
  const first = scenarios[0];
  const gapDetail =
    first?.result.status === "ready"
      ? fill(t("Readiness {score} at {level}"), { score: first.result.data.views.readiness.score, level: t(TRUST_META[first.level].label) })
      : undefined;
  // "Next role": the first internship or entry-level role in the order returned; an
  // experienced role only when the list has nothing else (then labelled as such).
  const progressionRoles = progressionState.status === "ready" ? progressionState.data.roles : [];
  const nextRole = progressionRoles.find((r) => r.type !== "experienced_job") ?? progressionRoles[0];

  return (
    <div className="space-y-12">
      <RequirementUpdates roleId={roleId} analysedVersion={report.ruleVersions.requirementSet} onRecheck={recheck} />
      {recheckError && <p role="alert" className="text-sm text-warn">{recheckError}</p>}
      <BridgeSpan
        now={{ title: report.role.title, detail: fill(t("Readiness {score}"), { score: report.views.readiness.score }) }}
        gap={{ title: gap?.label ?? t("No gap returned"), detail: gapDetail }}
        next={
          nextRole
            ? {
                title: nextRole.type === "experienced_job" ? `${nextRole.title} · ${t("Experienced role")}` : nextRole.title,
                detail: fill(t("Readiness ~{score}, estimate"), { score: nextRole.readiness.score }),
              }
            : null
        }
      />
      <WhereYouAre analysis={report} targetFamily={flow.targetFamily} />
      <GapPlan gap={gap} maxWeight={maxWeight} evidence={approved} />
      <MarketPlanSection
        evidence={approved}
        roleId={roleId}
        headingId="path-market-heading"
        heading={
          <SectionHeading id="path-market-heading" step={3} title="What the market asks for next">
            <T>Skills from checked postings and recorded market sources, grouped for everyone, your lane and this role.</T>{" "}
            <Link href="/skills" className={LINK_TEXT}><T>See all your skills by track</T></Link>{" · "}
            <Link href="/coach" className={LINK_TEXT}><T>Progression coach</T></Link>
          </SectionHeading>
        }
      />
      <GapWhatIf gap={gap} scenarios={scenarios} onRetry={retryScenarios} />
      <BridgeExtends state={progressionState} onRetry={retryProgression} />
      <PathLenses current={current} targetRoleId={targetRoleId} onTargetChange={setTargetRoleId} />
    </div>
  );
}

export default function PathView() {
  const { flow, approved, ready } = useFlow();
  const report = analysedReport(flow);
  const profile = flow?.profile ?? null;

  return (
    <Shell>
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-accent">
        <Route aria-hidden className="h-4 w-4" /> <T>Career progression</T>
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl"><T>Your path</T></h1>
      <p className="mt-1.5 max-w-2xl text-sm text-muted">
        <T>Where you are, the one gap to close first, what to do about it, and where your evidence already carries you.</T>
      </p>

      {!ready ? (
        <PathSkeleton />
      ) : report && flow && profile ? (
        <div className="mt-8">
          <PathBody key={report.role.roleId} report={report} flow={flow} profile={profile} approved={approved} />
        </div>
      ) : (
        <EmptyState />
      )}

      <div className="mt-12 flex flex-wrap gap-3">
        <Link href={REPORT_HREF} className={LINK_BUTTON}>
          <ArrowLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" /> <T>Back to your report</T>
        </Link>
        <Link href="/coach" className={LINK_BUTTON}>
          <Compass aria-hidden className="h-4 w-4" /> <T>Progression coach</T>
        </Link>
      </div>
    </Shell>
  );
}
