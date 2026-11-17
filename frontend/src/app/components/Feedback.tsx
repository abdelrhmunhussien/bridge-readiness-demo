"use client";

import type { FormEvent } from "react";

export type FeedbackAnswers = {
  useful: "" | "yes" | "no";
  comments: string;
  wouldUseBeforeApplying: "" | "yes" | "no";
  nextOpportunity: string;
};

export const emptyFeedback: FeedbackAnswers = { useful: "", comments: "", wouldUseBeforeApplying: "", nextOpportunity: "" };

export default function Feedback({ answers, onChange, onSubmit, onBack, submitting, submitted, error }: {
  answers: FeedbackAnswers;
  onChange: (answers: FeedbackAnswers) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onBack: () => void;
  submitting: boolean;
  submitted: boolean;
  error: string | null;
}) {
  const inputClass = "mt-2 w-full rounded-xl border border-line bg-raised px-3 py-3 text-sm text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent";
  return (
    <section className="mt-12 rounded-3xl border border-line bg-surface p-6 md:p-8" aria-labelledby="step-heading">
      <p className="text-xs uppercase tracking-[0.14em] text-accent">Step 6</p>
      <h2 id="step-heading" tabIndex={-1} className="mt-2 text-2xl font-semibold text-text md:text-3xl">Help shape BRIDGE</h2>
      {submitted ? (
        <div role="status" className="mt-6 rounded-2xl border border-accent/35 bg-accent/10 p-6">
          <h3 className="text-lg font-semibold text-text">Thank you for your feedback.</h3>
          <p className="mt-2 text-sm leading-6 text-muted">Your answers have been recorded in this demo session only. They have not been sent to a server and will clear when you refresh.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-6">
          <p className="text-sm text-muted">Two quick choices and two optional comments. Feedback stays in this page session.</p>
          <fieldset disabled={submitting} className="space-y-6 disabled:opacity-60">
            {([
              ["useful", "Was this useful?"],
              ["wouldUseBeforeApplying", "Would you use this before applying?"],
            ] as const).map(([field, question]) => (
              <fieldset key={field}>
                <legend className="text-sm font-medium text-text">{question} <span className="text-muted">(required)</span></legend>
                <div className="mt-3 flex gap-3">
                  {(["yes", "no"] as const).map((answer) => (
                    <label key={answer} className="flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-raised px-5 py-3 text-sm text-muted">
                      <input type="radio" name={field} value={answer} checked={answers[field] === answer} required onChange={() => onChange({ ...answers, [field]: answer })} className="accent-accent" />
                      {answer === "yes" ? "Yes" : "No"}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <div>
              <label htmlFor="feedback-comments" className="text-sm font-medium text-text">What was confusing? <span className="text-muted">(optional)</span></label>
              <textarea id="feedback-comments" dir="auto" rows={3} maxLength={2000} value={answers.comments} onChange={(event) => onChange({ ...answers, comments: event.target.value })} className={inputClass} placeholder="Tell us what could be clearer." />
            </div>
            <div>
              <label htmlFor="feedback-next" className="text-sm font-medium text-text">What opportunity do you want to check next? <span className="text-muted">(optional)</span></label>
              <input id="feedback-next" dir="auto" maxLength={500} value={answers.nextOpportunity} onChange={(event) => onChange({ ...answers, nextOpportunity: event.target.value })} className={inputClass} placeholder="A scholarship, internship, fellowship…" />
            </div>
          </fieldset>
          {error && <p role="alert" className="rounded-xl border border-warn/50 bg-warn/10 p-3 text-sm text-warn">{error}</p>}
          <button type="submit" disabled={submitting} className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink hover:brightness-110 disabled:cursor-wait disabled:opacity-60">{submitting ? "Submitting…" : "Submit feedback"}</button>
        </form>
      )}
      <button type="button" disabled={submitting} onClick={onBack} className="mt-6 rounded-xl border border-line px-4 py-3 text-sm font-semibold text-text hover:bg-raised disabled:opacity-60">Back to action plan</button>
    </section>
  );
}
