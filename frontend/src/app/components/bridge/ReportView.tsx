"use client";

import { Briefcase, CalendarClock, Info, MapPin, MessageSquareText } from "lucide-react";
import { useState } from "react";
import Link from "next/link";

import type { AnalyzeResponse, CandidateProfile, EvidenceItem } from "../../../lib/contract";
import { ROLE_FAMILY_LABELS } from "../../../lib/contract";
import ConfidenceLabel from "./ConfidenceLabel";
import CriterionRow from "./CriterionRow";
import SkillGraph from "../tracks/SkillGraph";
import EligibilityRows from "./EligibilityRows";
import FitMeter from "./FitMeter";
import ReadinessRing from "./ReadinessRing";
import TopGapCard from "./TopGapCard";
import WhatIfPanel from "./WhatIfPanel";
import ProgressionPanel from "./ProgressionPanel";
import RequirementUpdates from "./RequirementUpdates";
import RoleProvenance, { EmployerName } from "./RoleProvenance";
import SaveShareBar from "../trust/SaveShareBar";
import { RoleTypeLabel, fill, type ApiRole } from "./flow";
import { cx, formatDate, READINESS_DISCLAIMER } from "./system";
import { useLang, useT } from "../brand/i18n";
import T from "../brand/T";

function ViewCard({ title, question, children }: { title: string; question: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-2xl border border-line bg-surface p-5">
      <h3 className="text-sm font-semibold text-text"><T>{title}</T></h3>
      <p className="mt-0.5 text-xs text-muted"><T>{question}</T></p>
      <div className="mt-5 flex-1">{children}</div>
    </section>
  );
}

export function ReportSkeleton({ message }: { message: string }) {
  return (
    <div aria-busy="true">
      <p role="status" className="mb-4 text-sm text-muted">{message}</p>
      <div className="skeleton h-28 rounded-2xl" />
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="skeleton h-64 rounded-2xl" />)}
      </div>
      <div className="mt-6 skeleton h-40 rounded-2xl" />
    </div>
  );
}

