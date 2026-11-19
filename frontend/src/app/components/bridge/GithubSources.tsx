"use client";

// GitHub as an evidence source: a username (public profile activity) and a repository
// link (repository-level facts for the same account). Items arrive as proposed,
// unapproved and with their exact wording; the learner approves them like any claim.

import { FolderGit2, Info, LoaderCircle, Quote, UserRound } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import { githubEvidence, githubRepoEvidence, type ApiError, type Schemas } from "../../../lib/api/client";
import type { EvidenceItem } from "../../../lib/contract";
import { ApproveSwitch } from "./ClaimReview";
import TrustBadge from "./TrustBadge";
import { ApiErrorNote, fill, fromApiEvidence, safeCall } from "./flow";
import { useT } from "../brand/i18n";
import T from "../brand/T";

type RepoNote = Schemas["RepoNote"];

const inputClass =
  "block min-h-11 w-full rounded-xl border border-line bg-ink/60 px-3.5 py-2.5 text-sm text-text placeholder:text-muted focus:border-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const buttonClass =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-accent/50 bg-accent/10 px-4 text-sm font-semibold text-text transition-colors hover:bg-accent/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60";

function GithubItemRow({ item, onApprove }: { item: EvidenceItem; onApprove: (value: boolean) => void }) {
  const t = useT();
  return (
    <li className="rounded-xl border border-line bg-surface p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p dir="auto" className="break-words text-[15px] leading-snug text-text">{item.claim}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <TrustBadge level={item.trustLevel} size="xs" />
            <span className="text-[11px] text-muted">{item.userApproved ? t("Approved") : t("Proposed, not approved yet")}</span>
          </div>
          <p dir="auto" className="mt-2 flex gap-2 rounded-lg bg-raised px-3 py-2 text-xs leading-relaxed text-muted">
            <Quote aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
            <span className="min-w-0 break-words">{item.quote}</span>
          </p>
          <p dir="auto" className="mt-1.5 break-all text-[11px] text-muted">{item.sourceRef}</p>
        </div>
        <ApproveSwitch checked={item.userApproved} onChange={onApprove} label={`${t("Approve")}: ${item.claim}`} />
      </div>
    </li>
  );
}

