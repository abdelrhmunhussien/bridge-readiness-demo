"use client";

import { Check, ChevronDown, FileUp, Info, Link2, Quote } from "lucide-react";
import { useId, useRef, useState } from "react";

import type { UploadProgress } from "../../../lib/bridgeClient";
import type { CandidateProfile, EvidenceItem, RoleFamily } from "../../../lib/contract";
import { ROLE_FAMILIES, ROLE_FAMILY_LABELS } from "../../../lib/contract";
import { ProgressBar } from "./SourceConnector";
import TrustBadge from "./TrustBadge";
import { cx } from "./system";

const CATEGORY_LABELS: Record<EvidenceItem["category"], string> = {
  skill: "Skill",
  experience: "Experience",
  project: "Project",
  education: "Education",
  achievement: "Achievement",
  certificate: "Certificate",
  language: "Language",
};

function ApproveSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
        checked ? "border-cyan-300/60 bg-cyan-300/15 text-cyan-100" : "border-line bg-raised text-slate-300 hover:border-slate-500",
      )}
    >
      <span className={cx("flex h-4 w-4 items-center justify-center rounded border", checked ? "border-cyan-300 bg-cyan-300 text-accent-ink" : "border-slate-500")}>
        {checked && <Check aria-hidden className="h-3 w-3" strokeWidth={3} />}
      </span>
      {checked ? "Approved" : "Approve"}
    </button>
  );
}

