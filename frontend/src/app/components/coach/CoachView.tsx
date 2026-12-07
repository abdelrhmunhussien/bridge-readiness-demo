"use client";

// /coach: the progression coach. A fixed, bilingual learning guide from GET /api/coach:
// 01 core skills first, 02 choose one lane, 03 that lane's skills and one proof artifact.
// A learning guide, not a score. With evidence in the flow (lib/flowStore.ts) each skill
// also shows have/missing and its trust level exactly as POST /api/skills/profile returns
// them, the chosen lane is kept in the flow (`coachLaneId`), and below the lane come
// "New in the market", "Add to your plan" and "Your next steps" exactly as
// POST /api/progression/market-plan returns them for that lane. Nothing is computed here.

import { ArrowLeft, ArrowRight, Check, Compass, FileCheck2, FlaskConical, Footprints, Layers, ShieldAlert, Target, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { getCoach, type ApiError } from "../../../lib/api/client";
import type { Schemas } from "../../../lib/api/client";
import type { MarketPlanResponse, ProfileSkill, SkillsMapSkill } from "../../../lib/api/skills";
import { useFlow, writeFlow } from "../../../lib/flowStore";
import AccountButton from "../auth/AccountButton";
import FlowLinks from "../bridge/FlowLinks";
import { ApiErrorNote, fill, safeCall } from "../bridge/flow";
import { TRUST_META, cx } from "../bridge/system";
import LanguageToggle from "../brand/LanguageToggle";
import Logo from "../brand/Logo";
import ThemeToggle from "../brand/ThemeToggle";
import { useLang, useT, type Lang } from "../brand/i18n";
import T from "../brand/T";
import { AddToggle, EmergingRow, Group, MarketUpdated, StepRow } from "../skills/MarketPlan";
import { PostingsLine } from "../skills/SkillDetail";
import { CHIP_STYLE, FOCUS, LadderKey, LevelMark, SkillPill, chipKey, pickLabel } from "../skills/ui";
import { useChosenSkills, useMarketPlan, useSkillsEvidence, useSkillsMap, useSkillsProfile, type Loadable } from "../skills/useSkillsData";

type CoachPlan = Schemas["CoachPlan"];
type CoachLayer = Schemas["CoachLayer"];
type CoachSkill = Schemas["CoachSkill"];
type Mine = Pick<ProfileSkill, "status" | "bestTrustLevel">;

const LINK_BUTTON = cx(
  "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-text transition-colors hover:bg-raised motion-reduce:transition-none",
  FOCUS,
);

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-clip bg-ink text-text">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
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
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-6xl border-t border-line px-4 py-6 text-center text-xs text-muted sm:px-6">
        <T>A learning guide, not a readiness score or a hiring prediction.</T>
      </footer>
    </div>
  );
}

function useCoach(): [Loadable<CoachPlan>, () => void] {
  const [state, setState] = useState<Loadable<CoachPlan>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      setState({ status: "loading" });
      const result = await safeCall(() => getCoach({ signal: ctrl.signal }));
      if (!result) return;
      setState(result.error ? { status: "error", error: result.error as ApiError } : { status: "ready", data: result.data });
    })();
    return () => ctrl.abort();
  }, [attempt]);
  return [state, () => setAttempt((n) => n + 1)];
}

const layerLabel = (layer: CoachLayer, lang: Lang) => (lang === "ar" ? layer.labelAr : layer.label);
const layerText = (layer: CoachLayer, lang: Lang) => (lang === "ar" ? layer.descriptionAr : layer.description);

function StepNumber({ n, strong = false }: { n: string; strong?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-semibold",
        strong ? "border-accent/30 bg-accent/10 text-accent" : "border-line bg-raised text-muted",
      )}
    >
      {n}
    </span>
  );
}

function DemandBadge({ demand }: { demand: CoachSkill["demand"] }) {
  const high = demand === "high";
  return (
    <span className={cx(
      "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
      high ? "border-accent/40 bg-accent/10 text-accent" : "border-line bg-raised text-muted",
    )}>
      <T>{high ? "High demand" : "Medium demand"}</T>
    </span>
  );
}

