"use client";

// "The one gap to close first": the analysis's top gap (chosen by the server), its
// weight as returned, and the plan for it from POST /api/plan with the checked track
// content from GET /api/tracks. Only the resource URLs the API returns are linked.

import { CalendarCheck, ExternalLink, UserRoundCheck } from "lucide-react";

import type { Schemas } from "../../../lib/api/client";
import type { CriterionResult, EvidenceItem } from "../../../lib/contract";
import TopGapCard from "../bridge/TopGapCard";
import { ApiErrorNote, fill } from "../bridge/flow";
import { cx, formatDate } from "../bridge/system";
import PlanStepReview from "../trust/PlanStepReview";
import { useLang, useT } from "../brand/i18n";
import T from "../brand/T";
import { SectionHeading } from "./ui";
import { useGapPlan } from "./usePathData";

type Track = Schemas["Track"];
type SubSkill = Schemas["SubSkill"];
type Plan = Schemas["Plan"];
type StepStatus = Schemas["PlanStep"]["status"];

const STATUS_LABEL: Record<StepStatus, string> = { done: "Done", next: "Recommended next", later: "Later", skipped: "Skipped" };
const LEVEL_LABEL: Record<SubSkill["level"], string> = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

function NoTrack() {
  return (
    <div className="rounded-2xl border border-dashed border-line p-5 text-sm text-muted">
      <p className="font-semibold text-text"><T>No checked learning track for this skill yet.</T></p>
      <p className="mt-1"><T>A person has not checked a learning track for this skill yet. Only checked tracks are shown.</T></p>
    </div>
  );
}

