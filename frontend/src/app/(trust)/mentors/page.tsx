"use client";

import { useCallback, useEffect, useState } from "react";

import { listMentors, type ApiError, type Schemas } from "../../../lib/api/client";
import MentorCardView from "../../components/trust/MentorCardView";
import { ApiErrorNotice, Empty, Loading, PageHeading } from "../../components/trust/ui";

type Load = { kind: "loading" } | { kind: "ready"; mentors: Schemas["MentorCard"][] } | { kind: "error"; error: ApiError };

/** Listed mentors. Only real people who agreed to be listed appear; the list is empty until then. */
export default function MentorsPage() {
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await listMentors();
    setState(result.error ? { kind: "error", error: result.error } : { kind: "ready", mentors: result.data.mentors });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <>
      <PageHeading
        title="Mentors"
        subtitle="Mentors review a plan project against its rubric when a step needs human judgement. Only people who agreed to be listed appear here."
      />
      {state.kind === "loading" && <Loading label="Loading mentors…" />}
      {state.kind === "error" && <ApiErrorNotice error={state.error} onRetry={load} />}
      {state.kind === "ready" && state.mentors.length === 0 && (
        <Empty
          title="No mentors are listed yet."
          body="BRIDGE lists a mentor only after they agree to it. Check back later; your plan and pre-checks still work without one."
        />
      )}
      {state.kind === "ready" && state.mentors.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {state.mentors.map((mentor) => (
            <li key={mentor.id}><MentorCardView mentor={mentor} /></li>
          ))}
        </ul>
      )}
    </>
  );
}