function ClaimRow({
  item,
  onApprove,
  backedBy,
  supports,
}: {
  item: EvidenceItem;
  onApprove: (v: boolean) => void;
  backedBy?: EvidenceItem[];
  supports?: EvidenceItem[] | null;
}) {
  const [open, setOpen] = useState(false);
  const quoteId = useId();
  return (
    <li className={cx("rounded-xl border bg-surface transition-colors", item.userApproved ? "border-cyan-400/30" : "border-line")}>
      <div className="flex items-start gap-3 p-3.5 sm:p-4">
        <div className="min-w-0 flex-1">
          <p dir="auto" className="text-[15px] leading-snug text-white">{item.claim}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <TrustBadge level={item.trustLevel} size="xs" />
            <span className="text-[11px] text-slate-400">{CATEGORY_LABELS[item.category]}</span>
            {backedBy && backedBy.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-200">
                <Link2 aria-hidden className="h-3 w-3" /> Backed up by your LinkedIn PDF
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={quoteId}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-400 hover:text-slate-200"
            >
              {open ? "Hide quote" : "Show quote"}
              <ChevronDown aria-hidden className={cx("h-3 w-3 transition-transform", open && "rotate-180")} />
            </button>
          </div>
          {supports !== undefined && (
            <p className="mt-2 text-xs text-slate-400">
              {supports && supports.length > 0 ? (
                <>Backs up: <span dir="auto" className="text-slate-200">{supports.map((s) => s.claim).join(" · ")}</span></>
              ) : (
                "Not in your CV yet: add it to your CV. It won't count until it backs up a CV claim."
              )}
            </p>
          )}
          {open && (
            <blockquote id={quoteId} dir="auto" className="mt-3 flex gap-2 rounded-lg bg-raised px-3 py-2.5 text-sm leading-relaxed text-slate-300">
              <Quote aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="min-w-0 break-words">{item.quote}</span>
            </blockquote>
          )}
        </div>
        <ApproveSwitch checked={item.userApproved} onChange={onApprove} label={`Approve: ${item.claim}`} />
      </div>
    </li>
  );
}

function ProfileDraft({ profile }: { profile: CandidateProfile }) {
  const rows: Array<[string, string | null]> = [
    ["Education", profile.educationLevel],
    ["Major", profile.major],
    ["Graduation", profile.graduationYear ? String(profile.graduationYear) : null],
    ["Location", profile.location],
    ["English", profile.englishLevel ? profile.englishLevel[0].toUpperCase() + profile.englishLevel.slice(1) : null],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[11px] text-slate-500">{label}</dt>
          <dd dir="auto" className={cx("mt-0.5 break-words text-sm leading-snug", value ? "text-slate-100" : "text-slate-500")}>{value ?? "Not found"}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ClaimReview({
  profile,
  cvItems,
  linkedInItems,
  droppedClaims,
  targetRoleFamily,
  linkedInBusy,
  linkedInProgress,
  linkedInError,
  onToggle,
  onApproveAll,
  onLinkedInFile,
  onTargetChange,
}: {
  profile: CandidateProfile;
  cvItems: EvidenceItem[];
  linkedInItems: EvidenceItem[];
  droppedClaims: number;
  targetRoleFamily: RoleFamily | null | undefined;
  linkedInBusy: boolean;
  linkedInProgress: UploadProgress | null;
  linkedInError: string | null;
  onToggle: (id: string, approved: boolean) => void;
  onApproveAll: () => void;
  onLinkedInFile: (file: File) => void;
  onTargetChange: (family: RoleFamily | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const linkedInputId = useId();
  const cvById = new Map(cvItems.map((item) => [item.id, item]));
  const backers = new Map<string, EvidenceItem[]>();
  for (const li of linkedInItems) {
    for (const id of li.matchesEvidenceIds ?? []) backers.set(id, [...(backers.get(id) ?? []), li]);
  }
  const approvedCount = [...cvItems, ...linkedInItems].filter((i) => i.userApproved).length;
  const allApproved = approvedCount === cvItems.length + linkedInItems.length;

  return (
    <div className="space-y-8">
      <section aria-labelledby="profile-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h3 id="profile-heading" className="text-sm font-semibold text-white">Profile details found in your CV</h3>
        <div className="mt-3"><ProfileDraft profile={profile} /></div>
      </section>

      <section aria-labelledby="claims-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="claims-heading" className="text-lg font-semibold text-white">Claims from your CV</h3>
            <p className="mt-1 text-sm text-slate-400">
              Approve the ones that are accurate. Only approved claims count toward any view.
            </p>
          </div>
          <button
            type="button"
            onClick={onApproveAll}
            disabled={allApproved}
            className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-40"
          >
            Approve all
          </button>
        </div>

        {droppedClaims > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-raised px-3.5 py-2.5 text-sm text-slate-300">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            {droppedClaims === 1
              ? "1 claim was removed because its source text could not be found."
              : `${droppedClaims} claims were removed because their source text could not be found.`}
          </p>
        )}

        {cvItems.length === 0 ? (
          <p className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm text-slate-400">
            No claims could be extracted from this CV. Try another file or paste the text instead.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {cvItems.map((item) => (
              <ClaimRow key={item.id} item={item} backedBy={backers.get(item.id)} onApprove={(v) => onToggle(item.id, v)} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="linkedin-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 id="linkedin-heading" className="text-base font-semibold text-white">
              Back up your claims <span className="font-normal text-slate-400">(optional)</span>
            </h3>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-400">
              Add your LinkedIn profile saved as PDF. Items that back up a CV claim count as Supported evidence.
            </p>
          </div>
          <div className="shrink-0">
            <label
              htmlFor={linkedInputId}
              className={cx(
                "inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-raised px-4 py-2.5 text-sm font-semibold text-white hover:border-slate-500 sm:w-auto",
                linkedInBusy && "pointer-events-none opacity-60",
              )}
            >
              <FileUp aria-hidden className="h-4 w-4 text-sky-300" /> Add LinkedIn PDF
            </label>
            <input
              ref={fileRef}
              id={linkedInputId}
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              disabled={linkedInBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLinkedInFile(file);
                if (fileRef.current) fileRef.current.value = "";
              }}
            />
          </div>
        </div>
        {linkedInBusy && linkedInProgress && (
          <div className="mt-4"><ProgressBar progress={linkedInProgress} processingLabel="Reading your LinkedIn PDF and matching claims…" /></div>
        )}
        {linkedInError && !linkedInBusy && (
          <p role="alert" className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3.5 py-2.5 text-sm text-rose-200">{linkedInError}</p>
        )}
        {linkedInItems.length > 0 && (
          <ul className="mt-4 space-y-2.5">
            {linkedInItems.map((item) => (
              <ClaimRow
                key={item.id}
                item={item}
                supports={(item.matchesEvidenceIds ?? []).map((id) => cvById.get(id)).filter((x): x is EvidenceItem => Boolean(x))}
                onApprove={(v) => onToggle(item.id, v)}
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="target-heading">
        <h3 id="target-heading" className="text-lg font-semibold text-white">Where do you want to go?</h3>
        <p className="mt-1 text-sm text-slate-400">Choose a target role family. Fit shows whether a role moves you toward it.</p>
        <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Target role family">
          {[...ROLE_FAMILIES, null].map((family) => {
            const on = targetRoleFamily === family;
            return (
              <button
                key={family ?? "none"}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onTargetChange(family)}
                className={cx(
                  "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                  on ? "border-cyan-300 bg-cyan-300/15 font-medium text-white" : "border-line bg-surface text-slate-300 hover:border-slate-500",
                )}
              >
                {family ? ROLE_FAMILY_LABELS[family] : "Not sure yet"}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
