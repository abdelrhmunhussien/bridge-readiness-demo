"use client";

import { ArrowLeft, ExternalLink, Layers } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { CriterionResult, EvidenceItem } from "../../../lib/contract";
import { useLang, useT } from "../brand/i18n";
import type { GraphBar, SubSkill, Track } from "./types";
import PlanStepReview from "../trust/PlanStepReview";

const SkillGraphCanvas = dynamic(() => import("./SkillGraphCanvas"), { ssr: false });

const TRUST_TONE = { claimed: 1, supported: 2, verified: 3, demonstrated: 4 } as const;
const LEVEL_HEIGHT = { beginner: 0.4, intermediate: 0.7, advanced: 1 } as const;

type StepStatus = "done" | "next" | "later" | "skipped";
type Steps = Record<string, { status: StepStatus; reason: string }>;
type View =
  | { kind: "skills" }
  | { kind: "sub"; criterion: CriterionResult; tracks: Track[] | null; error: boolean; steps: Steps };

const STATUS_LABEL: Record<StepStatus, string> = { done: "Done", next: "Recommended next", later: "Later", skipped: "Skipped" };
// done = full green; next = Bridge blue at its difficulty; later = faded outline; skipped = low outline.
function stepBar(status: StepStatus | undefined, difficulty: number): Pick<GraphBar, "height" | "tone"> {
  if (status === "done") return { height: 1, tone: 3 };
  if (status === "next") return { height: difficulty, tone: 4 };
  if (status === "skipped") return { height: 0.15, tone: 1 };
  if (status === "later") return { height: difficulty, tone: 0 };
  return { height: difficulty, tone: 2 };
}

/** 3D needs a mouse or trackpad, a wide window and a few cores; otherwise the list alone. */
function canRender3DNow() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && window.innerWidth >= 1024
    && (navigator.hardwareConcurrency ?? 4) >= 4;
}
function subscribeResize(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}
function useCanRender3D() {
  return useSyncExternalStore(subscribeResize, canRender3DNow, () => false);
}