function StepDetail({ track, sub, reason }: { track: Track; sub: SubSkill; reason: string }) {
  const t = useT();
  const lang = useLang();
  const ar = lang === "ar";
  const checkpoints = sub.checkpoints ?? [];
  return (
    <article className="rounded-xl border border-accent/30 bg-accent/[0.05] p-4 sm:p-5">
      <p className="text-xs font-semibold tracking-wide text-accent">
        {t("Recommended next")} · {t(LEVEL_LABEL[sub.level])} · {fill(t("{hours} hours"), { hours: sub.project.estimatedHours })}
      </p>
      <h4 className="mt-1 break-words text-lg font-semibold text-text">{ar ? sub.titleAr : sub.titleEn}</h4>
      <p className="mt-1 text-sm font-medium text-text">{t(reason)}</p>

      <h5 className="mt-4 text-sm font-semibold text-text"><T>Project brief</T></h5>
      <p className="mt-1 text-sm leading-6 text-muted">{ar ? sub.project.briefAr : sub.project.briefEn}</p>
      {sub.project.rubric.length > 0 && (
        <>
          <h5 className="mt-4 text-sm font-semibold text-text"><T>What a reviewer checks</T></h5>
          <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-muted">
            {sub.project.rubric.map((item) => <li key={item} dir="auto">{item}</li>)}
          </ul>
        </>
      )}

      <h5 className="mt-4 text-sm font-semibold text-text"><T>Checked resources</T></h5>
      {sub.resources.length === 0 ? (
        <p className="mt-1 text-sm text-muted"><T>No checked resources for this step yet.</T></p>
      ) : (
        <ul className="mt-1 space-y-1.5 text-sm">
          {sub.resources.map((resource) => (
            <li key={resource.url} className="break-words">
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded font-medium text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span dir="auto">{resource.title}</span> <ExternalLink aria-hidden className="h-3.5 w-3.5 shrink-0" />
                <span className="sr-only"> {t("(opens in a new tab)")}</span>
              </a>
              <span className="text-muted"> · <span dir="auto">{resource.provider}</span>{resource.free ? ` · ${t("free")}` : ""}</span>
            </li>
          ))}
        </ul>
      )}

      {checkpoints.length > 0 && (
        <>
          <h5 className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-text">
            <CalendarCheck aria-hidden className="h-4 w-4 text-accent" /> <T>Checkpoints and follow-ups</T>
          </h5>
          <ul className="mt-1 space-y-1 text-sm text-muted">
            {checkpoints.map((c) => (
              <li key={c.afterDays}>
                <span className="font-medium text-text">{fill(t("Day {day}"), { day: c.afterDays })}</span>: {ar ? c.checkAr : c.checkEn}
              </li>
            ))}
          </ul>
        </>
      )}

      {sub.mentorCheckpoint && (
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-text">
            <UserRoundCheck aria-hidden className="h-4 w-4 text-accent" /> <T>Mentor checkpoint</T>
          </p>
          <p className="mt-1 text-sm text-muted"><T>A mentor review is suggested at this step.</T></p>
          {sub.project.artifact === "repo" ? (
            <PlanStepReview key={`${track.skill}/${sub.id}`} skill={track.skill} subSkillId={sub.id} />
          ) : (
            <p className="mt-1 text-xs text-muted"><T>Review requests need a repository project.</T></p>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-muted">
        {fill(t("Track checked by {name} on {date}"), { name: track.checkedBy, date: formatDate(track.checkedOn, lang) ?? track.checkedOn })}
      </p>
    </article>
  );
}

function PlanView({ plan, track }: { plan: Plan; track: Track }) {
  const t = useT();
  const lang = useLang();
  const subs = new Map(track.subSkills.map((s) => [s.id, s]));
  const next = plan.steps.find((s) => s.status === "next");
  const nextSub = next ? subs.get(next.subSkillId) : undefined;
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h3 className="text-base font-semibold text-text">{lang === "ar" ? track.titleAr : track.titleEn}</h3>
      <p className="mt-1 text-sm text-muted">{lang === "ar" ? track.whyAr : track.whyEn}</p>
      <ol className="mt-4 space-y-1.5" aria-label={t("Plan steps")}>
        {plan.steps.map((step) => {
          const sub = subs.get(step.subSkillId);
          return (
            <li key={step.subSkillId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-raised px-3 py-2 text-sm">
              <span className="min-w-0 break-words text-text">{sub ? (lang === "ar" ? sub.titleAr : sub.titleEn) : step.subSkillId}</span>
              <span className={cx("text-xs", step.status === "next" ? "font-semibold text-accent" : step.status === "done" ? "font-semibold text-good" : "text-muted")}>
                {t(STATUS_LABEL[step.status])}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4">
        {plan.complete || !next || !nextSub ? (
          <p className="text-sm text-muted"><T>Every step in this track is done or skipped.</T></p>
        ) : (
          <StepDetail track={track} sub={nextSub} reason={next.reason} />
        )}
      </div>
    </div>
  );
}

export default function GapPlan({
  gap,
  maxWeight,
  evidence,
}: {
  gap: CriterionResult | null;
  maxWeight: number;
  evidence: EvidenceItem[];
}) {
  const t = useT();
  const lang = useLang();
  const [plan, retry] = useGapPlan(gap, evidence);
  const weight = gap ? new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 2, numberingSystem: "latn" }).format(gap.weight) : null;

  return (
    <section aria-labelledby="path-gap-heading">
      <SectionHeading id="path-gap-heading" step={2} title="The one gap to close first">
        <T>BRIDGE&apos;s rules pick the criterion where stronger evidence would raise your readiness the most.</T>
      </SectionHeading>
      <div className="mt-4 space-y-4">
        <TopGapCard gap={gap} maxWeight={maxWeight} />
        {gap && weight && (
          <p className="text-sm text-muted">
            {fill(t("Weight of this criterion in the role: {weight}"), { weight })}
          </p>
        )}
        {gap && plan === null && <NoTrack />}
        {plan?.status === "loading" && (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-muted"><T>Loading your plan…</T></p>
            <div className="skeleton h-40 rounded-2xl" />
          </div>
        )}
        {plan?.status === "error" && <ApiErrorNote error={plan.error} onRetry={retry} />}
        {plan?.status === "ready" && (
          plan.data.plans.length === 0 ? (
            <NoTrack />
          ) : (
            plan.data.plans.map((p) => {
              const track = plan.data.tracks.find((tr) => tr.skill === p.skill);
              return track ? <PlanView key={`${p.criterionId}/${p.skill}`} plan={p} track={track} /> : null;
            })
          )
        )}
      </div>
    </section>
  );
}
