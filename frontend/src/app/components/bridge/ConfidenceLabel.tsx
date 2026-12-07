"use client";

import type { OpportunityConfidence } from "../../../lib/contract";
import { translate, useLang, type Lang } from "../brand/i18n";
import { fill } from "./flow";
import { CONFIDENCE_META, StateChip, formatDate } from "./system";

/** The chip text, in the interface language, with the check date formatted for that language. */
export function confidenceText(confidence: OpportunityConfidence, lang: Lang = "en"): string {
  const t = (text: string) => translate(text, lang);
  const checked = formatDate(confidence.checkedOn, lang);
  switch (confidence.status) {
    case "primary_source_checked":
      return checked ? fill(t("Primary-source checked on {date}"), { date: checked }) : t("Primary-source checked");
    case "check_outdated":
      return checked ? fill(t("Check outdated · last checked on {date}"), { date: checked }) : t("Check outdated");
    case "warning":
      return t("Warning signals");
    default:
      return t("Unverified");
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
  const lang = useLang();
  const meta = CONFIDENCE_META[confidence.status];
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <StateChip
        icon={meta.icon}
        tone={meta.tone}
        label={confidenceText(confidence, lang)}
        title={translate(meta.description, lang)}
        size={size}
      />
      {showNote && confidence.note && (
        <span dir="auto" className="break-words text-xs text-muted">{confidence.note}</span>
      )}
    </span>
  );
}
