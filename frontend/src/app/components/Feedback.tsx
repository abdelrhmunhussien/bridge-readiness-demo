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
  const inputClass = "mt-2 w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-3 text-sm text-white placeholder:text-[#9BB7C9] focus:outline-none focus:ring-2 focus:ring-[#00F5FF]";
  return (
    <section className="mt-12 rounded-3xl border border-[#00F5FF]/25 bg-[#071233]/90 p-6 md:p-8" aria-labelledby="step-heading">
      <p className="text-xs uppercase tracking-[0.14em] text-[#7DF9FF]">Step 6</p>
      <h2 id="step-heading" tabIndex={-1} className="mt-2 text-2xl font-semibold text-white md:text-3xl">Help shape BRIDGE</h2>
      {submitted ? (
        <div role="status" className="mt-6 rounded-2xl border border-[#00F5FF]/35 bg-[#00F5FF]/10 p-6">
          <h3 className="text-lg font-semibold text-white">Thank you for your feedback.</h3>
          <p className="mt-2 text-sm leading-6 text-[#CFE6F3]">Your answers have been recorded in this demo session only. They have not been sent to a server and will clear when you refresh.</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-6">
          <p className="text-sm text-[#CFE6F3]">Two quick choices and two optional comments. Feedback stays in this page session.</p>
          <fieldset disabled={submitting} className="space-y-6 disabled:opacity-60">
            {([
              ["useful", "Was this useful?"],
              ["wouldUseBeforeApplying", "Would you use this before applying?"],
            ] as const).map(([field, question]) => (
              <fieldset key={field}>
                <legend className="text-sm font-medium text-white">{question} <span className="text-[#9BB7C9]">(required)</span></legend>
                <div className="mt-3 flex gap-3">
                  {(["yes", "no"] as const).map((answer) => (
                    <label key={answer} className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#00F5FF]/30 bg-[#081129] px-5 py-3 text-sm text-[#CFE6F3]">
                      <input type="radio" name={field} value={answer} checked={answers[field] === answer} required onChange={() => onChange({ ...answers, [field]: answer })} className="accent-[#00F5FF]" />
                      {answer === "yes" ? "Yes" : "No"}
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <div>
              <label htmlFor="feedback-comments" className="text-sm font-medium text-white">What was confusing? <span className="text-[#9BB7C9]">(optional)</span></label>
              <textarea id="feedback-comments" dir="auto" rows={3} maxLength={2000} value={answers.comments} onChange={(event) => onChange({ ...answers, comments: event.target.value })} className={inputClass} placeholder="Tell us what could be clearer." />
            </div>
            <div>
              <label htmlFor="feedback-next" className="text-sm font-medium text-white">What opportunity do you want to check next? <span className="text-[#9BB7C9]">(optional)</span></label>
              <input id="feedback-next" dir="auto" maxLength={500} value={answers.nextOpportunity} onChange={(event) => onChange({ ...answers, nextOpportunity: event.target.value })} className={inputClass} placeholder="A scholarship, internship, fellowship…" />
            </div>
          </fieldset>
          {error && <p role="alert" className="rounded-xl border border-red-400/50 bg-red-950/30 p-3 text-sm text-red-200">{error}</p>}
          <button type="submit" disabled={submitting} className="rounded-xl bg-[#00F5FF] px-5 py-3 text-sm font-semibold text-[#031023] hover:bg-[#6AFCFF] disabled:cursor-wait disabled:opacity-60">{submitting ? "Submitting…" : "Submit feedback"}</button>
        </form>
      )}
      <button type="button" disabled={submitting} onClick={onBack} className="mt-6 rounded-xl border border-[#00F5FF]/30 px-4 py-3 text-sm font-semibold text-[#CFE6F3] hover:bg-[#00F5FF]/10 disabled:opacity-60">Back to action plan</button>
    </section>
  );
}
