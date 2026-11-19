"use client";

// POST /api/evidence/missing-from-cv with the flow's own evidence, exactly as stored
// (signatures untouched). The response is shown as returned: nothing is recomputed.

import { useEffect, useState } from "react";

import { missingFromCv, type ApiError, type Schemas } from "../../../lib/api/client";
import type { EvidenceItem } from "../../../lib/contract";
import { safeCall, toApiEvidence } from "../bridge/flow";

export type MissingResult = Schemas["MissingFromCvResponse"];

export type MissingState =
  | { status: "idle" }
  | { status: "loading"; previous: MissingResult | null }
  | { status: "ready"; result: MissingResult }
  | { status: "error"; error: ApiError; previous: MissingResult | null };

const DEBOUNCE_MS = 300;

function previousOf(state: MissingState): MissingResult | null {
  if (state.status === "ready") return state.result;
  if (state.status === "loading" || state.status === "error") return state.previous;
  return null;
}

/** `evidence` must be stable between renders (useFlow memoises it): the call re-runs when it changes. */
export function useMissingFromCv(evidence: readonly EvidenceItem[]) {
  const [state, setState] = useState<MissingState>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (evidence.length === 0) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setState((current) => ({ status: "loading", previous: previousOf(current) }));
      const response = await safeCall(() => missingFromCv({ evidence: toApiEvidence(evidence) }, { signal: ctrl.signal }));
      if (!response || ctrl.signal.aborted) return;
      if (response.error) setState((current) => ({ status: "error", error: response.error, previous: previousOf(current) }));
      else setState({ status: "ready", result: response.data });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [evidence, attempt]);

  const result = previousOf(state);
  return { state, result, retry: () => setAttempt((n) => n + 1) };
}
