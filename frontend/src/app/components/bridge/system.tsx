// One visual system for trust levels, eligibility states and criterion status.
// Every state is shown as icon + text label + colour, so it reads without colour.

import {
  Award,
  BadgeCheck,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CircleMinus,
  CircleX,
  History,
  Link2,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import type {
  CriterionStatus,
  EligibilityState,
  OpportunityConfidence,
  SourceType,
  TrustLevel,
} from "../../../lib/contract";

export type Tone = "slate" | "sky" | "emerald" | "violet" | "amber" | "rose" | "cyan";

export const TONE_TEXT: Record<Tone, string> = {
  slate: "text-slate-300",
  sky: "text-sky-300",
  emerald: "text-emerald-300",
  violet: "text-violet-300",
  amber: "text-amber-300",
  rose: "text-rose-300",
  cyan: "text-cyan-300",
};

export const TONE_CHIP: Record<Tone, string> = {
  slate: "border-slate-500/40 bg-slate-500/10 text-slate-200",
  sky: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  emerald: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  violet: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  amber: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  rose: "border-rose-400/40 bg-rose-400/10 text-rose-200",
  cyan: "border-cyan-400/40 bg-cyan-400/10 text-cyan-200",
};

type StateMeta = { label: string; icon: LucideIcon; tone: Tone; description: string };

export const TRUST_META: Record<TrustLevel, StateMeta & { rung: number }> = {
  claimed: { rung: 1, label: "Claimed", icon: CircleDashed, tone: "slate", description: "Only you say it" },
  supported: { rung: 2, label: "Supported", icon: Link2, tone: "sky", description: "A second source you provided agrees" },
  verified: { rung: 3, label: "Verified", icon: ShieldCheck, tone: "emerald", description: "BRIDGE confirmed it exists with an independent source" },
  demonstrated: { rung: 4, label: "Demonstrated", icon: Award, tone: "violet", description: "Shown and reviewed inside BRIDGE" },
};

export const ELIGIBILITY_META: Record<EligibilityState, StateMeta> = {
  appears_satisfied: { label: "Appears satisfied", icon: CircleCheck, tone: "emerald", description: "This requirement appears to be met" },
  appears_unmet: { label: "Appears unmet", icon: CircleX, tone: "rose", description: "This requirement appears not to be met" },
  unresolved: { label: "Unresolved", icon: CircleHelp, tone: "amber", description: "Not enough information yet. This is not a failure" },
  not_applicable: { label: "Not applicable", icon: CircleMinus, tone: "slate", description: "This requirement does not apply" },
};

export const STATUS_META: Record<CriterionStatus, StateMeta> = {
  met: { label: "Met", icon: CircleCheck, tone: "emerald", description: "Strong evidence linked" },
  partial: { label: "Partial", icon: CircleDot, tone: "amber", description: "Some evidence linked" },
  missing: { label: "Missing", icon: Circle, tone: "rose", description: "No evidence linked yet" },
};

export const CONFIDENCE_META: Record<OpportunityConfidence["status"], Omit<StateMeta, "label">> = {
  primary_source_checked: { icon: BadgeCheck, tone: "emerald", description: "A person checked the official source within 30 days" },
  check_outdated: { icon: History, tone: "amber", description: "The last human check is older than 30 days" },
  unverified: { icon: CircleHelp, tone: "slate", description: "Not yet checked against an official source" },
  warning: { icon: TriangleAlert, tone: "rose", description: "Something about this role needs attention" },
};

export const SOURCE_LABELS: Record<SourceType, string> = {
  cv: "CV",
  manual: "Manual entry",
  linkedin_pdf: "LinkedIn PDF",
  social_export: "Social media export",
  screenshot: "Screenshot",
  certificate_upload: "Uploaded certificate",
  github: "GitHub",
  credential_url: "Credential link",
  referee: "Referee",
  project_review: "Project review",
  mentor_review: "Mentor review",
  assessment: "Assessment",
  recorded_answer: "Recorded answer",
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : dateFormatter.format(date);
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Generic state chip: icon + label, coloured by tone. */
export function StateChip({
  icon: Icon,
  label,
  tone,
  title,
  size = "sm",
}: {
  icon: LucideIcon;
  label: string;
  tone: Tone;
  title?: string;
  size?: "xs" | "sm";
}) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
        size === "xs" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        TONE_CHIP[tone],
      )}
    >
      <Icon aria-hidden className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={2.25} />
      {label}
    </span>
  );
}