/** Have/missing and trust level, as the profile returned them: icon + text + shape, never colour alone. */
function MineChip({ mine }: { mine: Mine }) {
  const t = useT();
  const key = chipKey(mine.status, mine.bestTrustLevel);
  const text = key === "missing" ? t(mine.status === "have" ? "Have, level not returned" : "Not in your evidence yet") : t(TRUST_META[key].label);
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", CHIP_STYLE[key])}>
      <LevelMark status={mine.status} level={mine.bestTrustLevel} className="h-3 w-3" />
      <span aria-hidden>{text}</span>
    </span>
  );
}

function SkillCard({ skill, mine }: { skill: CoachSkill; mine?: Mine }) {
  const lang = useLang();
  return (
    <li className={cx("flex h-full flex-col rounded-xl border bg-surface p-4", mine?.status === "have" ? "border-accent/40" : "border-line")}>
      <div className="flex items-start justify-between gap-2">
        <h4 dir="auto" className="min-w-0 break-words text-sm font-semibold text-text">{lang === "ar" ? skill.labelAr : skill.label}</h4>
        <DemandBadge demand={skill.demand} />
      </div>
      {mine && <div className="mt-2"><MineChip mine={mine} /></div>}
      <p className="mt-auto pt-3 text-[11px] leading-relaxed text-muted">
        <PostingsLine checked={skill.checkedPostings} total={skill.totalCheckedPostings} kind={skill.checkedPostings > 0 ? "postings" : "market_sources"} />
        {" · "}<T>{skill.scope === "cross-role" ? "Cross-role" : "Role-specific"}</T>
      </p>
    </li>
  );
}

function ProofCard({ layer, mentorLink = false }: { layer: CoachLayer; mentorLink?: boolean }) {
  const lang = useLang();
  return (
    <aside className="flex h-full flex-col rounded-xl border border-accent/30 bg-accent/[0.06] p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-accent">
        <FileCheck2 aria-hidden className="h-4 w-4" /> <T>Proof to build</T>
      </h3>
      <p dir="auto" className="mt-2 text-sm leading-relaxed text-text">{lang === "ar" ? layer.proofArtifact.ar : layer.proofArtifact.en}</p>
      <p className="mt-3 text-xs leading-relaxed text-muted"><T>A proof artifact makes your learning visible. It is not a readiness score.</T></p>
      {mentorLink && (
        <Link href={`/mentors?skills=${layer.skills.map((skill) => skill.id).join(",")}`} className={cx(LINK_BUTTON, "mt-4 justify-center self-start bg-surface")}>
          <Users aria-hidden className="h-4 w-4" /> <T>Find a mentor</T>
        </Link>
      )}
    </aside>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" className="mt-8 space-y-4">
      <span className="sr-only" role="status"><T>Loading the coach…</T></span>
      <div aria-hidden className="skeleton h-56 rounded-2xl" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} aria-hidden className="skeleton h-32 rounded-2xl" />)}
      </div>
    </div>
  );
}

