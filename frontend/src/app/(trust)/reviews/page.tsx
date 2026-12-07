"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import {
  listMentors,
  listReviewRequests,
  purgeReviewRequest,
  withdrawReviewRequest,
  type ApiError,
  type Schemas,
} from "../../../lib/api/client";
import {
  APPROVED_EVIDENCE_EVENT,
  approveEvidence,
  readApprovedEvidence,
  unapproveEvidence,
} from "../../../lib/approvedEvidence";
import { useLang, useT } from "../../components/brand/i18n";
import TrustBadge from "../../components/bridge/TrustBadge";
import PrecheckResult from "../../components/trust/PrecheckResult";
import {
  ApiErrorNotice,
  BTN_QUIET,
  CARD,
  Empty,
  LINK,
  Loading,
  PageHeading,
  SignedInGate,
  shortDate,
} from "../../components/trust/ui";

type Load = { kind: "loading" } | { kind: "ready"; requests: Schemas["ReviewRequest"][] } | { kind: "error"; error: ApiError };

const STATUS_LABEL: Record<Schemas["ReviewRequest"]["status"], string> = {
  pending: "Pending",
  reviewed: "Reviewed",
  withdrawn: "Withdrawn",
  declined: "Declined",
};

export default function ReviewsPage() {
  return (
    <>
      <PageHeading
        title="My review requests"
        subtitle="Projects you asked a mentor to review. A mentor's rubric review is the only thing that turns a project into demonstrated evidence."
      />
      <SignedInGate
        signInMessage="Sign in to see your review requests."
        roles={["learner"]}
        wrongRole="Review requests are for learner accounts."
      >
        {() => <ReviewsContent />}
      </SignedInGate>
    </>
  );
}

function ReviewsContent() {
  const t = useT();
  const lang = useLang();
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [mentorNames, setMentorNames] = useState<Map<string, string>>(new Map());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiError | null>(null);

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await listReviewRequests();
    setState(result.error ? { kind: "error", error: result.error } : { kind: "ready", requests: result.data.requests });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    void listMentors().then((result) => {
      if (result.data) setMentorNames(new Map(result.data.mentors.map((m) => [m.id, m.displayName])));
    });
  }, [load]);

  async function act(id: string, action: "withdraw" | "delete") {
    if (action === "delete" && !window.confirm(t("Delete this request from your history? This cannot be undone."))) return;
    setBusyId(id);
    setActionError(null);
    const result = action === "withdraw" ? await withdrawReviewRequest(id) : await purgeReviewRequest(id);
    setBusyId(null);
    if (result.error) return setActionError(result.error);
    void load();
  }

  if (state.kind === "loading") return <Loading label="Loading your review requests…" />;
  if (state.kind === "error") return <ApiErrorNotice error={state.error} onRetry={load} />;

  return (
    <div className="space-y-4">
      {actionError && <ApiErrorNotice error={actionError} />}
      {state.requests.length === 0 ? (
        <Empty
          title="You have no review requests."
          body="Open a plan step in your report, run the automated pre-check, then request a review from a listed mentor."
        />
      ) : (
        <ul className="space-y-3">
          {state.requests.map((request) => (
            <li key={request.id} className={CARD}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-text">
                    <span dir="auto">{request.skill}</span> · <span dir="auto">{request.subSkillId}</span>
                  </p>
                  <p dir="auto" className="break-words text-muted">
                    {t("Mentor")}: {request.mentorId ? mentorNames.get(request.mentorId) ?? request.mentorId : t("No longer listed")}
                  </p>
                  <a href={request.repoUrl} target="_blank" rel="noopener noreferrer" dir="ltr" className={`${LINK} break-all text-xs`}>
                    {request.repoUrl}
                  </a>
                  <p className="mt-1 text-xs text-muted">
                    {t(STATUS_LABEL[request.status])} · {t("Requested on")} {shortDate(request.createdAt, lang)}
                    {request.claimedAt && ` · ${t("Claimed on")} ${shortDate(request.claimedAt, lang)}`}
                    {request.reviewedAt && ` · ${t("Reviewed on")} ${shortDate(request.reviewedAt, lang)}`}
                    {request.declinedAt && ` · ${t("Declined on")} ${shortDate(request.declinedAt, lang)}`}
                    {request.withdrawnAt && ` · ${t("Withdrawn on")} ${shortDate(request.withdrawnAt, lang)}`}
                  </p>
                </div>
                {request.status === "pending" ? (
                  <button type="button" onClick={() => act(request.id, "withdraw")} disabled={busyId === request.id} className={BTN_QUIET}>
                    {t("Withdraw")}
                  </button>
                ) : (
                  <button type="button" onClick={() => act(request.id, "delete")} disabled={busyId === request.id} className={BTN_QUIET}>
                    {t("Delete")}
                  </button>
                )}
              </div>
              {request.note && <p dir="auto" className="mt-3 break-words text-sm text-muted">{request.note}</p>}
              {request.declineReason && (
                <p dir="auto" className="mt-3 break-words text-sm text-warn">{t("Reason")}: {request.declineReason}</p>
              )}
              {request.status === "reviewed" && request.passed !== null && (
                <p className="mt-3 text-sm font-medium text-text">
                  {request.passed
                    ? t("Passed: every rubric line was met. The reviewed project is ready for you to approve as evidence.")
                    : t("Not passed this time: at least one rubric line was not met.")}
                </p>
              )}
              {request.item && <ReviewedItem item={request.item} />}
              {request.precheck && <div className="mt-3"><PrecheckResult data={request.precheck.data} /></div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function subscribeApproved(listener: () => void) {
  window.addEventListener(APPROVED_EVIDENCE_EVENT, listener);
  return () => window.removeEventListener(APPROVED_EVIDENCE_EVENT, listener);
}

/** The signed project_review item from a passed review; the learner approves it like any other item. */
function ReviewedItem({ item }: { item: Schemas["EvidenceItem"] }) {
  const t = useT();
  const approved = useSyncExternalStore(
    subscribeApproved,
    () => readApprovedEvidence().some((stored) => stored.id === item.id),
    () => false,
  );
  const [blocked, setBlocked] = useState(false);
  return (
    <div className="mt-3 rounded-xl border border-line bg-raised p-3.5">
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={approved}
          onChange={(event) => setBlocked(!(event.target.checked ? approveEvidence(item) : unapproveEvidence(item.id)))}
          className="mt-1 h-4 w-4 shrink-0 accent-accent"
        />
        <span className="min-w-0">
          <TrustBadge level={item.trustLevel} size="xs" />
          <span dir="auto" className="mt-1.5 block break-words font-medium text-text">{item.claim}</span>
          <span className="mt-1 block text-xs text-muted">
            {approved ? t("Approved. Kept in this browser tab for your readiness report.") : t("Tick to approve this as evidence.")}
          </span>
        </span>
      </label>
      {blocked && <p role="alert" className="mt-2 text-xs text-warn">{t("This browser blocked storage, so your approval could not be kept.")}</p>}
    </div>
  );
}
