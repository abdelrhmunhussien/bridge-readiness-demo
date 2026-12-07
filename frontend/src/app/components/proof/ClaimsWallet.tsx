"use client";

// Every CV and manual claim as a card: its own trust level, the effective level and
// sources from /api/evidence/missing-from-cv (as returned), the verbatim quote on
// demand, and the real actions that can lead to a higher level. Approving or
// un-approving changes only `userApproved` and is written back through writeFlow.

import { ArrowUpRight, ChevronDown, Clock, Quote } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import type { EvidenceItem, TrustLevel } from "../../../lib/contract";
import { TRUST_ORDER } from "../../../lib/contract";
import type { Schemas } from "../../../lib/api/client";
import { ApproveSwitch } from "../bridge/ClaimReview";
import TrustBadge from "../bridge/TrustBadge";
import { SOURCE_LABELS, cx } from "../bridge/system";
import { fill } from "../bridge/flow";
import { useT } from "../brand/i18n";
import T from "../brand/T";

type Backing = Schemas["ClaimBacking"];

const CATEGORY_LABELS: Record<EvidenceItem["category"], string> = {
  skill: "Skill",
  experience: "Experience",
  project: "Project",
  education: "Education",
  achievement: "Achievement",
  certificate: "Certificate",
  language: "Language",
};

type Action = { level: TrustLevel; title: string; detail: string; href?: string; soon?: boolean };

/** Only actions that exist in BRIDGE today; the credential link has no endpoint yet. */
function actionsFor(item: EvidenceItem, level: TrustLevel): Action[] {
  const rung = TRUST_ORDER.indexOf(level);
  const actions: Action[] = [];
  if (rung < 1) {
    actions.push({
      level: "supported",
      title: "Add your LinkedIn PDF",
      detail: "If your LinkedIn profile shows the same thing, it can lead to Supported.",
      href: "/?resume=1&step=evidence&source=linkedin",
    });
  }
  if (rung < 2) {
    if (item.category === "skill" || item.category === "project") {
      actions.push({
        level: "verified",
        title: "Add your GitHub",
        detail: "For technical skills and projects, public GitHub activity that matches can lead to Verified. It shows activity, not mastery.",
        href: "/?resume=1&step=evidence&source=github",
      });
    }
    actions.push({
      level: "verified",
      title: "Add a credential link",
      detail: "A credential page on the issuer's site that BRIDGE resolves can lead to Verified.",
      soon: true,
    });
  }
  if (rung < 3) {
    actions.push({
      level: "demonstrated",
      title: "Practise an interview",
      detail: "Recorded answers scored on content can become Demonstrated evidence.",
      href: "/interview",
    });
    actions.push({
      level: "demonstrated",
      title: "Get a project reviewed by a mentor",
      detail: "A plan project reviewed against a rubric can become Demonstrated evidence.",
      href: "/mentors",
    });
  }
  return actions;
}

