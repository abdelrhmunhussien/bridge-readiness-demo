"use client";

// Employer attribution, worded exactly as approved in FRONTEND_HANDOFF.md
// ("Roles, analysis, what-if"). The employer is the role's employer and source,
// never its checker: no "checked by" or "verified by" anywhere.

import Image from "next/image";

import type { Schemas } from "../../../lib/api/client";
import { useLang, useT } from "../brand/i18n";
import { fill } from "./flow";
import { formatDate } from "./system";

type Employer = Schemas["Employer"];

/** Hiring-board hosts are shown as "{employer}'s job board", never as the raw host. */
const JOB_BOARD_HOSTS = new Set(["job-boards.eu.greenhouse.io", "job-boards.greenhouse.io", "jobs.ashbyhq.com"]);

export function EmployerLogo({ employer, size = 28 }: { employer: Employer; size?: number }) {
  return (
    <span
      className="logo-tile inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md ring-1 ring-line"
      style={{ width: size + 8, height: size + 8 }}
    >
      {/* Same-origin file from public/logos, served as-is: never mirrored, filtered or recoloured.
          Decorative (alt=""): the employer name is always visible next to it (FRONTEND_HANDOFF.md). */}
      <Image
        src={employer.logoPath}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="h-auto max-h-full w-auto max-w-full object-contain"
        style={{ width: size, height: size }}
      />
    </span>
  );
}

/** Logo + employer name, or the plain company name when there is no employer record. */
export function EmployerName({
  employer,
  company,
  size = 28,
  className,
}: {
  employer?: Employer | null;
  company: string;
  size?: number;
  className?: string;
}) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className ?? ""}`}>
      {employer && <EmployerLogo employer={employer} size={size} />}
      <span dir="auto" className="min-w-0 break-words">{employer?.name ?? company}</span>
    </span>
  );
}

type ProvenanceRole = {
  employer?: Employer | null;
  postingId?: string | null;
  sourceUrl?: string | null;
  confidence: Schemas["OpportunityConfidence"];
};

/**
 * "Official posting on amazon.jobs ↗ · Posting 10575522"
 * "Checked against the official posting on 18 Nov 2026"
 * `linkable` is false inside a card that is itself a button (no nested interactive content).
 */
export default function RoleProvenance({ role, linkable = true }: { role: ProvenanceRole; linkable?: boolean }) {
  const t = useT();
  const lang = useLang();
  const { employer, postingId, sourceUrl, confidence } = role;
  const checked = formatDate(confidence.checkedOn, lang);

  let official: string | null = null;
  if (employer) {
    official = JOB_BOARD_HOSTS.has(employer.careersHost)
      ? fill(t("Official posting on {employer}'s job board"), { employer: employer.name })
      : fill(t("Official posting on {host}"), { host: employer.careersHost });
  }

  let checkLine: string | null = null;
  if (checked && confidence.status === "primary_source_checked") {
    checkLine = fill(t("Checked against the official posting on {date}"), { date: checked });
  } else if (checked && confidence.status === "check_outdated") {
    checkLine = fill(t("Last checked against the official posting on {date}"), { date: checked });
  }

  if (!official && !postingId && !checkLine) return null;

  return (
    <div className="space-y-0.5 text-xs leading-relaxed text-muted">
      {(official || postingId) && (
        <p className="flex flex-wrap items-center gap-x-1.5">
          {official && sourceUrl && linkable ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-accent underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {official} <span aria-hidden>↗</span>
              <span className="sr-only"> {t("(opens in a new tab)")}</span>
            </a>
          ) : (
            official && <span>{official}</span>
          )}
          {official && postingId && <span aria-hidden>·</span>}
          {postingId && <span dir="auto">{fill(t("Posting {id}"), { id: postingId })}</span>}
        </p>
      )}
      {checkLine && <p>{checkLine}</p>}
    </div>
  );
}
