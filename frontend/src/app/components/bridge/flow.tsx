"use client";

// Shared pieces for the screens wired to the typed client (lib/api/client.ts):
// API error display (detail as-is, Retry-After on 429), template strings for i18n,
// and the role type label (experienced roles are always labelled as such).

import { RotateCcw } from "lucide-react";

import type { ApiError, Schemas } from "../../../lib/api/client";
import type { CriterionLink, EvidenceItem } from "../../../lib/contract";
import { useT } from "../brand/i18n";
import T from "../brand/T";

export type ApiRole = Schemas["RoleSummary"];
export type ApiEvidence = Schemas["EvidenceItem"];
export type RoleType = ApiRole["type"];

/** Fill `{name}` placeholders in an already-translated template. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** Same items, typed for the generated client. Signatures and every field pass through untouched. */
export function toApiEvidence(items: readonly EvidenceItem[]): ApiEvidence[] {
  return items as unknown as ApiEvidence[];
}

export function toApiLinks(links: readonly CriterionLink[]): Schemas["CriterionLink"][] {
  return links as unknown as Schemas["CriterionLink"][];
}

/** Items from the generated client, typed for the existing Day 1 screens. */
export function fromApiEvidence(items: readonly ApiEvidence[]): EvidenceItem[] {
  return items as unknown as EvidenceItem[];
}

export const ROLE_TYPE_LABELS: Record<RoleType, string> = {
  internship: "Internship",
  entry_level_job: "Entry-level job",
  experienced_job: "Experienced role",
};

export function RoleTypeLabel({ type }: { type: RoleType }) {
  return <T>{ROLE_TYPE_LABELS[type] ?? "Entry-level job"}</T>;
}

/** API error: the `detail` exactly as returned, plus the Retry-After wait on 429. */
export function ApiErrorNote({ error, onRetry, className }: { error: ApiError; onRetry?: () => void; className?: string }) {
  const t = useT();
  return (
    <div
      role="alert"
      className={`flex flex-col items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm text-warn ${className ?? ""}`}
    >
      <span dir="auto" className="break-words">{error.detail}</span>
      {error.status === 429 && error.retryAfter && (
        <span className="text-xs">{fill(t("You can try again in {seconds} seconds."), { seconds: error.retryAfter })}</span>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-warn/40 px-3 py-1.5 text-xs font-semibold hover:bg-warn/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <RotateCcw aria-hidden className="h-3.5 w-3.5" /> <T>Try again</T>
        </button>
      )}
    </div>
  );
}

/** A score with its basis: analysed numbers stay plain; carried numbers are always marked as estimates. */
export function BasisScore({ label, score }: { label: string; score: { score: number; basis: "analysed" | "carried" } | null }) {
  const t = useT();
  if (!score) return null;
  return (
    <span className="inline-flex items-baseline gap-1.5 text-xs text-muted">
      <T>{label}</T>
      <span className="text-sm font-semibold tabular-nums text-text">
        {score.basis === "carried" ? `~${score.score}` : score.score}
      </span>
      {score.basis === "carried" ? (
        <span className="rounded border border-dashed border-line px-1 text-[11px]">{t("Estimate")}</span>
      ) : (
        <span className="text-[11px]">{t("Analysed")}</span>
      )}
    </span>
  );
}

export const CARRIED_NOTE = "Estimate: carried from skills your evidence already backs for the role you analysed. Open the role for an analysed number.";

/** Abort-safe wrapper: returns undefined when the call was aborted. */
export async function safeCall<T>(call: () => Promise<T>): Promise<T | undefined> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return undefined;
    throw error;
  }
}
