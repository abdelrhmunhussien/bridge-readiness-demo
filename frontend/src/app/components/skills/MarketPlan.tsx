"use client";

// The market-based plan (POST /api/progression/market-plan): what everyone is asked for,
// what your lane asks for, what the analysed role asks for, what this lane does not need,
// and your next 5 steps. Groups, order, statuses, counts, `why` and `proofArtifact` are
// exactly as returned. The map (GET /api/skills/map) gives the lane names, the date and
// the sources. `MarketPlanView` only displays; `MarketPlanSection` (for /path) loads both.

import { CalendarClock, Check, ChevronDown, ExternalLink, Footprints, Plus, Sparkles, Store } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";

import type { EmergingSkillStep, MarketPlanResponse, SkillStep, SkillsMapResponse, SkillsMapSkill } from "../../../lib/api/skills";
import type { EvidenceItem } from "../../../lib/contract";
import { ApiErrorNote, fill } from "../bridge/flow";
import { cx, formatDate } from "../bridge/system";
import { useLang, useT } from "../brand/i18n";
import T from "../brand/T";
import { PostingsLine } from "./SkillDetail";
import { FOCUS, SkillPill, pickLabel } from "./ui";
import { useChosenSkills, useMarketPlan, useSkillsMap, type Loadable } from "./useSkillsData";

/** The postings total as the API returned it on the first step that carries one. */
function postingsTotal(plan: MarketPlanResponse): number | null {
  const first = [...plan.steps, ...plan.groups.lane, ...plan.groups.everyone, ...plan.groups.role][0];
  return first ? first.totalCheckedPostings : null;
}

type MarketKind = SkillsMapSkill["marketEvidence"] | undefined;

export function StepRow({ step, label, kind, children }: { step: SkillStep; label: string; kind: MarketKind; children?: ReactNode }) {
  return (
    <li className="flex flex-col items-start gap-1 rounded-xl border border-line bg-surface p-3">
      <SkillPill label={label} status={step.status} level={step.bestTrustLevel} />
      <p className="text-xs text-muted"><PostingsLine checked={step.checkedPostings} total={step.totalCheckedPostings} kind={kind} stale={step.sourceStale} /></p>
      {children}
    </li>
  );
}

/** The "New" tag for skills the market added recently (also used inside the tracks on /skills). */
export function NewTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-accent/50 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
      <Sparkles aria-hidden className="h-3 w-3" /> <T>New</T>
    </span>
  );
}

/** "Market data updated on {date}", from the plan's `marketUpdatedOn`. */
export function MarketUpdated({ iso }: { iso: string | null | undefined }) {
  const t = useT();
  const lang = useLang();
  const date = formatDate(iso, lang);
  if (!date) return null;
  return (
    <p className="flex items-center gap-1.5 text-sm text-muted">
      <CalendarClock aria-hidden className="h-4 w-4 shrink-0 text-accent" /> {fill(t("Market data updated on {date}"), { date })}
    </p>
  );
}

export function AddToggle({ id, label, chosen, onToggle }: { id: string; label: string; chosen: boolean; onToggle: (id: string) => void }) {
  const t = useT();
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={fill(t(chosen ? "Remove {skill} from your plan" : "Add {skill} to your plan"), { skill: label })}
      onClick={() => onToggle(id)}
      className={cx(
        "mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold",
        chosen ? "border-accent bg-accent text-accent-ink" : "border-line text-text hover:bg-raised",
        FOCUS,
      )}
    >
      {chosen ? <Check aria-hidden className="h-4 w-4" /> : <Plus aria-hidden className="h-4 w-4" />}
      {chosen ? t("In your plan") : t("Add to your plan")}
    </button>
  );
}

export function EmergingRow({ step, label, kind, chosen, onToggle }: { step: EmergingSkillStep; label: string; kind: MarketKind; chosen: boolean; onToggle: (id: string) => void }) {
  const t = useT();
  const lang = useLang();
  const date = formatDate(step.addedOn, lang);
  return (
    <StepRow step={step} label={label} kind={kind}>
      <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <NewTag />
        {date && <span>{fill(t("Added {date}"), { date })}</span>}
      </p>
      <p className="text-xs text-muted">
        {step.source.url ? (
          <a href={step.source.url} target="_blank" rel="noopener noreferrer" className={cx("inline-flex items-center gap-1 font-medium text-accent underline-offset-4 hover:underline", FOCUS)}>
            <span dir="auto">{step.source.title}</span> <ExternalLink aria-hidden className="h-3 w-3" />
          </a>
        ) : (
          <span dir="auto" className="font-medium text-text">{step.source.title}</span>
        )}
        <span dir="auto"> · {step.source.publisher}</span>
      </p>
      <AddToggle id={step.id} label={label} chosen={chosen} onToggle={onToggle} />
    </StepRow>
  );
}

