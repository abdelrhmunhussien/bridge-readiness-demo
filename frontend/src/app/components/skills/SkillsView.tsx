"use client";

// /skills: the student's skills grouped under tracks, explored interactively, plus the full
// market-based plan. Reads the approved evidence from the flow (lib/flowStore.ts) and sends
// it exactly as stored to POST /api/skills/profile and POST /api/progression/market-plan;
// GET /api/skills/map gives names, summaries, posting counts and sources. Nothing is
// computed here. Dev only: `?mock=1` uses the synthetic fixture (lib/api/skills.ts).

import { ArrowLeft, ArrowRight, FlaskConical, Shapes } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import type { SkillStep } from "../../../lib/api/skills";
import type { EvidenceItem } from "../../../lib/contract";
import AccountButton from "../auth/AccountButton";
import FlowLinks from "../bridge/FlowLinks";
import { ApiErrorNote, fill } from "../bridge/flow";
import { READINESS_DISCLAIMER, SOURCE_LABELS } from "../bridge/system";
import TrustBadge from "../bridge/TrustBadge";
import LanguageToggle from "../brand/LanguageToggle";
import Logo from "../brand/Logo";
import ThemeToggle from "../brand/ThemeToggle";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { LINK_BUTTON } from "../path/ui";
import { MarketPlanView, MarketUpdated } from "./MarketPlan";
import TrackExplorer from "./TrackExplorer";
import { FOCUS } from "./ui";
import { useChosenSkills, useMarketPlan, useSkillsEvidence, useSkillsMap, useSkillsProfile } from "./useSkillsData";

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-clip bg-ink text-text">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
        <Link href="/" className={`rounded-lg ${FOCUS}`}>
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

function Heading() {
  return (
    <div>
      <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-accent">
        <Shapes aria-hidden className="h-4 w-4" /> <T>Skill tracks</T>
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl"><T>Your skills</T></h1>
      <p className="mt-1.5 max-w-2xl text-sm text-muted">
        <T>The skills found in your CV, LinkedIn, GitHub and other sources, grouped by track, and what the market asks for next.</T>
      </p>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-8 space-y-4" aria-busy="true">
      <span className="sr-only" role="status"><T>Loading…</T></span>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} aria-hidden className="skeleton h-20 rounded-2xl" />)}
      </div>
    </div>
  );
}

function MockBanner() {
  return (
    <p role="note" className="mb-6 flex items-start gap-2 rounded-xl border border-dashed border-warn/50 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">
      <FlaskConical aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <span><T>Synthetic mock data for local development (?mock=1). Not real postings, skills or evidence.</T></span>
    </p>
  );
}

