"use client";

import React from "react";
import { AnalyzeReadinessResponse } from "../../lib/api";

function cardClassName() {
  return "rounded-2xl border border-line bg-raised p-5 backdrop-blur";
}

export default function ReadinessReport({
  analysisResult,
  analysisError,
  onBack,
  onNext,
}: {
  analysisResult: AnalyzeReadinessResponse | null;
  analysisError: string | null;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <section className="mt-8 rounded-3xl border border-line bg-surface p-6 md:p-8">
      <div className="mb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-accent">Step 4</p>
        <h2 id="step-heading" tabIndex={-1} className="mt-2 text-2xl font-semibold text-text md:text-3xl">Readiness report</h2>
        <p className="mt-2 text-sm text-muted">Summary of your readiness and recommended actions.</p>
      </div>

      {analysisError ? (
        <div className="rounded-lg border border-warn bg-warn/10 p-4 text-sm text-warn">Error: {analysisError}</div>
      ) : !analysisResult ? (
        <div className={cardClassName()}>
          <p className="text-sm text-muted">No analysis available yet. Click Analyze readiness in the Opportunity step to run the demo analysis.</p>
          <div className="mt-4 flex gap-3">
            <button className="rounded-lg border border-line bg-raised px-4 py-2 text-sm font-semibold text-text" onClick={onBack}>Back to opportunity</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          <div className="col-span-1 rounded-2xl border border-line bg-raised p-6 text-center">
            <div className="text-xs text-muted">Readiness score</div>
            <div className="mt-3 text-6xl font-bold text-text">{analysisResult.report.score}</div>
            <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-accent/10 px-3 py-1 text-sm font-semibold text-accent">{analysisResult.report.fitLevel.toUpperCase()}</div>
            <div className="mt-3 text-xs text-muted">{analysisResult.report.summary}</div>
          </div>

          <div className="md:col-span-2 space-y-4">
            <div className={cardClassName()}>
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-text">Score breakdown</div>
              </div>
              <div className="mt-3 grid gap-2">
                <div className="flex items-center justify-between text-sm text-muted"><div>Documents</div><div>{analysisResult.scoreBreakdown.documentReadiness}</div></div>
                <div className="flex items-center justify-between text-sm text-muted"><div>Skills match</div><div>{analysisResult.scoreBreakdown.skillsMatch}</div></div>
                <div className="flex items-center justify-between text-sm text-muted"><div>Experience</div><div>{analysisResult.scoreBreakdown.experienceRelevance}</div></div>
                <div className="flex items-center justify-between text-sm text-muted"><div>Eligibility</div><div>{analysisResult.scoreBreakdown.eligibilityMatch}</div></div>
                <div className="flex items-center justify-between text-sm text-muted"><div>Communication</div><div>{analysisResult.scoreBreakdown.communicationReadiness}</div></div>
                <div className="flex items-center justify-between border-t border-line pt-2 text-sm text-text"><div>Total</div><div>{analysisResult.scoreBreakdown.total}</div></div>
              </div>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-text">Strengths</div>
              <ul className="mt-2 list-disc pl-5 text-sm text-muted">{analysisResult.report.strengths.length ? analysisResult.report.strengths.map((s, i) => <li key={i}>{s}</li>) : <li>None detected</li>}</ul>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-text">Gaps & missing documents</div>
              <ul className="mt-2 list-disc pl-5 text-sm text-muted">
                {analysisResult.report.gaps.map((g, i) => <li key={`g-${i}`}>{g}</li>)}
                {analysisResult.report.missingDocuments.length ? analysisResult.report.missingDocuments.map((d, i) => <li key={`m-${i}`}>Missing: {d}</li>) : null}
              </ul>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-text">Recommendation</div>
              <div className="mt-2 text-sm text-muted">{analysisResult.report.recommendedActions.join('; ')}</div>
              <div className="mt-3">
                <div className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${analysisResult.report.applyRecommendation === 'apply_now' ? 'bg-good/15 text-good' : 'bg-warn/15 text-warn'}`}>
                  {analysisResult.report.applyRecommendation === 'apply_now' ? 'Apply now' : analysisResult.report.applyRecommendation === 'improve_first' ? 'Improve first' : 'Not a fit'}
                </div>
              </div>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-text">7-day action plan (preview)</div>
              <ol className="mt-2 list-decimal pl-5 text-sm text-muted">
                {analysisResult.actionPlan.slice(0,3).map((a) => (
                  <li key={`a-${a.day}`} className="mt-1"><div className="font-semibold text-text">Day {a.day}: {a.title}</div><div className="text-xs text-muted">{a.description}</div></li>
                ))}
              </ol>
            </div>

          </div>
        </div>
      )}
      {analysisResult && !analysisError && <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button type="button" onClick={onBack} className="rounded-xl border border-line px-4 py-3 text-sm font-semibold text-text hover:bg-raised">Back to opportunity</button>
        <button type="button" onClick={onNext} className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink hover:brightness-110">View full action plan</button>
      </div>}
    </section>
  );
}
