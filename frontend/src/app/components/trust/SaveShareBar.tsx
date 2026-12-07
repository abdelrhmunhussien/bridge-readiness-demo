"use client";

import { Save, Share2 } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { createShare, listMentors, saveAnalysis, type ApiError, type Schemas } from "../../../lib/api/client";
import { useRole, useSession } from "../../../lib/auth/session";
import type {
  CandidateProfile as ContractProfile,
  CriterionLink as ContractLink,
  EvidenceItem as ContractEvidence,
} from "../../../lib/contract";
import { useT } from "../brand/i18n";
import { MENTOR_LABEL, NotSetUp } from "./MentorCardView";
import { ApiErrorNotice, BTN_PRIMARY, BTN_SECONDARY, LINK, isSavingUnavailable } from "./ui";

type Mentors = { kind: "loading" } | { kind: "ready"; mentors: Schemas["MentorCard"][] } | { kind: "error"; error: ApiError };

export type SaveShareBarProps = {
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];
  links: CriterionLink[];
};
// Accepts the report's types (lib/contract) or the generated API types.
type CandidateProfile = ContractProfile | Schemas["CandidateProfile"];
type EvidenceItem = ContractEvidence | Schemas["EvidenceItem"];
type CriterionLink = ContractLink | Schemas["CriterionLink"];

/**
 * Save this analysis to the learner's account, then share it with one listed mentor.
 * Sends the same body as /api/score; the server recomputes the views, so no view is
 * ever sent. Evidence and links go back exactly as received (signatures untouched).
 */
export default function SaveShareBar({ roleId, profile, evidence, links }: SaveShareBarProps) {
  const t = useT();
  const session = useSession();
  const role = useRole();
  const groupId = useId();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Schemas["SavedAnalysis"] | null>(null);
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [mentors, setMentors] = useState<Mentors | null>(null);
  const [mentorId, setMentorId] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shared, setShared] = useState<string | null>(null);
  const [shareError, setShareError] = useState<ApiError | null>(null);

  async function onSave() {
    setSaving(true);
    setSaveError(null);
    const result = await saveAnalysis({
      roleId,
      profile: profile as Schemas["CandidateProfile"],
      evidence: evidence as Schemas["EvidenceItem"][],
      links: links as Schemas["CriterionLink"][],
    });
    setSaving(false);
    if (result.error) return setSaveError(result.error);
    setSaved(result.data);
  }

  async function openShare() {
    setMentors({ kind: "loading" });
    const result = await listMentors();
    setMentors(result.error ? { kind: "error", error: result.error } : { kind: "ready", mentors: result.data.mentors });
  }

  async function onShare() {
    if (!mentorId) return;
    setSharing(true);
    setShareError(null);
    const result = await createShare({ mentorId });
    setSharing(false);
    if (result.error) return setShareError(result.error);
    setShared(mentorId);
  }

  let body: React.ReactNode;
  if (session.status === "loading" || (session.status === "signed-in" && role.status === "loading")) {
    body = <p role="status" className="text-sm text-muted">{t("Checking your account…")}</p>;
  } else if (session.status === "unavailable") {
    body = <p className="text-sm text-muted">{t("Saving needs an account, and sign-in is not available right now.")}</p>;
  } else if (session.status === "signed-out" || role.status === "signed-out") {
    body = (
      <p className="text-sm text-muted">
        <Link href="/sign-in" className={LINK}>{t("Sign in to save")}</Link>{" "}
        {t("this analysis and share it with a mentor.")}
      </p>
    );
  } else if (role.status === "error") {
    body = <ApiErrorNotice error={role.error} />;
  } else if (role.status === "ready" && role.role !== "learner") {
    body = <p className="text-sm text-muted">{t("Saving analyses is for learner accounts.")}</p>;
  } else if (saveError && isSavingUnavailable(saveError)) {
    body = <p role="status" className="text-sm text-muted">{t("Saving is unavailable on this server for now. Everything else still works.")}</p>;
  } else if (!saved) {
    body = (
      <div className="space-y-3">
        <button type="button" onClick={onSave} disabled={saving} aria-busy={saving} className={BTN_PRIMARY}>
          <Save aria-hidden className="h-4 w-4" /> {saving ? t("Saving…") : t("Save to my account")}
        </button>
        {saveError && <ApiErrorNotice error={saveError} />}
      </div>
    );
  } else {
    body = (
      <div className="space-y-3">
        <p role="status" className="text-sm text-good">
          {t("Saved.")} <Link href="/saved" className={LINK}>{t("My saved analyses")}</Link>
        </p>
        {shared ? (
          <p role="status" className="text-sm text-good">
            {t("Shared. You can revoke it any time in")} <Link href="/saved" className={LINK}>{t("My saved analyses")}</Link>.
          </p>
        ) : !mentors ? (
          <button type="button" onClick={openShare} className={BTN_SECONDARY}>
            <Share2 aria-hidden className="h-4 w-4" /> {t("Share with a mentor")}
          </button>
        ) : mentors.kind === "loading" ? (
          <p role="status" className="text-sm text-muted">{t("Loading mentors…")}</p>
        ) : mentors.kind === "error" ? (
          <ApiErrorNotice error={mentors.error} onRetry={openShare} />
        ) : !mentors.mentors.some((m) => m.canReceiveShares) ? (
          <p className="text-sm text-muted">
            {t(mentors.mentors.length === 0 ? "No mentors are listed yet." : "No listed mentor can receive shares yet.")}{" "}
            <Link href="/mentors" className={LINK}>{t("Mentors")}</Link>
          </p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="text-xs text-muted">{t("Choose a mentor. They see only your saved analyses, until you revoke the share.")}</legend>
            <ul className="space-y-2">
              {mentors.mentors.filter((m) => m.canReceiveShares).map((mentor) => (
                <li key={mentor.id}>
                  <label className={`flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line px-3 py-2 text-sm ${mentor.canReceiveShares ? "cursor-pointer hover:bg-raised" : "opacity-60"}`}>
                    <input
                      type="radio"
                      name={`${groupId}-mentor`}
                      value={mentor.id}
                      disabled={!mentor.canReceiveShares}
                      checked={mentorId === mentor.id}
                      onChange={() => setMentorId(mentor.id)}
                      className="h-4 w-4 accent-accent"
                    />
                    <span dir="auto" className="font-medium text-text">{mentor.displayName}</span>
                    <span className="text-xs text-muted">{t(MENTOR_LABEL[mentor.label])}</span>
                    {!mentor.canReceiveShares && <span className="text-xs text-muted">{t("This mentor isn't set up yet.")}</span>}
                  </label>
                </li>
              ))}
            </ul>
            <NotSetUp mentors={mentors.mentors} />
            <button
              type="button"
              onClick={onShare}
              disabled={sharing || !mentors.mentors.find((m) => m.id === mentorId)?.canReceiveShares}
              aria-busy={sharing}
              className={BTN_PRIMARY}
            >
              <Share2 aria-hidden className="h-4 w-4" /> {sharing ? t("Sharing…") : t("Share")}
            </button>
            {shareError && <ApiErrorNotice error={shareError} />}
          </fieldset>
        )}
      </div>
    );
  }

  return (
    <section aria-label={t("Save and share")} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      {body}
    </section>
  );
}
