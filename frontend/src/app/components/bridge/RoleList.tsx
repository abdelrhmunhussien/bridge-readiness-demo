"use client";

import { ArrowRight, Briefcase, CalendarClock, MapPin, SearchX } from "lucide-react";

import type { RoleSummary } from "../../../lib/contract";
import { ROLE_FAMILY_LABELS } from "../../../lib/contract";
import ConfidenceLabel from "./ConfidenceLabel";
import { formatDate } from "./system";
import T from "../brand/T";

const TYPE_LABELS: Record<RoleSummary["type"], string> = {
  internship: "Internship",
  entry_level_job: "Entry-level job",
};

export function RoleListSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-hidden>
      {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}
    </div>
  );
}

export default function RoleList({ roles, onPick }: { roles: RoleSummary[]; onPick: (role: RoleSummary) => void }) {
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
      {roles.map((role) => {
        const deadline = formatDate(role.deadline);
        return (
          <li key={role.roleId}>
            <button
              type="button"
              onClick={() => onPick(role)}
              className="group flex h-full w-full flex-col rounded-2xl border border-line bg-surface p-4 text-left transition-colors hover:border-accent/50 hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p dir="auto" className="break-words text-base font-semibold leading-snug text-text">{role.title}</p>
                  <p dir="auto" className="mt-1 break-words text-sm text-muted">{role.company}</p>
                </div>
                <ArrowRight aria-hidden className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
                <li className="inline-flex items-center gap-1.5"><Briefcase aria-hidden className="h-3.5 w-3.5" /><T>{TYPE_LABELS[role.type]}</T> · <T>{ROLE_FAMILY_LABELS[role.roleFamily]}</T></li>
                <li dir="auto" className="inline-flex min-w-0 items-center gap-1.5 break-words"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" />{role.location}</li>
                <li className="inline-flex items-center gap-1.5"><CalendarClock aria-hidden className="h-3.5 w-3.5" />{deadline ? `Deadline ${deadline}` : "Deadline not published"}</li>
              </ul>
              <div className="mt-auto pt-4">
                <ConfidenceLabel confidence={role.confidence} size="xs" />
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
