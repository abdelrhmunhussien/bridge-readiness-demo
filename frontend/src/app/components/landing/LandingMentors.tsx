"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { listMentors, type Schemas } from "../../../lib/api/client";
import { fill } from "../bridge/flow";
import { useLang, useT } from "../brand/i18n";
import MentorAvatar from "../trust/MentorAvatar";
import { UnverifiedChip, topicLabel } from "../trust/MentorCardView";

type State = { status: "loading" } | { status: "ready"; mentors: Schemas["MentorCard"][] } | { status: "hidden" };

/**
 * "Mentors who review the work": the featured mentors from GET /api/mentors (FEATURED_MENTOR_IDS
 * in data/mentors.py), in name order, never ranked. No photos and no employer logos. Hidden
 * when the list fails or is empty, so the landing never shows a placeholder person.
 */
export default function LandingMentors({ linkClassName }: { linkClassName: string }) {
  const t = useT();
  const lang = useLang();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    listMentors({ signal: controller.signal })
      .then((result) => setState(result.error || result.data.mentors.length === 0 ? { status: "hidden" } : { status: "ready", mentors: result.data.mentors }))
      .catch(() => {
        // Aborted on unmount; nothing to show.
      });
    return () => controller.abort();
  }, []);

  if (state.status === "hidden") return null;
  const featured = state.status === "ready"
    ? state.mentors.filter((m) => m.featured).sort((a, b) => a.displayName.localeCompare(b.displayName))
    : [];
  if (state.status === "ready" && featured.length === 0) return null;

  return (
    <section id="mentors" aria-labelledby="mentors-title" className="scroll-mt-6 border-b border-line bg-surface/55">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="max-w-2xl">
          <h2 id="mentors-title" className="text-2xl font-semibold leading-tight tracking-tight text-text sm:text-3xl">
            {t("Mentors who review the work")}
          </h2>
          <p className="mt-3 text-sm leading-7 text-muted sm:text-base">
            {t("When a plan step needs human judgement, a listed mentor can review your project against its rubric.")}
          </p>
        </div>

        {state.status === "loading" ? (
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-36 rounded-2xl" />)}
          </div>
        ) : (
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((mentor) => (
              <li key={mentor.id} className="flex h-full flex-col rounded-2xl border border-line bg-ink/60 p-4">
                <div className="flex items-start gap-3">
                  <MentorAvatar name={mentor.displayName} photoPath={mentor.photoPath} size="sm" />
                  <div className="min-w-0">
                    <p dir="auto" className="break-words text-sm font-semibold text-text">{mentor.displayName}</p>
                    {mentor.roles[0] && <p dir="auto" className="mt-0.5 line-clamp-2 break-words text-xs text-muted">{mentor.roles[0]}</p>}
                  </div>
                </div>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {mentor.topics.slice(0, 3).map((topic) => (
                    <li key={topic.id} dir="auto" className="rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-medium text-text">
                      {topicLabel(topic, lang)}
                    </li>
                  ))}
                </ul>
                {mentor.verificationStatus === "unverified" && <div className="mt-auto pt-3"><UnverifiedChip /></div>}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
          <Link href="/mentors" className={linkClassName}>
            {state.status === "ready" ? fill(t("See all {count} mentors"), { count: state.mentors.length }) : t("See all mentors")}
            <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
          </Link>
          <p className="text-xs leading-5 text-muted">{t("Mentors listed with their consent. Profiles are self-reported.")}</p>
        </div>
      </div>
    </section>
  );
}
