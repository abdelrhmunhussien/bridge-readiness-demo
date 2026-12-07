"use client";

import type { Schemas } from "../../../lib/api/client";
import { EmployerLogo } from "../bridge/RoleProvenance";
import { fill } from "../bridge/flow";
import { useT } from "../brand/i18n";

export type RolesState =
  | { status: "loading" }
  | { status: "error"; detail: string }
  | { status: "ready"; roles: Schemas["RoleSummary"][]; fixtures: boolean };

/** Real employers in the live role list (GET /api/roles), each once, in list order. */
function employersOf(roles: Schemas["RoleSummary"][]) {
  const seen = new Map<string, Schemas["Employer"]>();
  roles.forEach((role) => {
    if (role.employer && !seen.has(role.employer.name)) seen.set(role.employer.name, role.employer);
  });
  return [...seen.values()];
}

/** Hero chip: the real number of roles in the list. Shown only for real (non-fixture) data. */
export function RoleCountChip({ state }: { state: RolesState }) {
  const t = useT();
  if (state.status !== "ready" || state.fixtures || state.roles.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted">
      <span className="h-1.5 w-1.5 rounded-full bg-good" aria-hidden />
      {fill(t("{count} real roles in the list today"), { count: state.roles.length })}
    </span>
  );
}

/**
 * The employers behind the real roles, with their own logos (public/logos, same
 * origin). Employer is never the checker: the line under the logos says so.
 */
export function RealEmployers({ state }: { state: RolesState }) {
  const t = useT();
  if (state.status === "loading") return <div className="skeleton h-16 rounded-2xl" aria-hidden />;
  if (state.status === "error") {
    return (
      <p role="status" className="rounded-2xl border border-line bg-surface p-4 text-sm text-warn">
        {t("The role list could not be loaded.")} <span dir="auto">{state.detail}</span>
      </p>
    );
  }
  if (state.fixtures) return null; // dev fixtures are not real roles; the flow shows its own banner
  const employers = employersOf(state.roles);
  if (employers.length === 0) return null;
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm font-semibold text-text">
        {fill(t("{count} real roles in the list today, from official postings by:"), { count: state.roles.length })}
      </p>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-3">
        {employers.map((employer) => (
          <li key={employer.name} className="flex items-center gap-2 text-sm text-text">
            <EmployerLogo employer={employer} size={20} />
            <span dir="auto">{employer.name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-5 text-muted">
        {t("Each employer published its own posting. BRIDGE checks the posting; the employers do not endorse BRIDGE.")}
      </p>
    </div>
  );
}