/** Below the chosen lane, with evidence: the market plan for that lane, as returned. */
function LanePlan({ state, onRetry, map, chosen, onToggle, blocked }: {
  state: Loadable<MarketPlanResponse>;
  onRetry: () => void;
  map: Map<string, SkillsMapSkill>;
  chosen: readonly string[];
  onToggle: (id: string) => void;
  blocked: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const label = (id: string, en: string) => pickLabel(lang, en, map.get(id)?.labelAr);
  if (state.status === "loading") {
    return (
      <div aria-busy="true" className="mt-6 grid gap-3 md:grid-cols-2">
        <span className="sr-only" role="status">{t("Loading…")}</span>
        {[0, 1].map((i) => <div key={i} aria-hidden className="skeleton h-40 rounded-2xl" />)}
      </div>
    );
  }
  if (state.status === "error") return <ApiErrorNote className="mt-6" error={state.error} onRetry={onRetry} />;
  const plan = state.data;
  const emerging = plan.groups.emerging ?? [];
  const optional = plan.groups.optional ?? [];
  return (
    <div className="mt-6 space-y-4">
      <MarketUpdated iso={plan.marketUpdatedOn} />
      <div className="grid gap-3 md:grid-cols-2">
        <Group title="New in the market" hint={<T>Skills the market added recently, newest first.</T>}>
          {emerging.length ? (
            <ul className="space-y-2">
              {emerging.map((s) => (
                <EmergingRow key={s.id} step={s} label={label(s.id, s.label)} kind={map.get(s.id)?.marketEvidence} chosen={chosen.includes(s.id)} onToggle={onToggle} />
              ))}
            </ul>
          ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
        </Group>
        <Group
          title="Add to your plan"
          hint={
            <>
              <T>Optional skills. Add one and it joins your next steps.</T>
              {plan.optionalTotal !== undefined && plan.optionalTotal > optional.length && (
                <span className="block">{fill(t("Showing {shown} of {total} skills you could add"), { shown: optional.length, total: plan.optionalTotal })}</span>
              )}
            </>
          }
        >
          {optional.length ? (
            <ul className="space-y-2">
              {optional.map((s) => (
                <StepRow key={s.id} step={s} label={label(s.id, s.label)} kind={map.get(s.id)?.marketEvidence}>
                  <AddToggle id={s.id} label={label(s.id, s.label)} chosen={chosen.includes(s.id)} onToggle={onToggle} />
                </StepRow>
              ))}
            </ul>
          ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
        </Group>
      </div>
      {blocked && <p role="alert" className="text-xs text-warn"><T>This browser blocked storage, so your change could not be kept.</T></p>}

      <section aria-labelledby="coach-steps-heading" className="rounded-2xl border border-accent/30 bg-accent/[0.05] p-4 sm:p-5">
        <h3 id="coach-steps-heading" className="flex items-center gap-2 text-base font-semibold text-text">
          <Footprints aria-hidden className="h-4 w-4 text-accent" /> <T>Your next steps</T>
        </h3>
        {plan.steps.length === 0 ? (
          <p className="mt-2 text-sm text-muted"><T>No steps returned for this lane.</T></p>
        ) : (
          <ol className="mt-3 space-y-3">
            {plan.steps.map((step, i) => (
              <li key={step.id} className="flex gap-3">
                <span aria-hidden className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent/40 font-mono text-xs text-accent">{i + 1}</span>
                <div className="min-w-0 flex-1 space-y-1">
                  <SkillPill label={label(step.id, step.label)} status={step.status} level={step.bestTrustLevel} />
                  <p dir="auto" className="text-sm text-text">{step.why}</p>
                  <p dir="auto" className="text-sm text-muted"><span className="font-medium text-text"><T>What would prove it</T>:</span> {step.proofArtifact}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        <p dir="auto" className="mt-4 text-xs text-muted">{plan.disclaimer}</p>
      </section>
    </div>
  );
}

function CoachGuide({ plan }: { plan: CoachPlan }) {
  const t = useT();
  const lang = useLang();
  const { flow } = useFlow();
  const { mock, approved, all, ready } = useSkillsEvidence();
  const personal = ready && all.length > 0;

  // Lane: kept in the flow when there is one (it survives reloads in this tab); in memory otherwise.
  const [localLane, setLocalLane] = useState<string | null>(null);
  const stored = flow?.coachLaneId && plan.lanes.some((lane) => lane.id === flow.coachLaneId) ? flow.coachLaneId : null;
  const laneId = flow && !mock ? stored : localLane;
  function chooseLane(id: string) {
    if (flow && !mock && writeFlow({ coachLaneId: id })) return;
    setLocalLane(id);
  }
  const lane = plan.lanes.find((l) => l.id === laneId) ?? null;

  const [profile, retryProfile] = useSkillsProfile(approved, personal);
  const [mapState] = useSkillsMap();
  const { chosen, toggle, blocked } = useChosenSkills(mock);
  const [marketPlan, retryPlan] = useMarketPlan(approved, laneId, null, chosen, personal && !!laneId);

  const mine = useMemo(() => {
    const out = new Map<string, Mine>();
    if (profile.status !== "ready") return out;
    for (const track of profile.data.tracks) for (const s of track.skills) if (!out.has(s.id)) out.set(s.id, s);
    return out;
  }, [profile]);
  const mapSkills = useMemo(() => {
    const out = new Map<string, SkillsMapSkill>();
    if (mapState.status === "ready") for (const c of mapState.data.categories) for (const s of c.skills) out.set(s.id, s);
    return out;
  }, [mapState]);
  const mineOf = (id: string) => (personal ? mine.get(id) : undefined);

  return (
    <>
      {personal && (
        <div className="mt-8 space-y-2 rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <p className="text-sm text-text"><T>Each skill below also shows what your approved evidence backs, and at which trust level.</T></p>
          {approved.length === 0 && (
            <p className="text-sm text-muted">
              <T>None of your claims is approved yet, so no skill counts.</T>{" "}
              <Link href="/proof" className={`font-semibold text-accent underline-offset-4 hover:underline ${FOCUS}`}><T>Review them on your proof page</T></Link>
            </p>
          )}
          <LadderKey />
          {profile.status === "loading" && <p role="status" className="text-xs text-muted">{t("Loading…")}</p>}
          {profile.status === "error" && <ApiErrorNote error={profile.error} onRetry={retryProfile} />}
        </div>
      )}

      <section aria-labelledby="coach-core-heading" className="mt-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <StepNumber n="01" strong />
            <div className="min-w-0">
              <h2 id="coach-core-heading" className="text-xl font-semibold tracking-tight text-text">{layerLabel(plan.core, lang)}</h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{layerText(plan.core, lang)}</p>
            </div>
          </div>
          <span className="rounded-full border border-line bg-raised px-2.5 py-1 text-xs font-semibold text-muted">
            {fill(t("{count} skills"), { count: plan.core.skills.length })}
          </span>
        </div>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {plan.core.skills.map((skill) => <SkillCard key={skill.id} skill={skill} mine={mineOf(skill.id)} />)}
        </ul>
        <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_20rem]">
          <div className="rounded-xl border border-line bg-raised/30 p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-text">
              <ShieldAlert aria-hidden className="h-4 w-4 text-muted" /> <T>How to read this guide</T>
            </h3>
            <p dir="auto" className="mt-2 text-sm leading-relaxed text-muted">{lang === "ar" ? plan.disclaimer.ar : plan.disclaimer.en}</p>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              {fill(t("{postings} checked postings · {sources} sources · Draft"), { postings: plan.totalCheckedPostings, sources: plan.sourceCount })}
            </p>
          </div>
          <ProofCard layer={plan.core} />
        </div>
      </section>

      <section aria-labelledby="coach-lane-heading" className="mt-10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <StepNumber n="02" />
            <div className="min-w-0">
              <h2 id="coach-lane-heading" className="text-xl font-semibold tracking-tight text-text"><T>Choose one lane</T></h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
                <T>Pick the role family closest to where you want to go. You can come back and choose another lane later.</T>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 py-1 text-xs font-semibold text-muted">
            <Layers aria-hidden className="h-3.5 w-3.5" /> {fill(t("{count} lanes"), { count: plan.lanes.length })}
          </span>
        </div>
        <ul role="list" aria-labelledby="coach-lane-heading" className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {plan.lanes.map((option) => {
            const selected = option.id === laneId;
            return (
              <li key={option.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-controls="coach-lane-detail"
                  onClick={() => chooseLane(option.id)}
                  className={cx(
                    "group flex h-full min-h-40 w-full flex-col rounded-2xl border p-4 text-start transition-colors motion-reduce:transition-none",
                    selected ? "border-accent bg-accent/[0.08]" : "border-line bg-surface hover:border-accent/45 hover:bg-raised",
                    FOCUS,
                  )}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span dir="auto" className="min-w-0 break-words text-sm font-semibold leading-snug text-text">{layerLabel(option, lang)}</span>
                    <span aria-hidden className={cx(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                      selected ? "border-accent bg-accent text-accent-ink" : "border-line text-muted group-hover:border-accent/50 group-hover:text-accent",
                    )}>
                      {selected ? <Check className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />}
                    </span>
                  </span>
                  <span dir="auto" className="mt-2 text-xs leading-relaxed text-muted">{layerText(option, lang)}</span>
                  <span className="mt-auto pt-4 text-[11px] font-semibold text-muted">{fill(t("{count} skills"), { count: option.skills.length })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div id="coach-lane-detail">
        {lane ? (
          <section aria-live="polite" aria-labelledby="coach-lane-detail-heading" className="mt-10 rounded-2xl border border-accent/35 bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <StepNumber n="03" strong />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-accent"><T>Your selected lane</T></p>
                  <h2 id="coach-lane-detail-heading" dir="auto" className="mt-1 text-xl font-semibold tracking-tight text-text">{layerLabel(lane, lang)}</h2>
                  <p dir="auto" className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{layerText(lane, lang)}</p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">
                <Target aria-hidden className="h-3.5 w-3.5" /> {fill(t("{count} role-specific skills"), { count: lane.skills.length })}
              </span>
            </div>
            <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div>
                <h3 className="text-sm font-semibold text-text"><T>Role-specific skills</T></h3>
                <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {lane.skills.map((skill) => <SkillCard key={skill.id} skill={skill} mine={mineOf(skill.id)} />)}
                </ul>
              </div>
              <ProofCard layer={lane} mentorLink />
            </div>
            {personal && (
              <LanePlan state={marketPlan} onRetry={retryPlan} map={mapSkills} chosen={chosen} onToggle={toggle} blocked={blocked} />
            )}
          </section>
        ) : (
          <div className="mt-10 flex items-start gap-3 rounded-2xl border border-dashed border-line bg-surface/60 p-5">
            <Compass aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
            <div>
              <h2 className="text-sm font-semibold text-text"><T>Choose a lane to see 3–5 role-specific skills and one proof artifact.</T></h2>
              <p className="mt-1 text-sm leading-relaxed text-muted"><T>The core layer stays the same. The lane only changes the depth you add next.</T></p>
            </div>
          </div>
        )}
      </div>

      {!personal && ready && (
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
          <p className="max-w-xl text-sm text-muted"><T>Add your CV and approve your claims to see which of these skills your evidence already backs, and your next steps for the lane you choose.</T></p>
          <Link href="/" className={cx("inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink hover:brightness-110", FOCUS)}>
            <T>Start with your CV</T> <ArrowRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
          </Link>
        </div>
      )}

      <section aria-labelledby="coach-limits-heading" className="mt-10 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warn" />
          <div>
            <h2 id="coach-limits-heading" className="text-sm font-semibold text-text"><T>What this guide does not do</T></h2>
            <p dir="auto" className="mt-1 text-sm leading-relaxed text-muted">{lang === "ar" ? plan.methodologyNote.ar : plan.methodologyNote.en}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              <T>It does not change readiness, eligibility, or scoring. A human review and an approved requirement-set version are still required before any market signal can affect scoring.</T>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

export default function CoachView() {
  const [state, retry] = useCoach();
  const { mock } = useSkillsEvidence();
  return (
    <Shell>
      {mock && (
        <p role="note" className="mb-6 flex items-start gap-2 rounded-xl border border-dashed border-warn/50 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">
          <FlaskConical aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span><T>Synthetic mock data for local development (?mock=1). Not real postings, skills or evidence.</T></span>
        </p>
      )}
      <div className="max-w-3xl">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-accent">
            <Compass aria-hidden className="h-4 w-4" /> <T>Progression coach</T>
          </p>
          <span className="rounded-full border border-warn/40 bg-warn/10 px-2.5 py-0.5 text-[11px] font-semibold text-warn"><T>Draft market guide</T></span>
        </div>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl"><T>Build a market-aligned skill map</T></h1>
        <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
          <T>Start with the core skills everyone needs, choose one lane, then make one proof artifact. This is a learning guide, not a score.</T>
        </p>
      </div>

      {state.status === "loading" && <Skeleton />}
      {state.status === "error" && <ApiErrorNote className="mt-8" error={state.error} onRetry={retry} />}
      {state.status === "ready" && <CoachGuide plan={state.data} />}

      <div className="mt-12 flex flex-wrap gap-3">
        <Link href="/path" className={LINK_BUTTON}>
          <ArrowLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" /> <T>Your path</T>
        </Link>
        <Link href="/skills" className={LINK_BUTTON}><T>Your skills</T></Link>
      </div>
    </Shell>
  );
}
