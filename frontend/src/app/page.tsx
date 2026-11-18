"use client";

import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import {
  BridgeApiError,
  analyzeRole,
  extractCvEvidence,
  extractLinkedInEvidence,
  fetchRoles,
  withApproval,
  type UploadInput,
  type UploadProgress,
} from "../lib/bridgeClient";
import type {
  AnalyzeResponse,
  CandidateProfile,
  EvidenceItem,
  RoleFamily,
  RoleSummary,
} from "../lib/contract";
import ClaimReview from "./components/bridge/ClaimReview";
import FixtureBanner from "./components/bridge/FixtureBanner";
import Landing from "./components/bridge/Landing";
import ReportView, { ReportSkeleton } from "./components/bridge/ReportView";
import RoleList, { RoleListSkeleton } from "./components/bridge/RoleList";
import SourceConnector from "./components/bridge/SourceConnector";
import Stepper from "./components/bridge/Stepper";

type Step = 0 | 1 | 2 | 3;

type RolesState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; roles: RoleSummary[] }
  | { status: "error"; message: string };

const ANALYZE_MESSAGES = [
  "Linking your approved evidence to this role's criteria…",
  "Checking every quote against your evidence…",
  "Computing confidence, eligibility, fit and readiness…",
];

function messageOf(error: unknown, fallback: string): string {
  return error instanceof BridgeApiError ? error.message : fallback;
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-6">
      <h1 id="step-heading" tabIndex={-1} className="text-2xl font-semibold tracking-tight text-white outline-none sm:text-3xl">
        {title}
      </h1>
      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">{subtitle}</p>
    </div>
  );
}

