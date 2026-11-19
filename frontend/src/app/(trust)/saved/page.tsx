"use client";

import { useCallback, useEffect, useState } from "react";

import {
  deleteAnalysis,
  getAnalysis,
  listAnalyses,
  listMentors,
  listShares,
  revokeShare,
  type ApiError,
  type Schemas,
} from "../../../lib/api/client";
import { useLang, useT } from "../../components/brand/i18n";
import AnalysisReadOnly from "../../components/trust/AnalysisReadOnly";
import IssueBadgeButton from "../../components/trust/IssueBadgeButton";
import {
  ApiErrorNotice,
  BTN_QUIET,
  BTN_SECONDARY,
  CARD,
  Empty,
  Loading,
  PageHeading,
  SignedInGate,
  shortDate,
} from "../../components/trust/ui";

type Load<T> = { kind: "loading" } | { kind: "ready"; data: T } | { kind: "error"; error: ApiError };

export default function SavedPage() {
  return (
    <>
      <PageHeading
        title="My saved analyses"
        subtitle="Analyses you saved to your account, and who you shared them with. Numbers were computed by BRIDGE when you saved."
      />
      <SignedInGate
        signInMessage="Sign in to see your saved analyses."
        roles={["learner"]}
        wrongRole="Saved analyses are for learner accounts."
      >
        {() => <SavedContent />}
      </SignedInGate>
    </>
  );
}

