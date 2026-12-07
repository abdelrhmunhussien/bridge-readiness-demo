"use client";

import { BadgeCheck, ExternalLink, Share2, ShieldAlert, Sparkles, UserCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import type { Schemas } from "../../../lib/api/client";
import { useLang, useT } from "../brand/i18n";
import { fill } from "../bridge/flow";
import TrustBadge from "../bridge/TrustBadge";
import MentorAvatar from "./MentorAvatar";
import { BTN_SECONDARY, CARD, LINK } from "./ui";

type Card = Schemas["MentorCard"];

export const MENTOR_LABEL: Record<Card["label"], string> = {
  founding: "Founding mentor",
  alumni: "Alumni mentor",
  expert: "Expert mentor",
};

const STYLE_LABEL: Record<Card["styles"][number], string> = {
  direct: "Direct critique",
  encouraging: "Encouraging",
  structured: "Structured",
  open: "Open-ended",
};

const LANGUAGE_LABEL: Record<Card["languages"][number], string> = { ar: "Arabic", en: "English" };
const TRUST_RANK = ["claimed", "supported", "verified", "demonstrated"] as const;

/** The weakest trust level among the mentor's expertise: what the topics can honestly claim. */
function topicTrust(mentor: Card): Card["expertise"][number]["trustLevel"] | null {
  if (mentor.expertise.length === 0) return null;
  return mentor.expertise.reduce<Card["expertise"][number]["trustLevel"]>(
    (low, item) => (TRUST_RANK.indexOf(item.trustLevel) < TRUST_RANK.indexOf(low) ? item.trustLevel : low),
    "demonstrated",
  );
}

export function topicLabel(topic: Card["topics"][number], lang: string): string {
  return lang === "ar" && topic.labelAr ? topic.labelAr : topic.label;
}

export function UnverifiedChip() {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-warn/40 bg-warn/10 px-2 py-0.5 text-[11px] font-semibold text-warn">
      <ShieldAlert aria-hidden className="h-3 w-3" />
      {t("Unverified profile")}
    </span>
  );
}

/** Why this mentor came up in "Best matches": reasons and matched terms from the API, as sent. */
export function MatchReasons({ match }: { match: Schemas["MentorMatch"] }) {
  const t = useT();
  return (
    <div className="mt-4 rounded-xl border border-line bg-raised p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t("Why this mentor")}</p>
      <ul className="mt-1.5 space-y-1 text-sm leading-relaxed text-text">
        {match.reasons.map((reason) => (
          <li key={reason} className="flex gap-2">
            <Sparkles aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
            <span dir="auto">{reason}</span>
          </li>
        ))}
      </ul>
      {match.matchedKeywords.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          {t("Matched keywords")}: <span dir="auto">{match.matchedKeywords.join(", ")}</span>
        </p>
      )}
    </div>
  );
}

/**
 * One listed mentor, with only the public fields the mentor approved. Share and review
 * requests need the mentor's BRIDGE account, so both stay disabled until `canReceiveShares`.
 */
export default function MentorCardView({ mentor, children }: { mentor: Card; children?: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const trust = topicTrust(mentor);
  const extra = mentor.experience.find((line) => !mentor.roles.includes(line));
  const known = [
    ...mentor.languages.map((l) => t(LANGUAGE_LABEL[l])),
    ...mentor.styles.map((s) => t(STYLE_LABEL[s])),
  ];

  return (
    <article className={`${CARD} flex h-full flex-col`}>
      <div className="flex items-start gap-3">
        <MentorAvatar name={mentor.displayName} photoPath={mentor.photoPath} />
        <div className="min-w-0 flex-1">
          <h3 dir="auto" className="break-words text-base font-semibold text-text">{mentor.displayName}</h3>
          {mentor.roles[0] && <p dir="auto" className="mt-0.5 line-clamp-2 break-words text-sm text-muted">{mentor.roles[0]}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-muted">
              {t(MENTOR_LABEL[mentor.label])}
            </span>
            {mentor.verificationStatus === "unverified" && <UnverifiedChip />}
            {mentor.acceptingRequests ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-good/40 bg-good/10 px-2 py-0.5 text-[11px] font-semibold text-good">
                <BadgeCheck aria-hidden className="h-3 w-3" />
                {t("Accepting requests")}
              </span>
            ) : (
              <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-muted">
                {t("Not taking requests now")}
              </span>
            )}
          </div>
        </div>
      </div>

      {extra && <p dir="auto" className="mt-3 line-clamp-3 break-words text-sm leading-relaxed text-muted">{extra}</p>}

      {mentor.topics.length > 0 && (
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{t("Can help with")}</p>
            {trust && <TrustBadge level={trust} size="xs" />}
          </div>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {mentor.topics.map((topic) => (
              <li key={topic.id} dir="auto" className="rounded-full border border-line bg-raised px-2.5 py-1 text-xs font-medium text-text">
                {topicLabel(topic, lang)}
              </li>
            ))}
          </ul>
        </div>
      )}

      {known.length > 0 && <p className="mt-3 text-xs text-muted">{known.join(" · ")}</p>}
      {mentor.companyDisclosure && (
        <p dir="auto" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">{mentor.companyDisclosure}</p>
      )}

      {mentor.verificationNote && (
        <details className="mt-3 text-xs text-muted">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium hover:text-text">{t("What was checked")}</summary>
          <p dir="auto" className="leading-relaxed">{mentor.verificationNote}</p>
        </details>
      )}

      {children}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {mentor.linkedinUrl && (
            <a href={mentor.linkedinUrl} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex min-h-11 items-center gap-1.5`}>
              {t("LinkedIn")} <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </a>
          )}
          {mentor.bookingUrl ? (
            <a href={mentor.bookingUrl} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex min-h-11 items-center gap-1.5`}>
              {t("Book a session")} <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </a>
          ) : (
            <span className="text-xs text-muted">{t("Booking link not provided")}</span>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {mentor.canReceiveShares ? (
            <>
              <Link href="/" className={BTN_SECONDARY}><Share2 aria-hidden className="h-4 w-4" /> {t("Share an analysis")}</Link>
              <Link href="/path" className={BTN_SECONDARY}><UserCheck aria-hidden className="h-4 w-4" /> {t("Request a review")}</Link>
            </>
          ) : (
            <>
              <button type="button" disabled className={BTN_SECONDARY}><Share2 aria-hidden className="h-4 w-4" /> {t("Share an analysis")}</button>
              <button type="button" disabled className={BTN_SECONDARY}><UserCheck aria-hidden className="h-4 w-4" /> {t("Request a review")}</button>
              <span className="w-full text-xs text-muted">{t("This mentor isn't set up yet.")}</span>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

/** One line instead of a long list of disabled rows: how many listed mentors have no linked account yet. */
export function NotSetUp({ mentors }: { mentors: Schemas["MentorCard"][] }) {
  const t = useT();
  const count = mentors.filter((m) => !m.canReceiveShares).length;
  if (count === 0) return null;
  return <p className="text-xs text-muted">{fill(t("{count} more listed mentors aren't set up yet."), { count })}</p>;
}