export default function Home() {
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState<Step>(0);
  const [maxStep, setMaxStep] = useState<Step>(0);

  // Step 1–2: evidence
  const [cvBusy, setCvBusy] = useState(false);
  const [cvProgress, setCvProgress] = useState<UploadProgress | null>(null);
  const [cvError, setCvError] = useState<string | null>(null);
  const [profileDraft, setProfileDraft] = useState<CandidateProfile | null>(null);
  const [cvItems, setCvItems] = useState<EvidenceItem[]>([]);
  const [droppedClaims, setDroppedClaims] = useState(0);
  const [linkedInItems, setLinkedInItems] = useState<EvidenceItem[]>([]);
  const [linkedInBusy, setLinkedInBusy] = useState(false);
  const [linkedInProgress, setLinkedInProgress] = useState<UploadProgress | null>(null);
  const [linkedInError, setLinkedInError] = useState<string | null>(null);
  const [target, setTarget] = useState<RoleFamily | null | undefined>(undefined);

  // Step 3: roles
  const [rolesState, setRolesState] = useState<RolesState>({ status: "idle" });
  const [fixtures, setFixtures] = useState(false);

  // Step 4: report
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeMessage, setAnalyzeMessage] = useState(0);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [report, setReport] = useState<AnalyzeResponse | null>(null);
  const [lastRole, setLastRole] = useState<RoleSummary | null>(null);

  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!started) return;
    window.scrollTo({ top: 0 });
    document.getElementById("step-heading")?.focus({ preventScroll: true });
  }, [step, started]);

  useEffect(() => {
    if (!analyzing) return;
    const id = setInterval(() => setAnalyzeMessage((m) => Math.min(m + 1, ANALYZE_MESSAGES.length - 1)), 2600);
    return () => clearInterval(id);
  }, [analyzing]);

  useEffect(() => () => controller.current?.abort(), []);

  const profile: CandidateProfile | null = profileDraft
    ? { ...profileDraft, targetRoleFamily: target ?? null }
    : null;
  const allEvidence = [...cvItems, ...linkedInItems];
  const approved = allEvidence.filter((item) => item.userApproved);

  function go(next: Step) {
    setStep(next);
    setMaxStep((m) => (next > m ? next : m));
  }

  async function submitCv(input: UploadInput) {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setCvBusy(true);
    setCvError(null);
    try {
      const result = await extractCvEvidence(input, setCvProgress, ctrl.signal);
      setProfileDraft(result.profileDraft);
      setCvItems(result.evidence);
      setDroppedClaims(result.droppedClaims);
      setLinkedInItems([]);
      setLinkedInError(null);
      setReport(null);
      setMaxStep(1);
      go(1);
    } catch (error) {
      if (ctrl.signal.aborted) return;
      setCvError(messageOf(error, "Your CV could not be processed. Please try again."));
    } finally {
      setCvBusy(false);
      setCvProgress(null);
    }
  }

  async function submitLinkedIn(file: File) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setLinkedInError("Use the PDF that LinkedIn's “Save to PDF” creates.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLinkedInError("This file is larger than 5 MB.");
      return;
    }
    setLinkedInBusy(true);
    setLinkedInError(null);
    try {
      const result = await extractLinkedInEvidence(file, cvItems, setLinkedInProgress);
      setLinkedInItems(result.evidence);
      setReport(null);
    } catch (error) {
      setLinkedInError(messageOf(error, "Your LinkedIn PDF could not be processed. Please try again."));
    } finally {
      setLinkedInBusy(false);
      setLinkedInProgress(null);
    }
  }

  function toggle(id: string, value: boolean) {
    setReport(null);
    setCvItems((items) => items.map((item) => (item.id === id ? withApproval(item, value) : item)));
    setLinkedInItems((items) => items.map((item) => (item.id === id ? withApproval(item, value) : item)));
  }

  function approveAll() {
    setReport(null);
    setCvItems((items) => items.map((item) => withApproval(item, true)));
    // Only LinkedIn items that back up a CV claim count as a second source; unmatched
    // ones are suggestions ("add this to your CV") and are not approved in bulk.
    setLinkedInItems((items) =>
      items.map((item) => ((item.matchesEvidenceIds ?? []).length > 0 ? withApproval(item, true) : item)),
    );
  }

  async function loadRoles() {
    setRolesState({ status: "loading" });
    try {
      const result = await fetchRoles();
      if (result.fixtures) setFixtures(true);
      setRolesState({ status: "ready", roles: result.roles });
    } catch (error) {
      setRolesState({ status: "error", message: messageOf(error, "Roles could not be loaded. Please try again.") });
    }
  }

  function goToRoles() {
    go(2);
    if (rolesState.status !== "ready") void loadRoles();
  }

  async function pickRole(role: RoleSummary) {
    if (!profile) return;
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setLastRole(role);
    setReport(null);
    setAnalyzeError(null);
    setAnalyzeMessage(0);
    setAnalyzing(true);
    go(3);
    try {
      const result = await analyzeRole({ roleId: role.roleId, profile, evidence: approved }, ctrl.signal);
      setReport(result);
    } catch (error) {
      if (ctrl.signal.aborted) return;
      setAnalyzeError(messageOf(error, "The report could not be prepared. Please try again."));
    } finally {
      if (controller.current === ctrl) setAnalyzing(false);
    }
  }

  function goToStep(index: number) {
    if (index > maxStep) return;
    if (index === 2) goToRoles();
    else setStep(index as Step);
  }

  return (
    <div
      className="flex min-h-screen flex-col bg-ink"
      style={{ "--banner-h": fixtures && started ? "37px" : "0px" } as CSSProperties}
    >
      {fixtures && started && <FixtureBanner />}

      {!started ? (
        <>
          <header className="mx-auto flex w-full max-w-6xl items-center px-4 pt-6 sm:px-6">
            <span className="text-lg font-semibold tracking-tight text-white">BRIDGE</span>
          </header>
          <main className="flex flex-1 items-center">
            <Landing onStart={() => setStarted(true)} />
          </main>
        </>
      ) : (
        <>
          <header className="border-b border-line">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-baseline gap-3">
                <span className="text-lg font-semibold tracking-tight text-white">BRIDGE</span>
                <span className="hidden text-sm text-slate-500 md:inline">Evidence-backed readiness for tech roles</span>
              </div>
              <Stepper current={step} onGo={goToStep} />
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
            {step === 0 && (
              <div className="animate-rise mx-auto max-w-3xl">
                <StepHeading
                  title="Start with your CV"
                  subtitle="BRIDGE reads it and proposes claims, each with the exact quote it came from. You approve what is accurate."
                />
                <div className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
                  <SourceConnector busy={cvBusy} progress={cvProgress} error={cvError} onSubmit={submitCv} />
                </div>
              </div>
            )}

            {step === 1 && profile && (
              <div className="animate-rise mx-auto max-w-3xl">
                <StepHeading
                  title="Review your evidence"
                  subtitle="Everything from your CV starts as Claimed: only you say it so far. Approve accurate claims, add a second source, and choose where you want to go."
                />
                <ClaimReview
                  profile={profile}
                  cvItems={cvItems}
                  linkedInItems={linkedInItems}
                  droppedClaims={droppedClaims}
                  targetRoleFamily={target}
                  linkedInBusy={linkedInBusy}
                  linkedInProgress={linkedInProgress}
                  linkedInError={linkedInError}
                  onToggle={toggle}
                  onApproveAll={approveAll}
                  onLinkedInFile={submitLinkedIn}
                  onTargetChange={setTarget}
                />
                <div className="sticky bottom-0 z-20 -mx-4 mt-10 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" onClick={() => setStep(0)} className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
                      <ArrowLeft aria-hidden className="h-4 w-4" /> New CV
                    </button>
                    <div className="flex items-center gap-3">
                      <span className="hidden text-xs text-slate-400 sm:inline">
                        {approved.length === 0 ? "Approve at least one claim" : target === undefined ? "Choose a target, or “Not sure yet”" : `${approved.length} approved`}
                      </span>
                      <button
                        type="button"
                        onClick={goToRoles}
                        disabled={approved.length === 0 || target === undefined}
                        className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                      >
                        Find roles <ArrowRight aria-hidden className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-400 sm:hidden">
                    {approved.length === 0 ? "Approve at least one claim to continue." : target === undefined ? "Choose a target role family, or “Not sure yet”." : `${approved.length} approved.`}
                  </p>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="animate-rise">
                <StepHeading
                  title="Choose a role"
                  subtitle="Tech internships and entry-level roles. Each shows when a person last checked it against the official source."
                />
                {rolesState.status === "loading" && <RoleListSkeleton />}
                {rolesState.status === "error" && (
                  <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-400/30 bg-rose-400/10 p-5 text-sm text-rose-200">
                    {rolesState.message}
                    <button type="button" onClick={loadRoles} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300/40 px-3 py-1.5 text-xs font-semibold hover:bg-rose-300/10">
                      <RotateCcw aria-hidden className="h-3.5 w-3.5" /> Try again
                    </button>
                  </div>
                )}
                {rolesState.status === "ready" && <RoleList roles={rolesState.roles} onPick={pickRole} />}
              </div>
            )}

            {step === 3 && (
              <div className="animate-rise">
                <button type="button" onClick={goToRoles} className="mb-5 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
                  <ArrowLeft aria-hidden className="h-4 w-4" /> All roles
                </button>
                <h1 id="step-heading" tabIndex={-1} className="sr-only">Readiness report</h1>
                {analyzing && <ReportSkeleton message={ANALYZE_MESSAGES[analyzeMessage]} />}
                {!analyzing && analyzeError && (
                  <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-400/30 bg-rose-400/10 p-5 text-sm text-rose-200">
                    {analyzeError}
                    {lastRole && (
                      <button type="button" onClick={() => pickRole(lastRole)} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300/40 px-3 py-1.5 text-xs font-semibold hover:bg-rose-300/10">
                        <RotateCcw aria-hidden className="h-3.5 w-3.5" /> Try again
                      </button>
                    )}
                  </div>
                )}
                {!analyzing && !analyzeError && !report && (
                  <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-slate-300">Your evidence changed. Choose a role to see an updated report.</p>
                )}
                {!analyzing && report && profile && <ReportView report={report} profile={profile} evidence={approved} />}
              </div>
            )}
          </main>
        </>
      )}
    </div>
  );
}
