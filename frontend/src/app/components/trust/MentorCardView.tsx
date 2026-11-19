"use client";

import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "../../../lib/api/client";
import { useT } from "../brand/i18n";
import TrustBadge from "../bridge/TrustBadge";
import { CARD, LINK } from "./ui";

export const MENTOR_LABEL: Record<Schemas["MentorCard"]["label"], string> = {
  founding: "Founding mentor",
  alumni: "Alumni mentor",
  expert: "Expert mentor",
};

const STYLE_LABEL: Record<Schemas["MentorCard"]["styles"][number], string> = {
  direct: "Direct critique",
  encouraging: "Encouraging",
  structured: "Structured",
  open: "Open-ended",
};

const LANGUAGE_LABEL: Record<Schemas["MentorCard"]["languages"][number], string> = { ar: "Arabic", en: "English" };

/** One listed mentor, with only the public fields the mentor approved. */
export default function MentorCardView({ mentor, children }: { mentor: Schemas["MentorCard"]; children?: ReactNode }) {
  const t = useT();
  return (
    <article className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 dir="auto" className="break-words text-base font-semibold text-text">{mentor.displayName}</h3>
        <span className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">
          {t(MENTOR_LABEL[mentor.label])}
        </span>
      </div>
      {mentor.roles.length > 0 && <p dir="auto" className="mt-1 break-words text-sm text-muted">{mentor.roles.join(" · ")}</p>}
      <p className="mt-2 text-xs text-muted">
        {mentor.languages.map((l) => t(LANGUAGE_LABEL[l])).join(" · ")}
        {mentor.styles.length > 0 && ` · ${mentor.styles.map((s) => t(STYLE_LABEL[s])).join(" · ")}`}
      </p>
      {mentor.companyDisclosure && (
        <p dir="auto" className="mt-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">{mentor.companyDisclosure}</p>
      )}
      {mentor.expertise.length > 0 && (
        <ul className="mt-3 space-y-2">
          {mentor.expertise.map((item) => (
            <li key={item.skill} className="flex flex-wrap items-center gap-2 text-sm">
              <span dir="auto" className="font-medium text-text">{item.skill}</span>
              <TrustBadge level={item.trustLevel} size="xs" />
              <span dir="auto" className="w-full break-words text-xs text-muted">{item.evidenceSummary}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {mentor.bookingUrl && (
          <a href={mentor.bookingUrl} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-1.5 text-sm`}>
            {t("Book a session")} <ExternalLink aria-hidden className="h-3.5 w-3.5" />
          </a>
        )}
        {!mentor.canReceiveShares && <span className="text-xs text-muted">{t("This mentor isn't set up yet.")}</span>}
      </div>
      {children}
    </article>
  );
}
