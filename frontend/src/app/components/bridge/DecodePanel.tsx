"use client";

// Decode a posting the learner found (POST /api/opportunities/decode). The result is
// always an unverified draft: never a checked role, never added to the role list,
// never shown with a check date.

import { ChevronDown, FileSearch, LoaderCircle, Quote, TriangleAlert } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import { decodePosting, type ApiError, type Schemas } from "../../../lib/api/client";
import { ApiErrorNote, fill, safeCall } from "./flow";
import { cx } from "./system";
import { useT } from "../brand/i18n";
import T from "../brand/T";

const MAX_CHARS = 20_000;

type Decoded = Schemas["DecodeResponse"];

function DraftView({ result }: { result: Decoded }) {
  const t = useT();
  const { draft, droppedCriteria } = result;
  return (
    <article aria-labelledby="draft-heading" className="mt-5 rounded-2xl border border-dashed border-warn/50 bg-surface p-4 sm:p-5">
      <p className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-warn/50 bg-warn/10 px-2.5 py-1 text-xs font-semibold text-warn">
        <TriangleAlert aria-hidden className="h-3.5 w-3.5" /> <T>Unverified draft, not a checked role</T>
      </p>
      <h3 id="draft-heading" dir="auto" className="mt-3 break-words text-lg font-semibold text-text">
        {draft.title ?? t("Untitled posting")}
      </h3>
      {draft.company && <p dir="auto" className="mt-0.5 break-words text-sm text-muted">{draft.company}</p>}
      <p className="mt-2 text-xs text-muted">
        <T>Nobody has checked this posting against an official source. It is not added to the role list.</T>
      </p>

      {draft.criteria.length === 0 ? (
        <p className="mt-4 rounded-xl border border-line bg-raised p-3 text-sm text-muted">
          <T>No requirement could be confirmed word for word in this posting.</T>
        </p>
      ) : (
        <ol className="mt-4 space-y-2.5">
          {draft.criteria.map((criterion) => (
            <li key={criterion.id} className="rounded-xl border border-line bg-raised p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p dir="auto" className="min-w-0 break-words text-sm font-medium text-text">{criterion.label}</p>
                <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted">
                  {criterion.mandatory && <span className="rounded-full border border-line px-2 py-0.5 font-medium text-text"><T>Required</T></span>}
                  <span className="tabular-nums">{fill(t("Weight {weight}"), { weight: criterion.weight })}</span>
                </span>
              </div>
              <blockquote dir="auto" className="mt-2 flex gap-2 text-xs leading-relaxed text-muted">
                <Quote aria-hidden className="mt-0.5 h-3 w-3 shrink-0" />
                <span className="min-w-0 break-words">{criterion.quote}</span>
              </blockquote>
              {criterion.skills.length > 0 && (
                <p dir="auto" className="mt-1.5 font-mono text-[11px] text-muted">{criterion.skills.join(" · ")}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-[11px] text-muted">
        {droppedCriteria > 0 && <>{fill(t("{count} AI-proposed criteria were removed because their quote was not found in the posting."), { count: droppedCriteria })} </>}
        <span className="font-mono">{draft.weightRule}</span>
      </p>
    </article>
  );
}

export default function DecodePanel() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<Decoded | null>(null);
  const ctrlRef = useRef<AbortController | null>(null);
  const panelId = useId();
  const textId = useId();
  const countId = useId();

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await safeCall(() => decodePosting({ text }, { signal: ctrl.signal }));
      if (!response) return;
      if (response.error) setError(response.error);
      else setResult(response.data);
    } finally {
      if (ctrlRef.current === ctrl) setBusy(false);
    }
  }

  return (
    <section aria-labelledby="decode-heading" className="rounded-2xl border border-line bg-surface">
      <h2 id="decode-heading" className="text-base font-semibold text-text">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl p-4 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:p-5"
        >
          <span className="inline-flex items-center gap-2">
            <FileSearch aria-hidden className="h-5 w-5 text-accent" /> <T>Decode a posting you found</T>
          </span>
          <ChevronDown aria-hidden className={cx("h-4 w-4 text-muted transition-transform", open && "rotate-180")} />
        </button>
      </h2>
      <div id={panelId} hidden={!open} className="px-4 pb-5 sm:px-5">
        <p className="text-sm text-muted">
          <T>Paste a job posting in Arabic or English. BRIDGE lists its requirements with the exact quote for each. The result is an unverified draft.</T>
        </p>
        <form onSubmit={submit} className="mt-3">
          <label htmlFor={textId} className="mb-1.5 block text-sm font-medium text-text"><T>Posting text</T></label>
          <textarea
            id={textId}
            dir="auto"
            rows={8}
            value={text}
            maxLength={MAX_CHARS}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={countId}
            className="block w-full resize-y rounded-2xl border border-line bg-ink/60 px-4 py-3 text-sm leading-relaxed text-text placeholder:text-muted focus:border-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p id={countId} className="text-xs tabular-nums text-muted">
              {text.length.toLocaleString("en")} / {MAX_CHARS.toLocaleString("en")}
            </p>
            <button
              type="submit"
              disabled={busy || text.trim() === ""}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <><LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> {t("Decoding…")}</> : t("Decode posting")}
            </button>
          </div>
        </form>
        {busy && <p role="status" className="mt-3 text-sm text-muted"><T>Reading the posting and checking every quote…</T></p>}
        {error && !busy && <ApiErrorNote error={error} onRetry={() => submit()} className="mt-3" />}
        {result && !busy && <DraftView result={result} />}
      </div>
    </section>
  );
}