function Unmatched({ ids, evidenceById }: { ids: string[]; evidenceById: ReadonlyMap<string, EvidenceItem> }) {
  const t = useT();
  if (!ids.length) return null;
  return (
    <section aria-labelledby="unmatched-heading" className="rounded-2xl border border-dashed border-line p-4 sm:p-5">
      <h2 id="unmatched-heading" className="text-base font-semibold text-text"><T>Not matched to a track</T></h2>
      <p className="mt-1 text-sm text-muted"><T>These approved items did not match any skill in the reviewed tracks. They still count as evidence on your proof page.</T></p>
      <ul className="mt-3 space-y-2">
        {ids.map((id) => {
          const item = evidenceById.get(id);
          return (
            <li key={id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-line bg-surface p-3">
              {item ? (
                <>
                  <span className="min-w-0">
                    <span dir="auto" className="block break-words text-sm font-medium text-text">{item.claim}</span>
                    <span className="text-xs text-muted"><T>{SOURCE_LABELS[item.sourceType] ?? item.sourceType}</T></span>
                  </span>
                  <TrustBadge level={item.trustLevel} size="xs" />
                </>
              ) : (
                <span className="text-sm text-muted">{t("Evidence item")} <span dir="auto" className="break-all font-mono text-xs">{id}</span></span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const NO_STEPS: SkillStep[] = [];

export default function SkillsView() {
  const t = useT();
  const { ready, mock, approved, all, roleId } = useSkillsEvidence();
  const hasEvidence = all.length > 0;
  const enabled = ready && hasEvidence;
  const [mapState, retryMap] = useSkillsMap();
  const [profile, retryProfile] = useSkillsProfile(approved, enabled);
  const [category, setCategory] = useState<string | null>(null);
  const { chosen, toggle, blocked } = useChosenSkills(mock);
  const [plan, retryPlan] = useMarketPlan(approved, category, roleId, chosen, enabled);

  const map = mapState.status === "ready" ? mapState.data : null;
  const categories = useMemo(() => new Map((map?.categories ?? []).map((c) => [c.id, c])), [map]);
  const evidenceById = useMemo(() => new Map(all.map((item) => [item.id, item])), [all]);
  const planData = plan.status === "ready" ? plan.data : null;
  const planSteps = useMemo(() => {
    const steps = new Map<string, SkillStep>();
    for (const step of planData?.steps ?? NO_STEPS) steps.set(step.id, step);
    return steps;
  }, [planData]);
  const emergingIds = useMemo(() => new Set((planData?.groups.emerging ?? []).map((s) => s.id)), [planData]);

  return (
    <Shell>
      {mock && <MockBanner />}
      <Heading />

      {!ready ? (
        <Skeleton />
      ) : !hasEvidence ? (
        <div className="mt-8 rounded-2xl border border-dashed border-line bg-surface p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-text"><T>No skills to show yet</T></h2>
          <p className="mt-1.5 max-w-xl text-sm text-muted"><T>Add your CV and approve your claims. BRIDGE then groups your skills under tracks.</T></p>
          <Link href="/" className={`mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink hover:brightness-110 ${FOCUS}`}>
            <T>Start with your CV</T> <ArrowRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-12">
          <div className="space-y-2">
            {planData && <MarketUpdated iso={planData.marketUpdatedOn} />}
            {approved.length === 0 && (
              <p className="text-sm text-muted">
                <T>None of your claims is approved yet, so no skill counts.</T>{" "}
                <Link href="/proof" className={`font-semibold text-accent underline-offset-4 hover:underline ${FOCUS}`}><T>Review them on your proof page</T></Link>
              </p>
            )}
          </div>

          {mapState.status === "error" && <ApiErrorNote error={mapState.error} onRetry={retryMap} />}

          {profile.status === "loading" && <Skeleton />}
          {profile.status === "error" && <ApiErrorNote error={profile.error} onRetry={retryProfile} />}
          {profile.status === "ready" && (
            <>
              {profile.data.tracks.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-muted"><T>No track was returned for your evidence.</T></p>
              ) : (
                <TrackExplorer
                  tracks={profile.data.tracks}
                  categories={categories}
                  evidenceById={evidenceById}
                  planSteps={planSteps}
                  emergingIds={emergingIds}
                />
              )}
              <Unmatched ids={profile.data.unmatchedEvidenceIds} evidenceById={evidenceById} />
            </>
          )}

          <MarketPlanView
            state={plan}
            onRetry={retryPlan}
            map={map}
            category={category}
            onCategory={setCategory}
            roleAnalysed={!!roleId}
            chosen={chosen}
            onToggleChosen={toggle}
            saveBlocked={blocked}
            headingId="market-plan-heading"
            heading={
              <div>
                <h2 id="market-plan-heading" className="text-lg font-semibold text-text"><T>Your market plan</T></h2>
                <p className="mt-1 max-w-2xl text-sm text-muted"><T>What employers ask for, from checked postings and recorded market sources, and the next steps that would add the most.</T></p>
              </div>
            }
          />

          <p className="text-xs text-muted">
            {map && fill(t("Skill map {version}, review status {status}. It does not change your readiness score."), { version: map.version, status: map.reviewStatus })}
            {profile.status === "ready" && ` ${fill(t("Rules {version}"), { version: profile.data.ruleVersion })}`}
          </p>
        </div>
      )}

      <div className="mt-12">
        <Link href="/?resume=1" className={LINK_BUTTON}>
          <ArrowLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" /> <T>Back to your report</T>
        </Link>
      </div>
    </Shell>
  );
}