const LINK_CLASS =
  "inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function ClaimCard({ item, backing, checking, onApprove }: {
  item: EvidenceItem;
  backing: Backing | undefined;
  checking: boolean;
  onApprove: (value: boolean) => void;
}) {
  const t = useT();
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [movesOpen, setMovesOpen] = useState(false);
  const quoteId = useId();
  const movesId = useId();
  const effective = backing?.effectiveTrustLevel ?? null;
  const actions = item.userApproved ? actionsFor(item, effective ?? item.trustLevel) : [];
  const sources = backing ? [...new Set(backing.backedBy.map((b) => t(SOURCE_LABELS[b.sourceType])))] : [];

  return (
    <li id={`claim-${item.id}`} className={cx("flex scroll-mt-6 flex-col rounded-2xl border bg-surface", item.userApproved ? "border-accent/30" : "border-line")}>
      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted"><T>{CATEGORY_LABELS[item.category]}</T></p>
          <p dir="auto" className="mt-1 break-words text-[15px] font-medium leading-snug text-text">{item.claim}</p>
        </div>
        <ApproveSwitch
          checked={item.userApproved}
          onChange={onApprove}
          label={item.userApproved ? t("Approved. Switch off to stop this counting.") : t("Approve this claim so it counts.")}
        />
      </div>

      <dl className="grid grid-cols-1 gap-3 border-t border-line px-4 py-3 text-xs min-[420px]:grid-cols-2">
        <div>
          <dt className="text-muted"><T>Its own level</T></dt>
          <dd className="mt-1"><TrustBadge level={item.trustLevel} size="xs" /></dd>
        </div>
        <div>
          <dt className="text-muted"><T>With your other sources</T></dt>
          <dd className="mt-1">
            {!item.userApproved ? (
              <span className="text-muted"><T>Not approved, so it does not count.</T></span>
            ) : effective ? (
              <TrustBadge level={effective} size="xs" />
            ) : checking ? (
              <span className="skeleton inline-block h-5 w-24 rounded-full" aria-label={t("Checking…")} />
            ) : (
              <span className="text-muted"><T>Not checked yet.</T></span>
            )}
          </dd>
        </div>
        {item.userApproved && backing && (
          <div className="min-[420px]:col-span-2">
            <dt className="sr-only"><T>Backed by</T></dt>
            <dd className="text-muted">
              {sources.length === 0 ? <T>No other source backs this yet.</T> : `${t("Backed by")}: ${sources.join(", ")}`}
            </dd>
          </div>
        )}
      </dl>

      <div className="mt-auto flex flex-wrap gap-x-3 border-t border-line px-2 py-1">
        <button
          type="button"
          onClick={() => setQuoteOpen((v) => !v)}
          aria-expanded={quoteOpen}
          aria-controls={quoteId}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Quote aria-hidden className="h-3.5 w-3.5" />
          {quoteOpen ? <T>Hide quote</T> : <T>Show quote</T>}
        </button>
        {actions.length > 0 && (
          <button
            type="button"
            onClick={() => setMovesOpen((v) => !v)}
            aria-expanded={movesOpen}
            aria-controls={movesId}
            className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <T>How to move this up</T>
            <ChevronDown aria-hidden className={cx("h-3.5 w-3.5 transition-transform", movesOpen && "rotate-180")} />
          </button>
        )}
      </div>

      {quoteOpen && (
        <blockquote id={quoteId} className="mx-4 mb-4 rounded-xl border border-line bg-raised p-3">
          <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-text">“{item.quote}”</p>
          <footer className="mt-1.5 text-[11px] text-muted">
            <T>{SOURCE_LABELS[item.sourceType]}</T>
            {item.sourceRef ? <> · <span dir="auto" className="break-all">{item.sourceRef}</span></> : null}
          </footer>
        </blockquote>
      )}

      {movesOpen && actions.length > 0 && (
        <ul id={movesId} className="mx-4 mb-4 space-y-2">
          {actions.map((action) => (
            <li key={action.title} className="rounded-xl border border-line bg-raised/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <TrustBadge level={action.level} size="xs" />
                {action.soon && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2 py-0.5 text-[11px] text-muted">
                    <Clock aria-hidden className="h-3 w-3" /> <T>Coming soon</T>
                  </span>
                )}
              </div>
              {action.href ? (
                <Link href={action.href} className={cx(LINK_CLASS, "mt-1")}>
                  <T>{action.title}</T> <ArrowUpRight aria-hidden className="h-3.5 w-3.5 rtl:-scale-x-100" />
                </Link>
              ) : (
                <p className="mt-2 text-sm font-semibold text-text"><T>{action.title}</T></p>
              )}
              <p className="text-xs text-muted"><T>{action.detail}</T></p>
            </li>
          ))}
          <li className="px-1 text-[11px] text-muted"><T>These actions can add evidence; the level comes from the source, never from a promise.</T></li>
        </ul>
      )}
    </li>
  );
}

export default function ClaimsWallet({ claims, backings, checking, onApprove, blocked }: {
  claims: readonly EvidenceItem[];
  backings: ReadonlyMap<string, Backing>;
  checking: boolean;
  onApprove: (id: string, value: boolean) => void;
  blocked: boolean;
}) {
  const approvedCount = claims.filter((item) => item.userApproved).length;
  const t = useT();
  return (
    <section aria-labelledby="wallet-heading">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="wallet-heading" className="text-lg font-semibold text-text"><T>Your claims</T></h2>
          <p className="mt-1 text-sm text-muted">
            <T>Each claim from your CV, with how much of it your other sources back. Changing an approval clears your last report until you open it again.</T>
          </p>
        </div>
        <p className="text-xs text-muted">{fill(t("{approved} of {total} approved"), { approved: approvedCount, total: claims.length })}</p>
      </div>
      {blocked && (
        <p role="alert" className="mt-3 text-xs text-warn"><T>This browser blocked storage, so your change could not be kept.</T></p>
      )}
      {claims.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-line p-4 text-sm text-muted">
          <T>No CV claims yet. Add your CV to start.</T>
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          {claims.map((item) => (
            <ClaimCard
              key={item.id}
              item={item}
              backing={backings.get(item.id)}
              checking={checking}
              onApprove={(value) => onApprove(item.id, value)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
