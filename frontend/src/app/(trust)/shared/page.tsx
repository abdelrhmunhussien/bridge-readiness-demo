"use client";

import { useCallback, useEffect, useState } from "react";

import { getSharedAnalyses, listSharedWithMe, type ApiError, type Schemas } from "../../../lib/api/client";
import { useLang, useT } from "../../components/brand/i18n";
import AnalysisReadOnly from "../../components/trust/AnalysisReadOnly";
import {
  ApiErrorNotice,
  BTN_SECONDARY,
  CARD,
  Empty,
  Loading,
  PageHeading,
  SignedInGate,
  shortDate,
} from "../../components/trust/ui";

type Load<T> = { kind: "loading" } | { kind: "ready"; data: T } | { kind: "error"; error: ApiError };

export default function SharedPage() {
  return (
    <>
      <PageHeading
        title="Shared with me"
        subtitle="Analyses learners chose to share with you. You see only what they approved, and access ends when they revoke it."
      />
      <SignedInGate
        signInMessage="Sign in with your mentor or company account to see what learners shared with you."
        roles={["mentor", "company"]}
        wrongRole="This page is for mentor and company accounts."
      >
        {() => <SharedContent />}
      </SignedInGate>
    </>
  );
}

function SharedContent() {
  const t = useT();
  const lang = useLang();
  const [shares, setShares] = useState<Load<Schemas["IncomingShare"][]>>({ kind: "loading" });
  const [open, setOpen] = useState<{ id: string; state: Load<Schemas["SharedAnalysesResponse"]> } | null>(null);

  const load = useCallback(async () => {
    setShares({ kind: "loading" });
    const result = await listSharedWithMe();
    setShares(result.error ? { kind: "error", error: result.error } : { kind: "ready", data: result.data.shares });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function onOpen(shareId: string) {
    if (open?.id === shareId) return setOpen(null);
    setOpen({ id: shareId, state: { kind: "loading" } });
    const result = await getSharedAnalyses(shareId);
    setOpen({ id: shareId, state: result.error ? { kind: "error", error: result.error } : { kind: "ready", data: result.data } });
  }

  if (shares.kind === "loading") return <Loading label="Loading shares…" />;
  if (shares.kind === "error") return <ApiErrorNotice error={shares.error} onRetry={load} />;
  if (shares.data.length === 0) {
    return <Empty title="Nothing has been shared with you yet." body="When a learner shares their analyses with you, they appear here." />;
  }

  return (
    <ul className="space-y-3">
      {shares.data.map((share, index) => (
        <li key={share.shareId} className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <p className="font-semibold text-text">{t("Learner share")} {index + 1}</p>
              <p className="text-xs text-muted">{t("Shared on")} {shortDate(share.createdAt, lang)}</p>
            </div>
            <button type="button" onClick={() => onOpen(share.shareId)} aria-expanded={open?.id === share.shareId} className={BTN_SECONDARY}>
              {open?.id === share.shareId ? t("Close") : t("Open")}
            </button>
          </div>
          {open?.id === share.shareId && (
            <div className="mt-5 space-y-8 border-t border-line pt-5">
              {open.state.kind === "loading" && <Loading label="Opening…" />}
              {open.state.kind === "error" && <ApiErrorNotice error={open.state.error} />}
              {open.state.kind === "ready" && open.state.data.analyses.length === 0 && (
                <Empty title="This learner has no saved analyses yet." />
              )}
              {open.state.kind === "ready" && open.state.data.analyses.map((analysis) => (
                <AnalysisReadOnly
                  key={analysis.id}
                  createdAt={analysis.createdAt}
                  role={analysis.role}
                  views={analysis.views}
                  ruleVersions={analysis.ruleVersions}
                  evidence={analysis.evidence}
                />
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