export default function SkillGraph({ criteria, evidence }: { criteria: CriterionResult[]; evidence: EvidenceItem[] }) {
  const t = useT();
  const lang = useLang();
  const canRender3D = useCanRender3D();
  const [view, setView] = useState<View>({ kind: "skills" });
  const [subId, setSubId] = useState<string | null>(null);

  const subSkills: Array<{ track: Track; sub: SubSkill }> = useMemo(() => (
    view.kind === "sub" && view.tracks ? view.tracks.flatMap((track) => track.subSkills.map((sub) => ({ track, sub }))) : []
  ), [view]);

  const bars: GraphBar[] = view.kind === "skills"
    ? criteria.map((c) => ({ id: c.criterionId, label: c.label, height: c.credit, tone: c.bestTrustLevel ? TRUST_TONE[c.bestTrustLevel] : 0 }))
    : subSkills.map(({ sub }) => ({
        id: sub.id, label: lang === "ar" ? sub.titleAr : sub.titleEn,
        ...stepBar(view.kind === "sub" ? view.steps[sub.id]?.status : undefined, LEVEL_HEIGHT[sub.level]),
      }));

  async function openCriterion(criterion: CriterionResult) {
    setSubId(null);
    const skills = criterion.skills ?? [];
    setView({ kind: "sub", criterion, tracks: skills.length ? null : [], error: false, steps: {} });
    if (!skills.length) return;
    try {
      const response = await fetch(`/api/tracks?skills=${encodeURIComponent(skills.join(","))}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const body = (await response.json()) as { tracks: Track[] };
      setView({ kind: "sub", criterion, tracks: body.tracks, error: false, steps: {} });
      if (!body.tracks.length) return;
      // The order is decided by the server from the learner's signed evidence.
      const planResponse = await fetch("/api/plan", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({
          criteria: [{ criterionId: criterion.criterionId, skills, bestTrustLevel: criterion.bestTrustLevel }],
          evidence,
        }),
      });
      if (!planResponse.ok) return; // the track still shows, without statuses
      const plan = (await planResponse.json()) as { plans: Array<{ steps: Array<{ subSkillId: string; status: StepStatus; reason: string }> }> };
      const steps: Steps = {};
      plan.plans.forEach((p) => p.steps.forEach((step) => { steps[step.subSkillId] = { status: step.status, reason: step.reason }; }));
      setView({ kind: "sub", criterion, tracks: body.tracks, error: false, steps });
      const next = Object.entries(steps).find(([, step]) => step.status === "next");
      if (next) setSubId(next[0]);
    } catch {
      setView({ kind: "sub", criterion, tracks: [], error: true, steps: {} });
    }
  }

  function select(id: string) {
    if (view.kind === "skills") {
      const criterion = criteria.find((c) => c.criterionId === id);
      if (criterion) void openCriterion(criterion);
    } else {
      setSubId(id);
    }
  }

  const selected = subSkills.find(({ sub }) => sub.id === subId);
  if (!criteria.length) return null;

  return (
    <section aria-labelledby="skill-graph-heading" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="skill-graph-heading" className="flex items-center gap-2 text-sm font-semibold text-text">
            <Layers aria-hidden className="h-4 w-4" />
            {view.kind === "skills" ? t("Your skill map") : <span dir="auto" className="break-words">{view.criterion.label}</span>}
          </h3>
          {(view.kind === "skills" || subSkills.length > 0) && (
            <p className="mt-0.5 text-xs text-muted">
              {view.kind === "skills"
                ? t("Bar height is your evidence today. Click a skill to open its learning track.")
                : t("Your path through this skill: done steps are full, your recommended next step is highlighted.")}
            </p>
          )}
        </div>
        {view.kind === "sub" && (
          <button
            type="button"
            onClick={() => { setView({ kind: "skills" }); setSubId(null); }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-text transition-colors hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ArrowLeft aria-hidden className="h-4 w-4" /> {t("All skills")}
          </button>
        )}
      </div>

      {canRender3D && bars.length > 0 && (
        <div aria-hidden className="mt-4 h-72 overflow-hidden rounded-xl border border-line bg-ink/40">
          <SkillGraphCanvas bars={bars} selectedId={view.kind === "skills" ? null : subId} onSelect={select} />
        </div>
      )}

      {view.kind === "sub" && view.tracks === null && <p role="status" className="mt-4 text-sm text-muted">{t("Loading track…")}</p>}
      {view.kind === "sub" && view.tracks !== null && subSkills.length === 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-line p-4 text-sm text-muted">
          <p className="font-semibold text-text">{t("Track coming")}</p>
          <p className="mt-1">{view.error ? t("Tracks could not be loaded. Please try again.") : t("A person has not checked a learning track for this skill yet. Only checked tracks are shown.")}</p>
        </div>
      )}

      {bars.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label={view.kind === "skills" ? t("Skills") : t("Sub-skills")}>
          {bars.map((bar) => (
            <li key={bar.id}>
              <button
                type="button"
                onClick={() => select(bar.id)}
                aria-pressed={view.kind === "sub" ? subId === bar.id : undefined}
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-start text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${subId === bar.id ? "border-accent bg-accent/10 text-text" : "border-line text-text hover:bg-raised"}`}
              >
                <span dir="auto" className="min-w-0 break-words">{bar.label}</span>
                <span className="shrink-0 text-xs text-muted">
                  {view.kind === "sub" && view.steps[bar.id]
                    ? <span className={view.steps[bar.id].status === "next" ? "font-semibold text-accent" : view.steps[bar.id].status === "done" ? "font-semibold text-good" : ""}>{t(STATUS_LABEL[view.steps[bar.id].status])}</span>
                    : `${Math.round(bar.height * 100)}%`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <article aria-live="polite" className="mt-5 rounded-xl border border-accent/30 bg-accent/[0.05] p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">{t(selected.sub.level === "beginner" ? "Beginner" : selected.sub.level === "intermediate" ? "Intermediate" : "Advanced")} · {selected.sub.project.estimatedHours} {t("hours")}</p>
          <h4 className="mt-1 text-lg font-semibold text-text">{lang === "ar" ? selected.sub.titleAr : selected.sub.titleEn}</h4>
          {view.kind === "sub" && view.steps[selected.sub.id] && (
            <p className="mt-1 text-sm font-medium text-text">{t(view.steps[selected.sub.id].reason)}</p>
          )}
          <p className="mt-2 text-sm leading-6 text-muted">{lang === "ar" ? selected.sub.project.briefAr : selected.sub.project.briefEn}</p>
          <h5 className="mt-4 text-sm font-semibold text-text">{t("What a reviewer checks")}</h5>
          <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-muted">
            {selected.sub.project.rubric.map((item) => <li key={item} dir="auto">{item}</li>)}
          </ul>
          <h5 className="mt-4 text-sm font-semibold text-text">{t("Checked resources")}</h5>
          <ul className="mt-1 space-y-1.5 text-sm">
            {selected.sub.resources.map((resource) => (
              <li key={resource.url}>
                <a href={resource.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span dir="auto">{resource.title}</span> <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                </a>
                <span className="text-muted"> · {resource.provider}{resource.free ? ` · ${t("free")}` : ""}</span>
              </li>
            ))}
          </ul>
          {selected.sub.checkpoints.length > 0 && (
            <>
              <h5 className="mt-4 text-sm font-semibold text-text">{t("Follow-ups")}</h5>
              <ul className="mt-1 space-y-1 text-sm text-muted">
                {selected.sub.checkpoints.map((c) => <li key={c.afterDays}>{t("Day")} {c.afterDays}: {lang === "ar" ? c.checkAr : c.checkEn}</li>)}
              </ul>
            </>
          )}
          <p className="mt-4 text-xs text-muted">{t("Checked by")} {selected.track.checkedBy} · {selected.track.checkedOn}</p>
          {selected.sub.project.artifact === "repo" && (
            <PlanStepReview key={`${selected.track.skill}/${selected.sub.id}`} skill={selected.track.skill} subSkillId={selected.sub.id} />
          )}
        </article>
      )}
    </section>
  );
}
