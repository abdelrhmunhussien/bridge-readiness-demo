import type { OpportunityConfidence } from "../../../lib/contract";
import { CONFIDENCE_META, StateChip, formatDate } from "./system";

export function confidenceText(confidence: OpportunityConfidence): string {
  const checked = formatDate(confidence.checkedOn);
  switch (confidence.status) {
    case "primary_source_checked":
      return checked ? `Primary-source checked on ${checked}` : "Primary-source checked";
    case "check_outdated":
      return checked ? `Check outdated · last checked on ${checked}` : "Check outdated";
    case "warning":
      return "Warning signals";
    default:
      return "Unverified";
  }
}

/** Opportunity Confidence: a label, never a number. */
export default function ConfidenceLabel({
  confidence,
  showNote = true,
  size = "sm",
}: {
  confidence: OpportunityConfidence;
  showNote?: boolean;
  size?: "xs" | "sm";
}) {
  const meta = CONFIDENCE_META[confidence.status];
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <StateChip icon={meta.icon} tone={meta.tone} label={confidenceText(confidence)} title={meta.description} size={size} />
      {showNote && confidence.note && (
        <span dir="auto" className="break-words text-xs text-muted">{confidence.note}</span>
      )}
    </span>
  );
}
