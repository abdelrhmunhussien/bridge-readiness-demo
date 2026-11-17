"use client";

import { ClipboardPaste, FileText, FileUp, LoaderCircle, X } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";

import { checkCvText, checkUploadFile, type UploadInput, type UploadProgress } from "../../../lib/bridgeClient";
import { CV_TEXT_MAX_CHARS } from "../../../lib/contract";
import { cx } from "./system";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProgressBar({ progress, processingLabel }: { progress: UploadProgress; processingLabel: string }) {
  const uploading = progress.phase === "uploading";
  const percent = uploading ? Math.round(progress.fraction * 100) : 100;
  return (
    <div role="status" aria-live="polite">
      <div className="flex items-center justify-between text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <LoaderCircle aria-hidden className="h-3.5 w-3.5 animate-spin text-cyan-300" />
          {uploading ? "Uploading…" : processingLabel}
        </span>
        {uploading && <span className="tabular-nums text-slate-400">{percent}%</span>}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
        {uploading ? (
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${percent}%` }} />
        ) : (
          <div className="skeleton h-full w-full rounded-full" />
        )}
      </div>
    </div>
  );
}

/** Step 1: CV upload (PDF/DOCX/TXT) or pasted text. */
export default function SourceConnector({
  busy,
  progress,
  error,
  onSubmit,
}: {
  busy: boolean;
  progress: UploadProgress | null;
  error: string | null;
  onSubmit: (input: UploadInput) => void;
}) {
  const [mode, setMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const textId = useId();

  function pick(next: File | null) {
    setLocalError(next ? checkUploadFile(next) : null);
    setFile(next);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    pick(event.dataTransfer.files?.[0] ?? null);
  }

  function submit() {
    if (mode === "file") {
      if (!file) return setLocalError("Choose a file first.");
      const problem = checkUploadFile(file);
      if (problem) return setLocalError(problem);
      setLocalError(null);
      onSubmit({ kind: "file", file });
    } else {
      const problem = checkCvText(text);
      if (problem) return setLocalError(problem);
      setLocalError(null);
      onSubmit({ kind: "text", text });
    }
  }

  const shownError = localError ?? error;
  const tabClass = (on: boolean) => cx(
    "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors sm:flex-none",
    on ? "bg-raised text-white shadow-sm ring-1 ring-line" : "text-slate-400 hover:text-slate-200",
  );

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="How to add your CV" className="flex gap-1 rounded-xl border border-line bg-ink p-1 sm:inline-flex">
        <button type="button" role="tab" aria-selected={mode === "file"} className={tabClass(mode === "file")} onClick={() => { setMode("file"); setLocalError(null); }} disabled={busy}>
          <FileUp aria-hidden className="h-4 w-4" /> Upload a file
        </button>
        <button type="button" role="tab" aria-selected={mode === "text"} className={tabClass(mode === "text")} onClick={() => { setMode("text"); setLocalError(null); }} disabled={busy}>
          <ClipboardPaste aria-hidden className="h-4 w-4" /> Paste text
        </button>
      </div>

      {mode === "file" ? (
        <div>
          <label
            htmlFor={inputId}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx(
              "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors",
              dragging ? "border-cyan-300 bg-cyan-300/5" : "border-line bg-ink/60 hover:border-slate-500",
              busy && "pointer-events-none opacity-60",
            )}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-raised ring-1 ring-line">
              <FileUp aria-hidden className="h-5 w-5 text-cyan-300" />
            </span>
            <span className="mt-3 text-sm font-medium text-white">Drop your CV here, or browse</span>
            <span className="mt-1 text-xs text-slate-400">PDF, DOCX or TXT · up to 5 MB · Arabic or English</span>
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="sr-only"
            disabled={busy}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          {file && (
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-raised px-3.5 py-2.5">
              <FileText aria-hidden className="h-4 w-4 shrink-0 text-slate-400" />
              <span dir="auto" className="min-w-0 flex-1 truncate text-sm text-slate-100">{file.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-400">{formatBytes(file.size)}</span>
              {!busy && (
                <button
                  type="button"
                  aria-label="Remove file"
                  className="rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-white"
                  onClick={() => { pick(null); if (inputRef.current) inputRef.current.value = ""; }}
                >
                  <X aria-hidden className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div>
          <label htmlFor={textId} className="sr-only">CV text</label>
          <textarea
            id={textId}
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
            rows={10}
            maxLength={CV_TEXT_MAX_CHARS}
            placeholder="Paste the text of your CV here. Arabic and English both work."
            className="block w-full resize-y rounded-2xl border border-line bg-ink/60 px-4 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
          />
          <p className="mt-1.5 text-right text-xs tabular-nums text-slate-500">
            {text.length.toLocaleString("en")} / {CV_TEXT_MAX_CHARS.toLocaleString("en")}
          </p>
        </div>
      )}

      {busy && progress && <ProgressBar progress={progress} processingLabel="Reading your CV and extracting claims…" />}

      {shownError && !busy && (
        <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-3.5 py-2.5 text-sm text-rose-200">
          {shownError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-slate-500">
          Your CV is read in memory and not stored. Nothing counts until you approve it.
        </p>
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:bg-cyan-300 disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? <><LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> Extracting…</> : "Extract my claims"}
        </button>
      </div>
    </div>
  );
}
