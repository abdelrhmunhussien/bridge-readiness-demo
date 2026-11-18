"use client";

import { ClipboardPaste, FileText, FileUp, LoaderCircle, X } from "lucide-react";
import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from "react";

import { checkCvText, checkUploadFile, type UploadInput, type UploadProgress } from "../../../lib/bridgeClient";
import { CV_TEXT_MAX_CHARS } from "../../../lib/contract";
import { cx } from "./system";
import T from "../brand/T";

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
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <LoaderCircle aria-hidden className="h-3.5 w-3.5 animate-spin text-accent" />
          {uploading ? <T>Uploading…</T> : processingLabel}
        </span>
        {uploading && <span className="tabular-nums text-muted">{percent}%</span>}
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
  const fileTabRef = useRef<HTMLButtonElement>(null);
  const textTabRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const textId = useId();
  const fileTabId = useId();
  const textTabId = useId();
  const filePanelId = useId();
  const textPanelId = useId();
  const fileHintId = useId();
  const textCountId = useId();
  const errorId = useId();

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

  function setTab(next: "file" | "text") {
    if (busy) return;
    setMode(next);
    setLocalError(null);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    let next: "file" | "text" | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = mode === "file" ? "text" : "file";
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = mode === "file" ? "text" : "file";
    if (event.key === "Home") next = "file";
    if (event.key === "End") next = "text";
    if (!next) return;
    event.preventDefault();
    setTab(next);
    (next === "file" ? fileTabRef : textTabRef).current?.focus();
  }

  const shownError = localError ?? error;
  const tabClass = (on: boolean) => cx(
    "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:flex-none",
    on ? "bg-raised text-text shadow-sm ring-1 ring-line" : "text-muted hover:text-text",
  );

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="How to add your CV" aria-orientation="horizontal" className="flex gap-1 rounded-xl border border-line bg-ink p-1 sm:inline-flex">
        <button
          ref={fileTabRef}
          id={fileTabId}
          type="button"
          role="tab"
          aria-selected={mode === "file"}
          aria-controls={filePanelId}
          tabIndex={mode === "file" ? 0 : -1}
          className={tabClass(mode === "file")}
          onClick={() => setTab("file")}
          onKeyDown={onTabKeyDown}
          disabled={busy}
        >
          <FileUp aria-hidden className="h-4 w-4" /> <T>Upload a file</T>
        </button>
        <button
          ref={textTabRef}
          id={textTabId}
          type="button"
          role="tab"
          aria-selected={mode === "text"}
          aria-controls={textPanelId}
          tabIndex={mode === "text" ? 0 : -1}
          className={tabClass(mode === "text")}
          onClick={() => setTab("text")}
          onKeyDown={onTabKeyDown}
          disabled={busy}
        >
          <ClipboardPaste aria-hidden className="h-4 w-4" /> <T>Paste text</T>
        </button>
      </div>

      <div id={filePanelId} role="tabpanel" aria-labelledby={fileTabId} hidden={mode !== "file"}>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="peer sr-only"
            disabled={busy}
            aria-invalid={Boolean(shownError)}
            aria-describedby={shownError ? `${fileHintId} ${errorId}` : fileHintId}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
          />
          <label
            htmlFor={inputId}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cx(
              "flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent",
              dragging ? "border-accent bg-accent/5" : "border-line bg-ink/60 hover:border-muted",
              busy && "pointer-events-none opacity-60",
            )}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-raised ring-1 ring-line">
              <FileUp aria-hidden className="h-5 w-5 text-accent" />
            </span>
            <span className="mt-3 text-sm font-medium text-text"><T>Drop your CV here, or browse</T></span>
            <span id={fileHintId} className="mt-1 text-xs text-muted"><T>PDF, DOCX or TXT · up to 5 MB · Arabic or English</T></span>
          </label>
          {file && (
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-raised px-3.5 py-2.5">
              <FileText aria-hidden className="h-4 w-4 shrink-0 text-muted" />
              <span dir="auto" className="min-w-0 flex-1 truncate text-sm text-text">{file.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted">{formatBytes(file.size)}</span>
              {!busy && (
                <button
                  type="button"
                  aria-label="Remove file"
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted hover:bg-text/5 hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  onClick={() => { pick(null); if (inputRef.current) inputRef.current.value = ""; }}
                >
                  <X aria-hidden className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
      </div>
      <div id={textPanelId} role="tabpanel" aria-labelledby={textTabId} hidden={mode !== "text"}>
          <label htmlFor={textId} className="mb-2 block text-sm font-medium text-text"><T>CV text</T></label>
          <textarea
            id={textId}
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
            rows={10}
            maxLength={CV_TEXT_MAX_CHARS}
            aria-invalid={Boolean(shownError)}
            aria-describedby={shownError ? `${textCountId} ${errorId}` : textCountId}
            placeholder="Paste the text of your CV here. Arabic and English both work."
            className="block w-full resize-y rounded-2xl border border-line bg-ink/60 px-4 py-3 text-sm leading-relaxed text-text placeholder:text-muted focus:border-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <p id={textCountId} className="mt-1.5 text-right text-xs tabular-nums text-muted">
            {text.length.toLocaleString("en")} / {CV_TEXT_MAX_CHARS.toLocaleString("en")}
          </p>
      </div>

      {busy && progress && <ProgressBar progress={progress} processingLabel="Reading your CV and extracting claims…" />}

      {shownError && !busy && (
        <p id={errorId} dir="auto" role="alert" className="break-words rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">
          {shownError}
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-muted">
          <T>Your CV is read in memory and not stored. Nothing counts until you approve it.</T>
        </p>
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? <><LoaderCircle aria-hidden className="h-4 w-4 animate-spin" /> <T>Extracting…</T></> : <T>Extract my claims</T>}
        </button>
      </div>
    </div>
  );
}