export function Group({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-line bg-raised/30 p-3 sm:p-4">
      <h4 className="text-sm font-semibold text-text"><T>{title}</T></h4>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
      <div className="mt-3 flex-1">{children}</div>
    </div>
  );
}

export function MarketPlanView({
  state,
  onRetry,
  map,
  category,
  onCategory,
  roleAnalysed,
  headingId,
  heading,
  chosen,
  onToggleChosen,
  saveBlocked,
}: {
  chosen: readonly string[];
  onToggleChosen: (id: string) => void;
  saveBlocked?: boolean;
  state: Loadable<MarketPlanResponse>;
  onRetry: () => void;
  map: SkillsMapResponse | null;
  category: string | null;
  onCategory: (id: string) => void;
  roleAnalysed: boolean;
  headingId: string;
  heading: ReactNode;
}) {
  const t = useT();
  const lang = useLang();
  const selectId = useId();
  const [showNotNeeded, setShowNotNeeded] = useState(false);
  const notNeededId = useId();

  const arLabels = useMemo(() => {
    const labels = new Map<string, string>();
    for (const c of map?.categories ?? []) for (const s of c.skills) if (s.labelAr) labels.set(s.id, s.labelAr);
    return labels;
  }, [map]);
  const label = (id: string, en: string) => pickLabel(lang, en, arLabels.get(id));
  const kinds = useMemo(() => {
    const out = new Map<string, SkillsMapSkill["marketEvidence"]>();
    for (const c of map?.categories ?? []) for (const s of c.skills) out.set(s.id, s.marketEvidence);
    return out;
  }, [map]);

  const plan = state.status === "ready" ? state.data : null;
  const lane = category ?? plan?.targetCategoryId ?? "";
  const total = plan ? postingsTotal(plan) : null;
  const date = formatDate(map?.generatedOn, lang);

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      {heading}

      {plan && <MarketUpdated iso={plan.marketUpdatedOn} />}

      {plan && (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Store aria-hidden className="h-4 w-4 shrink-0 text-accent" />
          {total !== null
            ? fill(t("Based on {count} checked postings and recorded market sources"), { count: total })
            : t("Based on recorded market sources")}
        </p>
      )}

      {map && map.categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={selectId} className="text-sm font-medium text-text"><T>Your lane</T></label>
          <select
            id={selectId}
            value={lane}
            onChange={(event) => onCategory(event.target.value)}
            className={cx("min-h-11 max-w-full rounded-xl border border-line bg-surface px-3 text-sm text-text", FOCUS)}
          >
            {!lane && <option value="">{t("Loading…")}</option>}
            {map.categories.map((c) => (
              <option key={c.id} value={c.id}>{pickLabel(lang, c.label, c.labelAr)}</option>
            ))}
          </select>
        </div>
      )}

      {state.status === "loading" && (
        <div aria-busy="true" className="grid gap-3 md:grid-cols-3">
          <span className="sr-only" role="status">{t("Loading…")}</span>
          {[0, 1, 2].map((i) => <div key={i} aria-hidden className="skeleton h-40 rounded-2xl" />)}
        </div>
      )}

      {state.status === "error" && <ApiErrorNote error={state.error} onRetry={onRetry} />}

      {plan && (
        <>
          <div className={cx("grid gap-3", roleAnalysed ? "md:grid-cols-3" : "md:grid-cols-2")}>
            <Group title="Needed for everyone">
              {plan.groups.everyone.length ? (
                <ul className="space-y-2">{plan.groups.everyone.map((s) => <StepRow key={s.id} step={s} label={label(s.id, s.label)} kind={kinds.get(s.id)} />)}</ul>
              ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
            </Group>
            <Group title="Needed in your lane">
              {plan.groups.lane.length ? (
                <ul className="space-y-2">{plan.groups.lane.map((s) => <StepRow key={s.id} step={s} label={label(s.id, s.label)} kind={kinds.get(s.id)} />)}</ul>
              ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
            </Group>
            {roleAnalysed && (
              <Group title="Asked for in this role">
                {plan.groups.role.length ? (
                  <ul className="space-y-2">{plan.groups.role.map((s) => <StepRow key={s.id} step={s} label={label(s.id, s.label)} kind={kinds.get(s.id)} />)}</ul>
                ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
              </Group>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Group title="New in the market" hint={<T>Skills the market added recently, newest first.</T>}>
              {(plan.groups.emerging ?? []).length ? (
                <ul className="space-y-2">
                  {(plan.groups.emerging ?? []).map((s) => (
                    <EmergingRow key={s.id} step={s} label={label(s.id, s.label)} kind={kinds.get(s.id)} chosen={chosen.includes(s.id)} onToggle={onToggleChosen} />
                  ))}
                </ul>
              ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
            </Group>
            <Group
              title="Add to your plan"
              hint={
                <>
                  <T>Optional skills. Add one and it joins your next steps.</T>
                  {plan.optionalTotal !== undefined && plan.optionalTotal > (plan.groups.optional ?? []).length && (
                    <span className="block">{fill(t("Showing {shown} of {total} skills you could add"), { shown: (plan.groups.optional ?? []).length, total: plan.optionalTotal })}</span>
                  )}
                </>
              }
            >
              {(plan.groups.optional ?? []).length ? (
                <ul className="space-y-2">
                  {(plan.groups.optional ?? []).map((s) => (
                    <StepRow key={s.id} step={s} label={label(s.id, s.label)} kind={kinds.get(s.id)}>
                      <AddToggle id={s.id} label={label(s.id, s.label)} chosen={chosen.includes(s.id)} onToggle={onToggleChosen} />
                    </StepRow>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted"><T>Nothing returned for this group.</T></p>}
            </Group>
          </div>
          {saveBlocked && (
            <p role="alert" className="text-xs text-warn"><T>This browser blocked storage, so your change could not be kept.</T></p>
          )}

          {plan.groups.notNeeded.length > 0 && (
            <div className="rounded-2xl border border-line">
              <button
                type="button"
                aria-expanded={showNotNeeded}
                aria-controls={notNeededId}
                onClick={() => setShowNotNeeded((v) => !v)}
                className={cx("flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl px-4 text-start text-sm font-semibold text-text hover:bg-raised/60", FOCUS)}
              >
                <span>{t("Not needed for this lane")} <span className="font-normal text-muted">({plan.groups.notNeeded.length})</span></span>
                <ChevronDown aria-hidden className={cx("h-4 w-4 text-muted transition-transform motion-reduce:transition-none", showNotNeeded && "rotate-180")} />
              </button>
              {showNotNeeded && (
                <ul id={notNeededId} className="space-y-2 border-t border-line p-4">
                  {plan.groups.notNeeded.map((item) => (
                    <li key={item.id} className="text-sm">
                      <span dir="auto" className="font-medium text-text">{label(item.id, item.label)}</span>
                      <span dir="auto" className="block text-xs text-muted">{item.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-accent/30 bg-accent/[0.05] p-4 sm:p-5">
            <h4 className="flex items-center gap-2 text-base font-semibold text-text">
              <Footprints aria-hidden className="h-4 w-4 text-accent" /> <T>Your next steps</T>
            </h4>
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
                      <p className="text-xs text-muted"><PostingsLine checked={step.checkedPostings} total={step.totalCheckedPostings} kind={kinds.get(step.id)} stale={step.sourceStale} /></p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <footer className="space-y-2 border-t border-line pt-4 text-xs text-muted">
            <p dir="auto">{plan.disclaimer}</p>
            <p>
              {fill(t("Data version {version}"), { version: plan.dataVersion })}
              {date ? ` · ${fill(t("Generated on {date}"), { date })}` : ""}
              {` · ${fill(t("Rules {version}"), { version: plan.ruleVersion })}`}
            </p>
            {map && map.sources.length > 0 && (
              <div>
                <p className="font-semibold text-text"><T>Sources</T></p>
                <ul className="mt-1 space-y-1">
                  {map.sources.map((source) => (
                    <li key={source.id}>
                      {source.url ? (
                        <a href={source.url} target="_blank" rel="noopener noreferrer" className={cx("inline-flex items-center gap-1 font-medium text-accent underline-offset-4 hover:underline", FOCUS)}>
                          <span dir="auto">{source.title}</span> <ExternalLink aria-hidden className="h-3 w-3" />
                        </a>
                      ) : (
                        <span dir="auto" className="font-medium text-text">{source.title}</span>
                      )}
                      <span dir="auto"> · {source.publisher}</span>
                      {formatDate(source.checkedOn, lang) && <> · {fill(t("checked {date}"), { date: formatDate(source.checkedOn, lang) ?? "" })}</>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </footer>
        </>
      )}
    </section>
  );
}

/** The panel on /path: loads the map and the plan for the approved evidence and the analysed role. */
export function MarketPlanSection({ evidence, roleId, heading, headingId }: {
  evidence: EvidenceItem[];
  roleId: string | null;
  heading: ReactNode;
  headingId: string;
}) {
  const [mapState] = useSkillsMap();
  const [category, setCategory] = useState<string | null>(null);
  const { chosen, toggle, blocked } = useChosenSkills(false);
  const [plan, retry] = useMarketPlan(evidence, category, roleId, chosen, true);
  return (
    <MarketPlanView
      state={plan}
      onRetry={retry}
      map={mapState.status === "ready" ? mapState.data : null}
      category={category}
      onCategory={setCategory}
      roleAnalysed={!!roleId}
      headingId={headingId}
      heading={heading}
      chosen={chosen}
      onToggleChosen={toggle}
      saveBlocked={blocked}
    />
  );
}