function SavedContent() {
  const t = useT();
  const lang = useLang();
  const [analyses, setAnalyses] = useState<Load<Schemas["AnalysisSummary"][]>>({ kind: "loading" });
  const [shares, setShares] = useState<Load<Schemas["Share"][]>>({ kind: "loading" });
  const [mentorNames, setMentorNames] = useState<Map<string, string>>(new Map());
  const [open, setOpen] = useState<{ id: string; state: Load<Schemas["SavedAnalysis"]> } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiError | null>(null);

  const loadAnalyses = useCallback(async () => {
    setAnalyses({ kind: "loading" });
    const result = await listAnalyses();
    setAnalyses(result.error ? { kind: "error", error: result.error } : { kind: "ready", data: result.data.analyses });
  }, []);

  const loadShares = useCallback(async () => {
    setShares({ kind: "loading" });
    const result = await listShares();
    setShares(result.error ? { kind: "error", error: result.error } : { kind: "ready", data: result.data.shares });
  }, []);

  useEffect(() => {
    // Initial load of the three lists; each sets its own state when it resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAnalyses();
    void loadShares();
    void listMentors().then((result) => {
      if (result.data) setMentorNames(new Map(result.data.mentors.map((m) => [m.id, m.displayName])));
    });
  }, [loadAnalyses, loadShares]);

  async function onOpen(id: string) {
    if (open?.id === id) return setOpen(null);
    setOpen({ id, state: { kind: "loading" } });
    const result = await getAnalysis(id);
    setOpen({ id, state: result.error ? { kind: "error", error: result.error } : { kind: "ready", data: result.data } });
  }

  async function onDelete(id: string) {
    if (!window.confirm(t("Delete this saved analysis? This cannot be undone."))) return;
    setBusyId(id);
    setActionError(null);
    const result = await deleteAnalysis(id);
    setBusyId(null);
    if (result.error) return setActionError(result.error);
    if (open?.id === id) setOpen(null);
    void loadAnalyses();
  }

  async function onRevoke(id: string) {
    setBusyId(id);
    setActionError(null);
    const result = await revokeShare(id);
    setBusyId(null);
    if (result.error) return setActionError(result.error);
    void loadShares();
  }

  return (
    <div className="space-y-10">
      {actionError && <ApiErrorNotice error={actionError} />}

      <section aria-labelledby="saved-list">
        <h2 id="saved-list" className="text-lg font-semibold text-text">{t("Saved analyses")}</h2>
        <div className="mt-3">
          {analyses.kind === "loading" && <Loading label="Loading your saved analyses…" />}
          {analyses.kind === "error" && <ApiErrorNotice error={analyses.error} onRetry={loadAnalyses} />}
          {analyses.kind === "ready" && analyses.data.length === 0 && (
            <Empty title="No saved analyses yet." body="Run an analysis for a role, then choose Save on the report." />
          )}
          {analyses.kind === "ready" && analyses.data.length > 0 && (
            <ul className="space-y-3">
              {analyses.data.map((item) => (
                <li key={item.id} className={CARD}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p dir="auto" className="break-words font-semibold text-text">{item.role.title}</p>
                      <p dir="auto" className="break-words text-sm text-muted">{item.role.employer?.name ?? item.role.company}</p>
                      <p className="mt-1 text-xs text-muted">
                        {t("Saved on")} {shortDate(item.createdAt, lang)} · {t("Readiness")} {item.readiness.score} · {t("Fit")} {item.fit.score}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => onOpen(item.id)} aria-expanded={open?.id === item.id} className={BTN_SECONDARY}>
                        {open?.id === item.id ? t("Close") : t("Open")}
                      </button>
                      <button type="button" onClick={() => onDelete(item.id)} disabled={busyId === item.id} className={BTN_QUIET}>
                        {t("Delete")}
                      </button>
                    </div>
                  </div>
                  {open?.id === item.id && (
                    <div className="mt-5 border-t border-line pt-5">
                      {open.state.kind === "loading" && <Loading label="Opening…" />}
                      {open.state.kind === "error" && <ApiErrorNotice error={open.state.error} />}
                      {open.state.kind === "ready" && <OpenAnalysis analysis={open.state.data} />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="shares-list">
        <h2 id="shares-list" className="text-lg font-semibold text-text">{t("My shares")}</h2>
        <p className="mt-1 text-sm text-muted">{t("A share lets one mentor or company read your saved analyses. Revoking cuts access at once.")}</p>
        <div className="mt-3">
          {shares.kind === "loading" && <Loading label="Loading your shares…" />}
          {shares.kind === "error" && <ApiErrorNotice error={shares.error} onRetry={loadShares} />}
          {shares.kind === "ready" && shares.data.length === 0 && <Empty title="You have not shared anything yet." />}
          {shares.kind === "ready" && shares.data.length > 0 && (
            <ul className="space-y-2">
              {shares.data.map((share) => (
                <li key={share.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
                  <div className="min-w-0 text-sm">
                    <p dir="auto" className="break-words font-medium text-text">
                      {shareLabel(share, mentorNames, t)}
                    </p>
                    <p className="text-xs text-muted">
                      {t("Shared on")} {shortDate(share.createdAt, lang)}
                      {share.active ? ` · ${t("Active")}` : ` · ${t("Revoked on")} ${shortDate(share.revokedAt, lang)}`}
                    </p>
                  </div>
                  {share.active && (
                    <button type="button" onClick={() => onRevoke(share.id)} disabled={busyId === share.id} className={BTN_QUIET}>
                      {t("Revoke")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

/** Who a share is with. A share made by account id carries no type (mentorId is null),
 * so it is "Mentor or company account", never guessed as one or the other. */
function shareLabel(share: Schemas["Share"], mentorNames: Map<string, string>, t: (text: string) => string): string {
  if (!share.mentorId) return t("Mentor or company account");
  return mentorNames.get(share.mentorId) ?? t("Mentor account");
}

function OpenAnalysis({ analysis }: { analysis: Schemas["SavedAnalysis"] }) {
  return (
    <AnalysisReadOnly
      createdAt={analysis.createdAt}
      role={analysis.role}
      views={analysis.views}
      ruleVersions={analysis.ruleVersions}
      evidence={analysis.evidence}
      criterionAction={(criterion) => (
        <IssueBadgeButton
          roleId={analysis.role.roleId}
          criterionId={criterion.criterionId}
          evidence={analysis.evidence}
          links={analysis.links}
        />
      )}
    />
  );
}