export default function ReportView({
  report,
  profile,
  evidence,
  targetRoleId = null,
  onOpenRole,
  onRecheck,
}: {
  report: AnalyzeResponse;
  profile: CandidateProfile;
  evidence: EvidenceItem[];
  targetRoleId?: string | null;
  onOpenRole?: (roleId: string) => void;
  /** Re-runs /api/analyze for this role when its requirement set has a newer version. */
  onRecheck?: () => void | Promise<void>;
}) {
  const t = useT();
  const lang = useLang();
  const { views, ruleVersions } = report;
  // The analyze response carries the full RoleSummary (employer, postingId, sourceUrl, type).
  const role = report.role as unknown as ApiRole;
  const [focus, setFocus] = useState<string | null>(null);
  const evidenceById = new Map(evidence.map((item) => [item.id, item]));
  const maxWeight = Math.max(0, ...views.criteria.map((c) => c.weight));
  const deadline = formatDate(role.deadline, lang);

  function tryTopGap() {
    if (!views.topGap) return;
    setFocus(views.topGap.criterionId);
    document.getElementById(`whatif-${views.topGap.criterionId}`)?.scrollIntoView({
      behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  }

  return (
    <div className="space-y-8">
      <header className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <EmployerName employer={role.employer} company={role.company} size={28} className="text-base text-muted" />
            <h2 dir="auto" className="mt-2 break-words text-2xl font-semibold leading-tight text-text sm:text-3xl">{role.title}</h2>
            {role.employer?.legalEntity && (
              <p dir="auto" className="mt-1 break-words text-xs text-muted">{role.employer.legalEntity}</p>
            )}
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
              <li className={cx("inline-flex items-center gap-1.5", role.type === "experienced_job" && "font-semibold text-text")}><Briefcase aria-hidden className="h-3.5 w-3.5" /><RoleTypeLabel type={role.type} /> · <T>{ROLE_FAMILY_LABELS[role.roleFamily]}</T></li>
              <li dir="auto" className="inline-flex min-w-0 items-center gap-1.5 break-words"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />{role.location}</li>
              <li className="inline-flex items-center gap-1.5"><CalendarClock aria-hidden className="h-3.5 w-3.5" />{deadline ? fill(t("Deadline {date}"), { date: deadline }) : t("Deadline not published")}</li>
            </ul>
            <div className="mt-3"><RoleProvenance role={role} /></div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 lg:items-end">
            <p className="text-xs text-muted"><T>Opportunity confidence</T></p>
            <ConfidenceLabel confidence={views.confidence} />
          </div>
        </div>
        <p className="mt-4 border-t border-line pt-3 font-mono text-[11px] text-muted">
          Rules {ruleVersions.readiness} · {ruleVersions.fit} · {ruleVersions.eligibility} · requirement set v{ruleVersions.requirementSet}
        </p>
      </header>

      <RequirementUpdates roleId={role.roleId} analysedVersion={ruleVersions.requirementSet} onRecheck={onRecheck} />

      {/* Save and share (owned by the trust/people screens; placeholder until replaced). */}
      <SaveShareBar roleId={role.roleId} profile={profile} evidence={evidence} links={report.links} />

      <div>
        <div className="grid gap-4 lg:grid-cols-3">
          <ViewCard title="Readiness" question="How strong is the evidence for the selection criteria?">
            <div className="flex justify-center"><ReadinessRing score={views.readiness.score} /></div>
          </ViewCard>
          <ViewCard title="Fit" question="How relevant is your profile, and does this role move you toward your target?">
            <FitMeter score={views.fit.score} goalAlignment={views.fit.goalAlignment} />
          </ViewCard>
          <ViewCard title="Eligibility" question="Do you appear to meet the mandatory requirements?">
            <EligibilityRows rows={views.eligibility} />
          </ViewCard>
        </div>
        {views.disclaimer && views.disclaimer !== READINESS_DISCLAIMER && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <Info aria-hidden className="h-4 w-4 shrink-0" /> <span dir="auto" className="break-words">{views.disclaimer}</span>
          </p>
        )}
      </div>

      {report.explanation && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-text">
            <MessageSquareText aria-hidden className="h-4 w-4 text-muted" /> <T>In plain words</T>
          </h3>
            <p dir="auto" className="mt-2 max-w-3xl break-words text-sm leading-relaxed text-muted">{report.explanation}</p>
          <p className="mt-2 text-[11px] text-muted"><T>Written by AI from the computed results. The numbers come from code.</T></p>
        </section>
      )}

      <SkillGraph criteria={views.criteria} evidence={evidence} />

      <section aria-labelledby="evidence-heading">
        <h2 id="evidence-heading" className="text-xl font-semibold text-text"><T>The evidence behind your readiness</T></h2>
        <p className="mt-1 text-sm text-muted"><T>Each selection criterion, its best evidence and where that evidence came from.</T></p>
        <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-4">
            <TopGapCard gap={views.topGap} maxWeight={maxWeight} onTryWhatIf={tryTopGap} />
            {views.criteria.length > 0 ? (
              <ul className="space-y-2.5">
                {views.criteria.map((criterion) => (
                  <CriterionRow
                    key={criterion.criterionId}
                    criterion={criterion}
                    maxWeight={maxWeight}
                    evidenceById={evidenceById}
                    highlighted={criterion.criterionId === views.topGap?.criterionId}
                    badge={{ roleId: role.roleId, evidence, links: report.links }}
                  />
                ))}
              </ul>
            ) : (
              <div className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
                <T>No selection criteria were returned for this report.</T>
              </div>
            )}
          </div>
          <div className="rounded-2xl lg:sticky lg:top-14 lg:max-h-[calc(100vh-4.5rem)] lg:overflow-y-auto">
            <WhatIfPanel
              roleId={role.roleId}
              profile={profile}
              evidence={evidence}
              links={report.links}
              criteria={views.criteria}
              baseline={{ fit: views.fit.score, readiness: views.readiness.score }}
              focusCriterionId={focus}
            />
          </div>
        </div>
      </section>

      <ProgressionPanel
        roleId={role.roleId}
        evidence={evidence}
        links={report.links}
        targetRoleId={targetRoleId}
        onOpenRole={onOpenRole}
      />

      <section aria-labelledby="practise-heading" className="rounded-2xl border border-accent/30 bg-accent/[0.05] p-5 sm:p-6">
        <h3 id="practise-heading" className="flex items-center gap-2 text-sm font-semibold text-text">
          <MessageSquareText aria-hidden className="h-4 w-4" /> <T>Practise the interview</T>
        </h3>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          <T>Answer one first-round question for a tech internship, out loud or typed. You get a content band with the exact quote behind it, plus measured delivery. Practice feedback, not a hiring prediction.</T>
        </p>
        <Link
          href="/interview"
          className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        >
          <T>Start interview practice</T>
        </Link>
      </section>
    </div>
  );
}
