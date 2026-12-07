"use client";

// "Where you are": the analysed role with the approved provenance wording, and
// Readiness and Fit exactly as stored from /api/analyze.

import { Briefcase, MapPin } from "lucide-react";

import { ROLE_FAMILY_LABELS, type AnalyzeResponse, type RoleFamily } from "../../../lib/contract";
import ConfidenceLabel from "../bridge/ConfidenceLabel";
import FitMeter from "../bridge/FitMeter";
import ReadinessRing from "../bridge/ReadinessRing";
import RoleProvenance, { EmployerName } from "../bridge/RoleProvenance";
import { RoleTypeLabel, type ApiRole } from "../bridge/flow";
import { cx } from "../bridge/system";
import { useT } from "../brand/i18n";
import T from "../brand/T";
import { SectionHeading } from "./ui";

export default function WhereYouAre({
  analysis,
  targetFamily,
}: {
  analysis: AnalyzeResponse;
  targetFamily: RoleFamily | null | undefined;
}) {
  const t = useT();
  // The analyze response carries the full RoleSummary (employer, postingId, sourceUrl, type).
  const role = analysis.role as unknown as ApiRole;
  const { views } = analysis;

  return (
    <section aria-labelledby="path-now-heading">
      <SectionHeading id="path-now-heading" step={1} title="Where you are" />
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        <article className="min-w-0 rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <EmployerName employer={role.employer} company={role.company} size={24} className="text-sm text-muted" />
            <ConfidenceLabel confidence={views.confidence} />
          </div>
          <h3 dir="auto" className="mt-3 break-words text-xl font-semibold leading-snug text-text sm:text-2xl">{role.title}</h3>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
            <li className={cx("inline-flex items-center gap-1.5", role.type === "experienced_job" && "font-semibold text-text")}>
              <Briefcase aria-hidden className="h-3.5 w-3.5" />
              <RoleTypeLabel type={role.type} /> · <T>{ROLE_FAMILY_LABELS[role.roleFamily]}</T>
            </li>
            {role.location && (
              <li dir="auto" className="inline-flex min-w-0 items-center gap-1.5 break-words">
                <MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />{role.location}
              </li>
            )}
          </ul>
          <div className="mt-3"><RoleProvenance role={role} /></div>
          <p className="mt-4 border-t border-line pt-3 text-sm text-muted">
            {t("Your target role family")}:{" "}
            <span className="font-medium text-text">
              {targetFamily ? t(ROLE_FAMILY_LABELS[targetFamily]) : targetFamily === null ? t("Not sure yet") : t("Not chosen yet")}
            </span>
          </p>
        </article>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:w-[30rem]">
          <div className="flex flex-col items-center rounded-2xl border border-line bg-surface p-5">
            <p className="self-start text-sm font-semibold text-text"><T>Readiness</T></p>
            <div className="mt-3"><ReadinessRing score={views.readiness.score} size={132} label={t("Readiness")} /></div>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5">
            <p className="text-sm font-semibold text-text"><T>Fit</T></p>
            <div className="mt-3"><FitMeter score={views.fit.score} goalAlignment={views.fit.goalAlignment} /></div>
          </div>
        </div>
      </div>
    </section>
  );
}
