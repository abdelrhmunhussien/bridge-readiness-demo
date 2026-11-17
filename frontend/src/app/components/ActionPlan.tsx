"use client";

import type { AnalyzeReadinessResponse } from "../../lib/api";

export default function ActionPlan({ items, onToggle, onBack, onNext }: {
  items: AnalyzeReadinessResponse["actionPlan"];
  onToggle: (day: number) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const completed = items.filter((item) => item.completed).length;
  return (
    <section className="mt-12 rounded-3xl border border-line bg-surface p-6 md:p-8" aria-labelledby="step-heading">
      <p className="text-xs uppercase tracking-[0.14em] text-accent">Step 5</p>
      <h2 id="step-heading" tabIndex={-1} className="mt-2 text-2xl font-semibold text-text md:text-3xl">Your 7-day action plan</h2>
      <p className="mt-2 text-sm text-muted">Take one step at a time. Your progress stays here while this page is open.</p>
      <p role="status" className="mt-4 text-sm font-semibold text-accent">{completed} of {items.length} completed{completed === items.length && items.length > 0 ? " — well done!" : ""}</p>
      <ol className="mt-6 space-y-3">
        {items.map((item) => (
          <li key={item.day} className={`rounded-2xl border p-4 md:p-5 ${item.completed ? "border-accent/50 bg-accent/10" : "border-line bg-raised"}`}>
            <label className="flex cursor-pointer items-start gap-4">
              <input type="checkbox" checked={item.completed ?? false} onChange={() => onToggle(item.day)} aria-label={`Complete Day ${item.day}: ${item.title}`} className="mt-1 h-5 w-5 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold uppercase tracking-wider text-accent">Day {item.day}{item.completed ? " · Completed" : ""}</span>
                <span dir="auto" className="mt-1 block break-words text-base font-semibold text-text">{item.title}</span>
                <span dir="auto" className="mt-2 block whitespace-pre-wrap break-words text-sm leading-6 text-muted">{item.description}</span>
              </span>
            </label>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button type="button" onClick={onBack} className="rounded-xl border border-line px-4 py-3 text-sm font-semibold text-text hover:bg-raised">Back to report</button>
        <button type="button" onClick={onNext} className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink hover:brightness-110">Next: Feedback</button>
      </div>
    </section>
  );
}
