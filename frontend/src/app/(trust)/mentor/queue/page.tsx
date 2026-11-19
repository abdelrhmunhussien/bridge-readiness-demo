"use client";

import { useCallback, useEffect, useId, useState } from "react";

import {
  claimQueueItem,
  declineQueueItem,
  getMentorQueue,
  submitMentorReview,
  type ApiError,
  type Schemas,
} from "../../../../lib/api/client";
import { useLang, useT } from "../../../components/brand/i18n";
import PrecheckResult from "../../../components/trust/PrecheckResult";
import {
  ApiErrorNotice,
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
  CARD,
  Empty,
  INPUT,
  LINK,
  Loading,
  PageHeading,
  SignedInGate,
  shortDate,
} from "../../../components/trust/ui";

type Item = Schemas["QueueItem"];
type Load = { kind: "loading" } | { kind: "ready"; items: Item[] } | { kind: "error"; error: ApiError };

/** Mentor-only review queue. Never linked from the student view. */
export default function MentorQueuePage() {
  return (
    <>
      <PageHeading
        title="Review queue"
        subtitle="Projects learners asked you to review. Answer every rubric line; only a full pass creates demonstrated evidence, which the learner then approves."
      />
      <SignedInGate signInMessage="Sign in with your mentor account to see your review queue." roles={["mentor"]} wrongRole="This page is for mentors.">
        {() => <QueueContent />}
      </SignedInGate>
    </>
  );
}

function QueueContent() {
  const [state, setState] = useState<Load>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await getMentorQueue();
    setState(result.error ? { kind: "error", error: result.error } : { kind: "ready", items: result.data.requests });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (state.kind === "loading") return <Loading label="Loading your queue…" />;
  if (state.kind === "error") return <ApiErrorNotice error={state.error} onRetry={load} />;
  if (state.items.length === 0) return <Empty title="Your queue is empty." body="New review requests addressed to you appear here, oldest first." />;
  return (
    <ul className="space-y-4">
      {state.items.map((item) => <li key={item.id}><QueueCard item={item} onDone={load} /></li>)}
    </ul>
  );
}

type Mode = "idle" | "decline" | "review";

function QueueCard({ item: initial, onDone }: { item: Item; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  const id = useId();
  const [item, setItem] = useState(initial);
  const [mode, setMode] = useState<Mode>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [reason, setReason] = useState("");
  const [answers, setAnswers] = useState<boolean[]>(() => initial.rubric.map(() => false));
  const [outcome, setOutcome] = useState<Schemas["MentorReviewResponse"] | null>(null);

  async function onClaim() {
    setBusy(true);
    setError(null);
    const result = await claimQueueItem(item.id);
    setBusy(false);
    if (result.error) return setError(result.error);
    setItem(result.data);
  }

  async function onDecline(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await declineQueueItem(item.id, { reason: reason.trim() });
    setBusy(false);
    if (result.error) return setError(result.error);
    onDone();
  }

  async function onSubmitReview(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await submitMentorReview({
      skill: item.skill,
      subSkillId: item.subSkillId,
      artifactUrl: item.repoUrl,
      rubric: answers,
      requestId: item.id,
    });
    setBusy(false);
    if (result.error) return setError(result.error);
    setOutcome(result.data);
  }

  return (
    <article className={CARD} aria-labelledby={`${id}-title`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 text-sm">
          <h2 id={`${id}-title`} dir="auto" className="break-words text-base font-semibold text-text">
            {item.stepTitleEn ?? `${item.skill} · ${item.subSkillId}`}
          </h2>
          <p className="text-xs text-muted">
            <span dir="auto">{item.skill}</span> · <span dir="auto">{item.subSkillId}</span> · {t("Requested on")} {shortDate(item.createdAt, lang)}
            {item.claimedAt && ` · ${t("Claimed on")} ${shortDate(item.claimedAt, lang)}`}
          </p>
          <a href={item.repoUrl} target="_blank" rel="noopener noreferrer" dir="ltr" className={`${LINK} mt-1 inline-block break-all text-sm`}>
            {item.repoUrl}
          </a>
        </div>
        {!outcome && (
          <div className="flex flex-wrap gap-2">
            {!item.claimedAt && (
              <button type="button" onClick={onClaim} disabled={busy} className={BTN_SECONDARY}>{t("Claim")}</button>
            )}
            <button type="button" onClick={() => setMode(mode === "review" ? "idle" : "review")} aria-expanded={mode === "review"} className={BTN_PRIMARY}>
              {t("Review")}
            </button>
            <button type="button" onClick={() => setMode(mode === "decline" ? "idle" : "decline")} aria-expanded={mode === "decline"} className={BTN_QUIET}>
              {t("Decline")}
            </button>
          </div>
        )}
      </div>

      {item.note && (
        <p dir="auto" className="mt-3 break-words rounded-lg bg-raised px-3 py-2 text-sm text-text">
          <span className="text-muted">{t("Learner's note")}: </span>{item.note}
        </p>
      )}
      {item.precheck && <div className="mt-3"><PrecheckResult data={item.precheck.data} /></div>}
      {error && <div className="mt-3"><ApiErrorNotice error={error} /></div>}

      {outcome ? (
        <div role="status" className="mt-4 rounded-xl border border-line bg-raised p-4 text-sm">
          <p className="font-semibold text-text">
            {outcome.passed
              ? t("Review recorded: passed. The learner can now approve the reviewed project as evidence.")
              : t("Review recorded: not passed. The learner sees which step to keep working on.")}
          </p>
          <button type="button" onClick={onDone} className={`${BTN_SECONDARY} mt-3`}>{t("Back to queue")}</button>
        </div>
      ) : mode === "decline" ? (
        <form onSubmit={onDecline} className="mt-4 space-y-3">
          <label className="block text-xs text-muted">
            {t("Reason for declining (shown to the learner)")}
            <textarea dir="auto" required minLength={1} maxLength={300} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={`${INPUT} mt-1`} />
          </label>
          <button type="submit" disabled={busy || !reason.trim()} className={BTN_QUIET}>{busy ? t("Sending…") : t("Decline request")}</button>
        </form>
      ) : mode === "review" ? (
        <form onSubmit={onSubmitReview} className="mt-4 space-y-3">
          <fieldset>
            <legend className="text-sm font-semibold text-text">{t("Rubric")}</legend>
            <p className="text-xs text-muted">{t("Tick each line the project meets. Every line must be met to pass.")}</p>
            <ul className="mt-2 space-y-2">
              {item.rubric.map((line, index) => (
                <li key={index}>
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-line px-3 py-2.5 text-sm hover:bg-raised">
                    <input
                      type="checkbox"
                      checked={answers[index] ?? false}
                      onChange={(e) => setAnswers((prev) => prev.map((value, i) => (i === index ? e.target.checked : value)))}
                      className="mt-0.5 h-4 w-4 accent-accent"
                    />
                    <span dir="auto" className="break-words text-text">{line}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <button type="submit" disabled={busy} aria-busy={busy} className={BTN_PRIMARY}>{busy ? t("Sending…") : t("Submit review")}</button>
        </form>
      ) : null}
    </article>
  );
}
