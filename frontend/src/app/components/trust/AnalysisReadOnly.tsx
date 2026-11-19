"use client";

import { Quote } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "../../../lib/api/client";
import { useLang, useT } from "../brand/i18n";
import ConfidenceLabel from "../bridge/ConfidenceLabel";
import EligibilityRows from "../bridge/EligibilityRows";
import { GOAL_META } from "../bridge/FitMeter";
import TrustBadge from "../bridge/TrustBadge";
import { SOURCE_LABELS, STATUS_META, StateChip, TONE_TEXT, cx } from "../bridge/system";
import { CARD, shortDate } from "./ui";

type Evidence = Pick<Schemas["EvidenceItem"], "id" | "claim" | "sourceType" | "trustLevel" | "quote">;
type Criterion = Schemas["CriterionResult"];

const TYPE_LABEL: Record<Schemas["RoleSummary"]["type"], string> = {
  internship: "Internship",
  entry_level_job: "Entry-level job",
  experienced_job: "Experienced role",
};

/**
 * Read-only view of a stored analysis: the role, the code-computed views and the
 * evidence, exactly as the API returned them. Used by "My saved analyses" and
 * "Shared with me". `criterionAction` adds a control next to a criterion (the badge button).
 */
export default function AnalysisReadOnly({
  createdAt,
  role,
  views,
  ruleVersions,
  evidence,
  criterionAction,
}: {
  createdAt: string;
  role: Schemas["RoleSummary"];
  views: Schemas["Views"];
  ruleVersions: Schemas["RuleVersions"];
  evidence: Evidence[];
  criterionAction?: (criterion: Criterion) => ReactNode;
}) {
  const t = useT();
  const lang = useLang();
  const goal = GOAL_META[views.fit.goalAlignment];
  const byId = new Map(evidence.map((item) => [item.id, item]));

  return (
    <div className="space-y-5">
      <header className={CARD}>
        <p className="text-xs text-muted">{t("Saved on")} {shortDate(createdAt, lang)}</p>
        <h2 dir="auto" className="mt-1 break-words text-xl font-semibold text-text">{role.title}</h2>
        <p dir="auto" className="mt-0.5 flex items-center gap-2 break-words text-sm text-muted">
          {/* Same-origin logo from /logos (FRONTEND_HANDOFF.md "Employer attribution"); decorative next to the name. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {role.employer && <img src={role.employer.logoPath} alt="" width={16} height={16} className="h-4 w-4 rounded-sm" />}
          {role.employer?.name ?? role.company} · {t(TYPE_LABEL[role.type])}
        </p>
        <div className="mt-3"><ConfidenceLabel confidence={views.confidence} size="xs" /></div>
        <p className="mt-3 border-t border-line pt-3 font-mono text-[11px] text-muted">
          {t("Rules")} {ruleVersions.readiness} · {ruleVersions.fit} · {ruleVersions.eligibility} · {t("requirement set")} v{ruleVersions.requirementSet}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <section className={CARD} aria-label={t("Readiness")}>
          <h3 className="text-sm font-semibold text-text">{t("Readiness")}</h3>
          <p className="mt-2 text-3xl font-bold text-text">{views.readiness.score}</p>
        </section>
        <section className={CARD} aria-label={t("Fit")}>
          <h3 className="text-sm font-semibold text-text">{t("Fit")}</h3>
          <p className="mt-2 text-3xl font-bold text-text">{views.fit.score}</p>
          <div className="mt-2"><StateChip icon={goal.icon} tone={goal.tone} label={goal.label} size="xs" /></div>
        </section>
        <section className={CARD} aria-label={t("Eligibility")}>
          <h3 className="mb-2 text-sm font-semibold text-text">{t("Eligibility")}</h3>
          <EligibilityRows rows={views.eligibility} />
        </section>
      </div>

      <section className={CARD} aria-labelledby="criteria-ro">
        <h3 id="criteria-ro" className="text-sm font-semibold text-text">{t("Selection criteria")}</h3>
        {views.criteria.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t("No selection criteria were returned for this report.")}</p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {views.criteria.map((criterion) => {
              const status = STATUS_META[criterion.status];
              const Icon = status.icon;
              return (
                <li key={criterion.criterionId} className="rounded-xl border border-line bg-raised/40 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p dir="auto" className="flex min-w-0 items-start gap-2 break-words text-sm font-medium text-text">
                      <Icon aria-hidden className={cx("mt-0.5 h-4 w-4 shrink-0", TONE_TEXT[status.tone])} />
                      {criterion.label}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cx("text-xs font-semibold", TONE_TEXT[status.tone])}>{t(status.label)}</span>
                      <TrustBadge level={criterion.bestTrustLevel} size="xs" />
                    </div>
                  </div>
                  {criterion.quotes.map((quote, index) => (
                    <blockquote key={index} dir="auto" className="mt-2 flex gap-2 rounded-lg bg-surface px-3 py-2 text-sm text-text">
                      <Quote aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                      <span className="min-w-0 break-words">{quote}</span>
                    </blockquote>
                  ))}
                  {criterion.evidenceIds.map((id) => byId.get(id)).map((item) => item && (
                    <p key={item.id} className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <TrustBadge level={item.trustLevel} size="xs" />
                      <span dir="auto" className="min-w-0 break-words">{item.claim}</span>
                    </p>
                  ))}
                  {criterionAction && <div className="mt-3">{criterionAction(criterion)}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={CARD} aria-labelledby="evidence-ro">
        <h3 id="evidence-ro" className="text-sm font-semibold text-text">{t("Evidence")}</h3>
        {evidence.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t("No evidence is stored with this analysis.")}</p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {evidence.map((item) => (
              <li key={item.id} className="rounded-xl border border-line p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <TrustBadge level={item.trustLevel} size="xs" />
                  <span className="text-xs text-muted">{t("Source")}: {t(SOURCE_LABELS[item.sourceType])}</span>
                </div>
                <p dir="auto" className="mt-2 break-words text-sm font-medium text-text">{item.claim}</p>
                {item.quote && (
                  <blockquote dir="auto" className="mt-1.5 break-words border-s-2 border-accent/40 ps-3 text-sm italic text-muted">
                    “{item.quote}”
                  </blockquote>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-xs text-muted">{t(views.disclaimer)}</p>
    </div>
  );
}
