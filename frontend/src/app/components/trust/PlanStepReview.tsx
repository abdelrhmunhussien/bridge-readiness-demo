"use client";

import Link from "next/link";
import { useId, useState } from "react";

import {
  createReviewRequest,
  listMentors,
  precheck,
  type ApiError,
  type Schemas,
} from "../../../lib/api/client";
import { useRole, useSession } from "../../../lib/auth/session";
import { useT } from "../brand/i18n";
import PrecheckResult from "./PrecheckResult";
import { MENTOR_LABEL, NotSetUp } from "./MentorCardView";
import { ApiErrorNotice, BTN_PRIMARY, BTN_SECONDARY, INPUT, LINK } from "./ui";

type Mentors = { kind: "loading" } | { kind: "ready"; mentors: Schemas["MentorCard"][] } | { kind: "error"; error: ApiError };

/**
 * On a plan step whose project is a repository: run the automated pre-check
 * (/api/plan/precheck, needs the repo URL and GitHub username), then ask a listed
 * mentor for a review (/api/review-requests). The pre-check never changes a trust level.
 * Mount with `key={skill + "/" + subSkillId}` so a different step starts fresh.
 */
export default function PlanStepReview({ skill, subSkillId }: { skill: string; subSkillId: string }) {
  const t = useT();
  const session = useSession();
  const role = useRole();
  const formId = useId();
  const [repoUrl, setRepoUrl] = useState("");
  const [username, setUsername] = useState("");
  const [note, setNote] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Schemas["PrecheckResponse"] | null>(null);
  const [checkError, setCheckError] = useState<ApiError | null>(null);

  const [mentors, setMentors] = useState<Mentors | null>(null);
  const [mentorId, setMentorId] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<ApiError | null>(null);

  async function onPrecheck(event: React.FormEvent) {
    event.preventDefault();
    setChecking(true);
    setCheckError(null);
    setResult(null);
    setSent(false);
    const response = await precheck({ skill, subSkillId, repoUrl: repoUrl.trim(), username: username.trim(), note: note || undefined });
    setChecking(false);
    if (response.error) return setCheckError(response.error);
    setResult(response.data);
    if (!mentors) {
      setMentors({ kind: "loading" });
      const list = await listMentors();
      setMentors(list.error ? { kind: "error", error: list.error } : { kind: "ready", mentors: list.data.mentors });
    }
  }

  async function onRequest() {
    if (!result || !mentorId) return;
    setSending(true);
    setSendError(null);
    const response = await createReviewRequest({
      mentorId,
      skill,
      subSkillId,
      repoUrl: repoUrl.trim(),
      note,
      precheck: result as unknown as Record<string, unknown>,
    });
    setSending(false);
    if (response.error) return setSendError(response.error);
    setSent(true);
  }

  const selected = mentors?.kind === "ready" ? mentors.mentors.find((m) => m.id === mentorId) : undefined;

  return (
    <div className="mt-5 border-t border-accent/20 pt-4">
      <h5 className="text-sm font-semibold text-text">{t("Get this project reviewed")}</h5>
      <p className="mt-1 text-xs text-muted">
        {t("First run the automated pre-check on your repository. It is not a review and changes no score.")}
      </p>
      <form onSubmit={onPrecheck} className="mt-3 grid gap-3 sm:grid-cols-2" aria-describedby={`${formId}-hint`}>
        <label className="text-xs text-muted">
          {t("Repository URL")}
          <input
            dir="ltr"
            type="url"
            required
            inputMode="url"
            placeholder="https://github.com/you/project"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="text-xs text-muted">
          {t("Your GitHub username")}
          <input
            dir="ltr"
            required
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
        <label className="text-xs text-muted sm:col-span-2">
          {t("Note to the mentor (optional)")}
          <textarea
            dir="auto"
            maxLength={1000}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${INPUT} mt-1`}
          />
        </label>
        <p id={`${formId}-hint`} className="text-xs text-muted sm:col-span-2">
          {t("BRIDGE reads only public repository facts from GitHub. The note is not read by the checks.")}
        </p>
        <div className="sm:col-span-2">
          <button type="submit" disabled={checking} aria-busy={checking} className={BTN_SECONDARY}>
            {checking ? t("Checking the repository…") : t("Run automated pre-check")}
          </button>
        </div>
      </form>

      {checkError && <div className="mt-3"><ApiErrorNotice error={checkError} /></div>}
      {result && <div className="mt-4"><PrecheckResult data={result} /></div>}

      {result && (
        <div className="mt-4 space-y-3">
          <h6 className="text-sm font-semibold text-text">{t("Request a review")}</h6>
          {session.status !== "signed-in" ? (
            <p className="text-sm text-muted">
              {t("Sign in to request a review from a mentor.")}{" "}
              <Link href="/sign-in" className={LINK}>{t("Sign in")}</Link>
            </p>
          ) : role.status === "ready" && role.role !== "learner" ? (
            <p className="text-sm text-muted">{t("Review requests are for learner accounts.")}</p>
          ) : mentors?.kind === "loading" || !mentors ? (
            <p role="status" className="text-sm text-muted">{t("Loading mentors…")}</p>
          ) : mentors.kind === "error" ? (
            <ApiErrorNotice error={mentors.error} />
          ) : !mentors.mentors.some((m) => m.canReceiveShares) ? (
            <p className="text-sm text-muted">
              {t(mentors.mentors.length === 0 ? "No mentors are listed yet." : "No listed mentor can take review requests yet.")}{" "}
              <Link href="/mentors" className={LINK}>{t("Mentors")}</Link>
            </p>
          ) : sent ? (
            <p role="status" className="text-sm text-good">
              {t("Request sent.")} <Link href="/reviews" className={LINK}>{t("See my review requests")}</Link>
            </p>
          ) : (
            <>
              <fieldset>
                <legend className="text-xs text-muted">{t("Choose a mentor")}</legend>
                <ul className="mt-2 space-y-2">
                  {mentors.mentors.filter((m) => m.canReceiveShares).map((mentor) => (
                    <li key={mentor.id}>
                      <label className={`flex min-h-11 items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm ${mentor.canReceiveShares ? "cursor-pointer hover:bg-raised" : "opacity-60"}`}>
                        <input
                          type="radio"
                          name={`${formId}-mentor`}
                          value={mentor.id}
                          disabled={!mentor.canReceiveShares}
                          checked={mentorId === mentor.id}
                          onChange={() => setMentorId(mentor.id)}
                          className="h-4 w-4 accent-accent"
                        />
                        <span dir="auto" className="font-medium text-text">{mentor.displayName}</span>
                        <span className="text-xs text-muted">{t(MENTOR_LABEL[mentor.label])}</span>
                        {!mentor.canReceiveShares && <span className="text-xs text-muted">· {t("This mentor isn't set up yet.")}</span>}
                      </label>
                    </li>
                  ))}
                </ul>
                <NotSetUp mentors={mentors.mentors} />
              </fieldset>
              <button type="button" onClick={onRequest} disabled={!selected?.canReceiveShares || sending} aria-busy={sending} className={BTN_PRIMARY}>
                {sending ? t("Sending…") : t("Request a review")}
              </button>
              {sendError && <ApiErrorNotice error={sendError} />}
            </>
          )}
        </div>
      )}
    </div>
  );
}
