"use client";

import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import { listMentors, matchMentors, type ApiError, type Schemas } from "../../../lib/api/client";
import { fill } from "../../components/bridge/flow";
import { useT } from "../../components/brand/i18n";
import MentorCardView, { MatchReasons } from "../../components/trust/MentorCardView";
import { ApiErrorNotice, BTN_PRIMARY, Empty, INPUT, Loading, PageHeading } from "../../components/trust/ui";

type Load = { kind: "loading" } | { kind: "ready"; mentors: Schemas["MentorCard"][] } | { kind: "error"; error: ApiError };
type Match =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; matches: Schemas["MentorMatch"][] }
  | { kind: "error"; error: ApiError };

/** "fundraising, gtm , ai" → ["fundraising", "gtm", "ai"]: at most 20, each at most 100 characters (the API limits). */
function parseSkills(query: string): string[] {
  const seen = new Set<string>();
  return query
    .split(/[,،]/)
    .map((part) => part.trim().slice(0, 100))
    .filter((part) => part && !seen.has(part.toLowerCase()) && seen.add(part.toLowerCase()))
    .slice(0, 20);
}

/**
 * Listed mentors: everyone who agreed to be listed, in name order, plus a skill search that
 * asks POST /api/mentors/match for the top three with reasons. Profiles are self-reported.
 */
export default function MentorsPage() {
  const t = useT();
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [match, setMatch] = useState<Match>({ kind: "idle" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await listMentors();
    setState(result.error ? { kind: "error", error: result.error } : { kind: "ready", mentors: result.data.mentors });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const ordered = useMemo(
    () => (state.kind === "ready" ? [...state.mentors].sort((a, b) => a.displayName.localeCompare(b.displayName)) : []),
    [state],
  );

  async function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const skills = parseSkills(query);
    if (skills.length === 0) return setMatch({ kind: "idle" });
    setMatch({ kind: "loading" });
    const result = await matchMentors({ skills, limit: 3 });
    setMatch(result.error ? { kind: "error", error: result.error } : { kind: "ready", matches: result.data.matches });
  }

  return (
    <>
      <PageHeading
        title="Mentors"
        subtitle="Mentors review a plan project against its rubric when a step needs human judgement. Only people who agreed to be listed appear here."
      />

      <form onSubmit={onSearch} role="search" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <label htmlFor="mentor-skills" className="block text-sm font-semibold text-text">{t("Find a mentor by skill")}</label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <input
            id="mentor-skills"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("e.g. fundraising, software architecture, go to market")}
            aria-describedby="mentor-skills-hint"
            autoComplete="off"
            dir="auto"
            className={`${INPUT} sm:flex-1`}
          />
          <button type="submit" disabled={match.kind === "loading"} aria-busy={match.kind === "loading"} className={BTN_PRIMARY}>
            <Search aria-hidden className="h-4 w-4" /> {t("Find mentors")}
          </button>
        </div>
        <p id="mentor-skills-hint" className="mt-2 text-xs leading-relaxed text-muted">
          {t("Separate skills with commas. Matching compares them with the topics each mentor listed; it never reads free text.")}
        </p>
      </form>

      {match.kind !== "idle" && (
        <section aria-labelledby="best-matches" aria-live="polite" className="mt-8">
          <h2 id="best-matches" className="text-lg font-semibold tracking-tight text-text">{t("Best matches")}</h2>
          <div className="mt-3">
            {match.kind === "loading" && <Loading label="Finding the closest mentors…" />}
            {match.kind === "error" && <ApiErrorNotice error={match.error} />}
            {match.kind === "ready" && match.matches.length === 0 && (
              <Empty title="No listed mentor covers those skills yet." body="Try a broader skill, or one word at a time." />
            )}
            {match.kind === "ready" && match.matches.length > 0 && (
              <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {match.matches.map((item) => (
                  <li key={item.mentor.id}>
                    <MentorCardView mentor={item.mentor}><MatchReasons match={item} /></MentorCardView>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section aria-labelledby="all-mentors" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="all-mentors" className="text-lg font-semibold tracking-tight text-text">
            {state.kind === "ready" ? fill(t("All {count} mentors"), { count: state.mentors.length }) : t("All mentors")}
          </h2>
          <p className="text-xs text-muted">{t("Mentors listed with their consent. Profiles are self-reported.")}</p>
        </div>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
          {t("Languages, styles, booking links and location are shown only when a mentor confirmed them. Topics are claimed until checked.")}
        </p>
        <div className="mt-4">
          {state.kind === "loading" && <Loading label="Loading mentors…" />}
          {state.kind === "error" && <ApiErrorNotice error={state.error} onRetry={load} />}
          {state.kind === "ready" && state.mentors.length === 0 && (
            <Empty
              title="No mentors are listed yet."
              body="BRIDGE lists a mentor only after they agree to it. Check back later; your plan and pre-checks still work without one."
            />
          )}
          {state.kind === "ready" && state.mentors.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ordered.map((mentor) => (
                <li key={mentor.id}><MentorCardView mentor={mentor} /></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
