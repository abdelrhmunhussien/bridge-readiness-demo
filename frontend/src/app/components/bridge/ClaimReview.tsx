"use client";

import { Check, ChevronDown, FileUp, Info, Link2, Quote } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";

import type { UploadProgress } from "../../../lib/bridgeClient";
import type { CandidateProfile, EvidenceItem, RoleFamily } from "../../../lib/contract";
import { ROLE_FAMILIES, ROLE_FAMILY_LABELS } from "../../../lib/contract";
import { ProgressBar } from "./SourceConnector";
import TrustBadge from "./TrustBadge";
import { cx } from "./system";
import T from "../brand/T";

const CATEGORY_LABELS: Record<EvidenceItem["category"], string> = {
  skill: "Skill",
  experience: "Experience",
  project: "Project",
  education: "Education",
  achievement: "Achievement",
  certificate: "Certificate",
  language: "Language",
};

export function ApproveSwitch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        checked ? "border-accent/60 bg-accent/15 text-text" : "border-line bg-raised text-muted hover:border-muted",
      )}
    >
      <span className={cx("flex h-4 w-4 items-center justify-center rounded border", checked ? "border-accent bg-accent text-accent-ink" : "border-line")}>
        {checked && <Check aria-hidden className="h-3 w-3" strokeWidth={3} />}
      </span>
      {checked ? <T>Approved</T> : <T>Approve</T>}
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
    <li className={cx("rounded-xl border bg-surface transition-colors", item.userApproved ? "border-accent/30" : "border-line")}>
      <div className="flex items-start gap-3 p-3.5 sm:p-4">
        <div className="min-w-0 flex-1">
          <p dir="auto" className="break-words text-[15px] leading-snug text-text">{item.claim}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <TrustBadge level={item.trustLevel} size="xs" />
            <span className="text-[11px] text-muted"><T>{CATEGORY_LABELS[item.category]}</T></span>
            {backedBy && backedBy.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                <Link2 aria-hidden className="h-3 w-3" /> <T>Backed up by your LinkedIn PDF</T>
              </span>
            )}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls={quoteId}
              className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {open ? <T>Hide quote</T> : <T>Show quote</T>}
              <ChevronDown aria-hidden className={cx("h-3 w-3 transition-transform", open && "rotate-180")} />
            </button>
          </div>
          {supports !== undefined && (
            <p className="mt-2 text-xs text-muted">
              {supports && supports.length > 0 ? (
                <><T>Backs up:</T> <span dir="auto" className="break-words text-text">{supports.map((s) => s.claim).join(" · ")}</span></>
              ) : (
                "Not in your CV yet: add it to your CV. It won't count until it backs up a CV claim."
              )}
            </p>
          )}
          <blockquote
            id={quoteId}
            hidden={!open}
            dir="auto"
            style={{ display: open ? "flex" : "none" }}
            className="mt-3 flex gap-2 rounded-lg bg-raised px-3 py-2.5 text-sm leading-relaxed text-muted"
          >
            <Quote aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
            <span className="min-w-0 break-words">{item.quote}</span>
          </blockquote>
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
          <dt className="text-[11px] text-muted"><T>{label}</T></dt>
          <dd dir="auto" className={cx("mt-0.5 break-words text-sm leading-snug", value ? "text-text" : "text-muted")}>{value ?? <T>Not found</T>}</dd>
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
  const targetRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const linkedInputId = useId();
  const linkedHintId = useId();
  const linkedErrorId = useId();
  const cvById = new Map(cvItems.map((item) => [item.id, item]));
  const targetChoices: Array<RoleFamily | null> = [...ROLE_FAMILIES, null];
  const backers = new Map<string, EvidenceItem[]>();
  for (const li of linkedInItems) {
    for (const id of li.matchesEvidenceIds ?? []) backers.set(id, [...(backers.get(id) ?? []), li]);
  }
  const approvedCount = [...cvItems, ...linkedInItems].filter((i) => i.userApproved).length;
  const allApproved = approvedCount === cvItems.length + linkedInItems.length;

  function onTargetKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % targetChoices.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index + targetChoices.length - 1) % targetChoices.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = targetChoices.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    onTargetChange(targetChoices[nextIndex]);
    targetRefs.current[nextIndex]?.focus();
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="profile-heading" className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h3 id="profile-heading" className="text-sm font-semibold text-text"><T>Profile details found in your CV</T></h3>
        <div className="mt-3"><ProfileDraft profile={profile} /></div>
      </section>

      <section aria-labelledby="claims-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="claims-heading" className="text-lg font-semibold text-text"><T>Claims from your CV</T></h3>
            <p className="mt-1 text-sm text-muted">
              <T>Approve the ones that are accurate. Only approved claims count toward any view.</T>
            </p>
          </div>
          <button
            type="button"
            onClick={onApproveAll}
            disabled={allApproved}
            className="min-h-11 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-text hover:border-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40"
          >
            <T>Approve all</T>
          </button>
        </div>

        {droppedClaims > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-raised px-3.5 py-2.5 text-sm text-muted">
            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
            {droppedClaims === 1
              ? "1 claim was removed because its source text could not be found."
              : `${droppedClaims} claims were removed because their source text could not be found.`}
          </p>
        )}

        {cvItems.length === 0 ? (
          <p className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
            <T>No claims could be extracted from this CV. Try another file or paste the text instead.</T>
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {cvItems.map((item) => (
              <ClaimRow key={item.id} item={item} backedBy={backers.get(item.id)} onApprove={(v) => onToggle(item.id, v)} />
            ))}
          </ul>
        )}
      </section>

      <section id="evidence-linkedin" aria-labelledby="linkedin-heading" className="scroll-mt-6 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 id="linkedin-heading" className="text-base font-semibold text-text">
              <T>Back up your claims</T> <span className="font-normal text-muted"><T>(optional)</T></span>
            </h3>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">
              <T>Add your LinkedIn profile saved as PDF. Items that back up a CV claim count as Supported evidence.</T>
            </p>
          </div>
          <div className="shrink-0">
            <input
              ref={fileRef}
              id={linkedInputId}
              type="file"
              accept=".pdf,application/pdf"
              className="peer sr-only"
              disabled={linkedInBusy}
              aria-invalid={Boolean(linkedInError)}
              aria-describedby={linkedInError ? `${linkedHintId} ${linkedErrorId}` : linkedHintId}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLinkedInFile(file);
                if (fileRef.current) fileRef.current.value = "";
              }}
            />
            <label
              htmlFor={linkedInputId}
              className={cx(
                "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-raised px-4 py-2.5 text-sm font-semibold text-text hover:border-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent sm:w-auto",
                linkedInBusy && "pointer-events-none opacity-60",
              )}
            >
              <FileUp aria-hidden className="h-4 w-4 text-accent" /> <T>Add LinkedIn PDF</T>
            </label>
          </div>
        </div>
        <p id={linkedHintId} className="sr-only"><T>PDF only. Up to 5 MB.</T></p>
        {linkedInBusy && linkedInProgress && (
          <div className="mt-4"><ProgressBar progress={linkedInProgress} processingLabel="Reading your LinkedIn PDF and matching claims…" /></div>
        )}
        {linkedInError && !linkedInBusy && (
          <p id={linkedErrorId} dir="auto" role="alert" className="mt-4 break-words rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">{linkedInError}</p>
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
        <h3 id="target-heading" className="text-lg font-semibold text-text"><T>Where do you want to go?</T></h3>
        <p className="mt-1 text-sm text-muted"><T>Choose a target role family. Fit shows whether a role moves you toward it.</T></p>
        <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Target role family" aria-orientation="horizontal">
          {targetChoices.map((family, index) => {
            const on = targetRoleFamily === family;
            return (
              <button
                key={family ?? "none"}
                ref={(element) => { targetRefs.current[index] = element; }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (targetRoleFamily === undefined && index === 0) ? 0 : -1}
                onClick={() => onTargetChange(family)}
                onKeyDown={(event) => onTargetKeyDown(event, index)}
                className={cx(
                  "min-h-11 rounded-full border px-4 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  on ? "border-accent bg-accent/15 font-medium text-text" : "border-line bg-surface text-muted hover:border-muted",
                )}
              >
                <T>{family ? ROLE_FAMILY_LABELS[family] : "Not sure yet"}</T>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
