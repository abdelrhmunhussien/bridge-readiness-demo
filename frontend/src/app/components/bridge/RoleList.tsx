"use client";

import { ArrowRight, Briefcase, CalendarClock, MapPin, SearchX } from "lucide-react";
import type { ReactNode } from "react";

import { ROLE_FAMILY_LABELS } from "../../../lib/contract";
import ConfidenceLabel from "./ConfidenceLabel";
import RoleProvenance, { EmployerName } from "./RoleProvenance";
import { RoleTypeLabel, fill, type ApiRole } from "./flow";
import { cx, formatDate } from "./system";
import { useLang, useT } from "../brand/i18n";
import T from "../brand/T";

export function RoleListSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-hidden>
      {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}
    </div>
  );
}

/**
 * One role card. The card is not itself a button, so the "Official posting ↗" link
 * and the open-report button are separate, keyboard-reachable controls.
 */
export function RoleCard({
  role,
  onPick,
  extra,
  badge,
  highlighted = false,
}: {
  role: ApiRole;
  onPick: (role: ApiRole) => void;
  extra?: ReactNode;
  badge?: ReactNode;
  highlighted?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const deadline = formatDate(role.deadline, lang);
  return (
    <article
      className={cx(
        "flex h-full flex-col rounded-2xl border bg-surface p-4 sm:p-5",
        highlighted ? "border-accent/50" : "border-line",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <EmployerName employer={role.employer} company={role.company} size={22} />
        {badge}
      </div>
      <h3 dir="auto" className="mt-2 break-words text-base font-semibold leading-snug text-text">{role.title}</h3>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
        <li className={cx("inline-flex items-center gap-1.5", role.type === "experienced_job" && "font-semibold text-text")}>
          <Briefcase aria-hidden className="h-3.5 w-3.5" />
          <RoleTypeLabel type={role.type} /> · <T>{ROLE_FAMILY_LABELS[role.roleFamily]}</T>
        </li>
        <li dir="auto" className="inline-flex min-w-0 items-center gap-1.5 break-words"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />{role.location}</li>
        <li className="inline-flex items-center gap-1.5">
          <CalendarClock aria-hidden className="h-3.5 w-3.5" />
          {deadline ? fill(t("Deadline {date}"), { date: deadline }) : t("Deadline not published")}
        </li>
      </ul>
      <div className="mt-3">
        <RoleProvenance role={role} />
      </div>
      {extra && <div className="mt-3">{extra}</div>}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
        <ConfidenceLabel confidence={role.confidence} size="xs" />
        <button
          type="button"
          onClick={() => onPick(role)}
          aria-label={fill(t("See my readiness for {title}"), { title: role.title })}
          className="group inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-raised px-3 text-xs font-semibold text-text transition-colors hover:border-accent/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <T>See my readiness</T>
          <ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </article>
  );
}

export default function RoleList({ roles, onPick }: { roles: ApiRole[]; onPick: (role: ApiRole) => void }) {
  if (roles.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
        <SearchX aria-hidden className="h-8 w-8 text-muted" />
        <p className="mt-3 text-base font-medium text-text"><T>No checked roles yet.</T></p>
        <p className="mt-1 max-w-sm text-sm text-muted">
          <T>Roles appear here only after a person checks them against the official source. Check back soon.</T>
        </p>
      </div>
    );
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {roles.map((role) => (
        <li key={role.roleId}>
          <RoleCard role={role} onPick={onPick} />
        </li>
      ))}
    </ul>
  );
}
