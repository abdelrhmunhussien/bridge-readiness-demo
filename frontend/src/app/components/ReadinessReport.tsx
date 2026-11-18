"use client";

import React from "react";
import Link from "next/link";
import { AnalyzeReadinessResponse } from "../../lib/api";

function cardClassName() {
  return "rounded-2xl border border-[#00F5FF]/20 bg-[#0A1436]/70 p-5 backdrop-blur";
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
    <section className="mt-8 rounded-3xl border border-[#00F5FF]/25 bg-[#071233]/90 p-6 md:p-8">
      <div className="mb-4">
        <p className="text-xs uppercase tracking-[0.14em] text-[#7DF9FF]">Step 4</p>
        <h2 id="step-heading" tabIndex={-1} className="mt-2 text-2xl font-semibold text-white md:text-3xl">Readiness report</h2>
        <p className="mt-2 text-sm text-[#CFE6F3]">Summary of your readiness and recommended actions.</p>
      </div>

      {analysisError ? (
        <div className="rounded-lg border border-red-400 bg-[#2a0f14] p-4 text-sm text-red-200">Error: {analysisError}</div>
      ) : !analysisResult ? (
        <div className={cardClassName()}>
          <p className="text-sm text-[#CFE6F3]">No analysis available yet. Click Analyze readiness in the Opportunity step to run the demo analysis.</p>
          <div className="mt-4 flex gap-3">
            <button className="rounded-lg border border-[#00F5FF]/25 bg-[#081129] px-4 py-2 text-sm font-semibold text-[#CFE6F3]" onClick={onBack}>Back to opportunity</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          <div className="col-span-1 rounded-2xl border border-[#00F5FF]/20 bg-[#081129] p-6 text-center">
            <div className="text-xs text-[#9BB7C9]">Readiness score</div>
            <div className="mt-3 text-6xl font-bold text-white">{analysisResult.report.score}</div>
            <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#00F5FF]/10 px-3 py-1 text-sm font-semibold text-[#9FFBFF]">{analysisResult.report.fitLevel.toUpperCase()}</div>
            <div className="mt-3 text-xs text-[#CFE6F3]">{analysisResult.report.summary}</div>
          </div>

          <div className="md:col-span-2 space-y-4">
            <div className={cardClassName()}>
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-white">Score breakdown</div>
              </div>
              <div className="mt-3 grid gap-2">
                <div className="flex items-center justify-between text-sm text-[#CFE6F3]"><div>Documents</div><div>{analysisResult.scoreBreakdown.documentReadiness}</div></div>
                <div className="flex items-center justify-between text-sm text-[#CFE6F3]"><div>Skills match</div><div>{analysisResult.scoreBreakdown.skillsMatch}</div></div>
                <div className="flex items-center justify-between text-sm text-[#CFE6F3]"><div>Experience</div><div>{analysisResult.scoreBreakdown.experienceRelevance}</div></div>
                <div className="flex items-center justify-between text-sm text-[#CFE6F3]"><div>Eligibility</div><div>{analysisResult.scoreBreakdown.eligibilityMatch}</div></div>
                <div className="flex items-center justify-between text-sm text-[#CFE6F3]"><div>Communication</div><div>{analysisResult.scoreBreakdown.communicationReadiness}</div></div>
                <div className="border-t border-[#00F5FF]/10 pt-2 text-sm text-white flex items-center justify-between"><div>Total</div><div>{analysisResult.scoreBreakdown.total}</div></div>
              </div>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-white">Strengths</div>
              <ul className="mt-2 list-disc pl-5 text-sm text-[#CFE6F3]">{analysisResult.report.strengths.length ? analysisResult.report.strengths.map((s, i) => <li key={i}>{s}</li>) : <li>None detected</li>}</ul>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-white">Gaps & missing documents</div>
              <ul className="mt-2 list-disc pl-5 text-sm text-[#CFE6F3]">
                {analysisResult.report.gaps.map((g, i) => <li key={`g-${i}`}>{g}</li>)}
                {analysisResult.report.missingDocuments.length ? analysisResult.report.missingDocuments.map((d, i) => <li key={`m-${i}`}>Missing: {d}</li>) : null}
              </ul>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-white">Recommendation</div>
              <div className="mt-2 text-sm text-[#CFE6F3]">{analysisResult.report.recommendedActions.join('; ')}</div>
              <div className="mt-3">
                <div className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${analysisResult.report.applyRecommendation === 'apply_now' ? 'bg-green-600 text-white' : analysisResult.report.applyRecommendation === 'improve_first' ? 'bg-yellow-600 text-black' : 'bg-red-600 text-white'}`}>
                  {analysisResult.report.applyRecommendation === 'apply_now' ? 'Apply now' : analysisResult.report.applyRecommendation === 'improve_first' ? 'Improve first' : 'Not a fit'}
                </div>
              </div>
            </div>

            <div className={cardClassName()}>
              <div className="text-sm font-semibold text-white">7-day action plan (preview)</div>
              <ol className="mt-2 list-decimal pl-5 text-sm text-[#CFE6F3]">
                {analysisResult.actionPlan.slice(0,3).map((a) => (
                  <li key={`a-${a.day}`} className="mt-1"><div className="font-semibold text-white">Day {a.day}: {a.title}</div><div className="text-xs text-[#9BB7C9]">{a.description}</div></li>
                ))}
              </ol>
            </div>

          </div>
        </div>
      )}
      {analysisResult && !analysisError && (
        <div className="mt-6 rounded-2xl border border-[#00F5FF]/30 bg-[#00F5FF]/5 p-5">
          <p className="text-sm font-semibold text-white">
            Communication is the self-declared part
          </p>
          <p className="mt-1 text-xs leading-5 text-[#CFE6F3]">
            Practise one panel question on camera. You get a content band with the
            exact quote behind it, plus measured delivery — and the evidence line
            can come back to this readiness view.
          </p>
          <Link
            href="/interview"
            className="mt-3 inline-flex rounded-xl bg-[#00F5FF] px-5 py-2.5 text-sm font-semibold text-[#031023] transition hover:bg-[#6AFCFF]"
          >
            Practice the interview →
          </Link>
        </div>
      )}
      {analysisResult && !analysisError && <div className="mt-6 flex flex-wrap justify-between gap-3">
        <button type="button" onClick={onBack} className="rounded-xl border border-[#00F5FF]/30 px-4 py-3 text-sm font-semibold text-[#CFE6F3] hover:bg-[#00F5FF]/10">Back to opportunity</button>
        <button type="button" onClick={onNext} className="rounded-xl bg-[#00F5FF] px-5 py-3 text-sm font-semibold text-[#031023] hover:bg-[#6AFCFF]">View full action plan</button>
      </div>}
    </section>
  );
}