function Notes({ notes }: { notes: RepoNote[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2">
      {notes.map((note) => (
        <li key={note.code} dir="auto" className="flex gap-2 rounded-xl border border-line bg-raised px-3.5 py-2.5 text-sm text-text">
          <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          <span className="min-w-0 break-words">{note.message}</span>
        </li>
      ))}
    </ul>
  );
}

export default function GithubSources({
  items,
  onItems,
  onToggle,
}: {
  items: EvidenceItem[];
  onItems: (items: EvidenceItem[]) => void;
  onToggle: (id: string, approved: boolean) => void;
}) {
  const t = useT();
  const [username, setUsername] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [repoBusy, setRepoBusy] = useState(false);
  const [profileError, setProfileError] = useState<ApiError | null>(null);
  const [repoError, setRepoError] = useState<ApiError | null>(null);
  const [profileResult, setProfileResult] = useState<{ login: string; count: number } | null>(null);
  const [repoResult, setRepoResult] = useState<{ repo: string; count: number; notes: RepoNote[] } | null>(null);
  const profileCtrl = useRef<AbortController | null>(null);
  const repoCtrl = useRef<AbortController | null>(null);
  const userId = useId();
  const repoId = useId();
  const userHintId = useId();
  const repoHintId = useId();

  async function fetchProfile(event?: FormEvent) {
    event?.preventDefault();
    profileCtrl.current?.abort();
    const ctrl = new AbortController();
    profileCtrl.current = ctrl;
    setProfileBusy(true);
    setProfileError(null);
    try {
      const result = await safeCall(() => githubEvidence({ username }, { signal: ctrl.signal }));
      if (!result) return;
      if (result.error) {
        setProfileError(result.error);
        return;
      }
      setProfileResult({ login: result.data.login, count: result.data.evidence.length });
      onItems(fromApiEvidence(result.data.evidence));
    } finally {
      if (profileCtrl.current === ctrl) setProfileBusy(false);
    }
  }

  async function fetchRepo(event?: FormEvent) {
    event?.preventDefault();
    repoCtrl.current?.abort();
    const ctrl = new AbortController();
    repoCtrl.current = ctrl;
    setRepoBusy(true);
    setRepoError(null);
    try {
      const result = await safeCall(() => githubRepoEvidence({ repoUrl, username }, { signal: ctrl.signal }));
      if (!result) return;
      if (result.error) {
        setRepoError(result.error);
        return;
      }
      setRepoResult({ repo: result.data.repo, count: result.data.evidence.length, notes: result.data.notes });
      onItems(fromApiEvidence(result.data.evidence));
    } finally {
      if (repoCtrl.current === ctrl) setRepoBusy(false);
    }
  }

  return (
    <section id="evidence-github" aria-labelledby="github-heading" className="scroll-mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <h3 id="github-heading" className="text-base font-semibold text-text"><T>Add GitHub</T></h3>
      <p className="mt-1 text-sm text-muted">
        <T>BRIDGE reads public GitHub data and words each item as activity or presence, never as skill level.</T>
      </p>
      <p className="mt-2 flex gap-2 text-xs text-muted">
        <Info aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <T>GitHub items count toward readiness only when they back a CV claim you approved. The others are suggestions for your CV.</T>
      </p>

      <form onSubmit={fetchProfile} className="mt-4">
        <label htmlFor={userId} className="mb-1.5 block text-sm font-medium text-text"><T>GitHub username</T></label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={userId}
            dir="auto"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={39}
            aria-describedby={userHintId}
            placeholder="octocat"
            className={inputClass}
          />
          <button type="submit" disabled={profileBusy || username.trim() === ""} className={buttonClass}>
            {profileBusy ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <UserRound aria-hidden className="h-4 w-4" />}
            {profileBusy ? t("Reading GitHub…") : t("Check profile")}
          </button>
        </div>
        <p id={userHintId} className="mt-1.5 text-xs text-muted"><T>Your own account. The repository check below uses it too.</T></p>
      </form>
      {profileError && !profileBusy && <ApiErrorNote error={profileError} onRetry={() => fetchProfile()} className="mt-3" />}
      {profileResult && !profileBusy && !profileError && (
        <p role="status" dir="auto" className="mt-3 text-sm text-muted">
          {profileResult.count === 0
            ? fill(t("{login} has no public repositories that are not forks, so there is nothing to add."), { login: profileResult.login })
            : fill(t("Proposed from {login}: {count}."), { count: profileResult.count, login: profileResult.login })}
        </p>
      )}

      <form onSubmit={fetchRepo} className="mt-5 border-t border-line pt-4">
        <label htmlFor={repoId} className="mb-1.5 block text-sm font-medium text-text"><T>Repository link</T></label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id={repoId}
            type="url"
            dir="ltr"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={repoHintId}
            placeholder="https://github.com/owner/repo"
            className={inputClass}
          />
          <button type="submit" disabled={repoBusy || repoUrl.trim() === "" || username.trim() === ""} className={buttonClass}>
            {repoBusy ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> : <FolderGit2 aria-hidden className="h-4 w-4" />}
            {repoBusy ? t("Reading GitHub…") : t("Check repository")}
          </button>
        </div>
        <p id={repoHintId} className="mt-1.5 text-xs text-muted">
          <T>{"A public repository. BRIDGE checks your username's commits in it; enter your username above first."}</T>
        </p>
      </form>
      {repoError && !repoBusy && <ApiErrorNote error={repoError} onRetry={() => fetchRepo()} className="mt-3" />}
      {repoResult && !repoBusy && !repoError && (
        <div role="status">
          <p dir="auto" className="mt-3 text-sm text-muted">
            {fill(t("Proposed from {repo}: {count}."), { count: repoResult.count, repo: repoResult.repo })}
          </p>
          <Notes notes={repoResult.notes} />
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-5">
          <h4 className="text-sm font-semibold text-text"><T>Proposed from GitHub</T></h4>
          <ul className="mt-2 space-y-2.5">
            {items.map((item) => (
              <GithubItemRow key={item.id} item={item} onApprove={(value) => onToggle(item.id, value)} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
