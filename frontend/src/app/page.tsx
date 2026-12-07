"use client";

import { ArrowLeft, ArrowRight, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";

import {
  BridgeApiError,
  analyzeRole,
  extractCvEvidence,
  extractLinkedInEvidence,
  withApproval,
  type UploadInput,
  type UploadProgress,
} from "../lib/bridgeClient";
import { listRoles, type ApiError } from "../lib/api/client";
import {
  APPROVED_EVIDENCE_EVENT,
  approvedEvidenceSnapshot,
  parseApprovedEvidence,
  readApprovedEvidence,
  subscribeApprovedEvidence,
} from "../lib/approvedEvidence";
import { clearFlow, mergeApproved, readFlow, useFlow, writeFlow, type FlowUpdate } from "../lib/flowStore";
import type {
  AnalyzeResponse,
  CandidateProfile,
  EvidenceItem,
  RoleFamily,
} from "../lib/contract";
import { ApiErrorNote, fill, type ApiRole } from "./components/bridge/flow";
import FlowLinks from "./components/bridge/FlowLinks";
import type { CurrentAnalysis } from "./components/bridge/RoleLenses";
import { READINESS_DISCLAIMER } from "./components/bridge/system";
import Logo from "./components/brand/Logo";
import ThemeToggle from "./components/brand/ThemeToggle";
import LanguageToggle from "./components/brand/LanguageToggle";
import AccountButton from "./components/auth/AccountButton";
import T from "./components/brand/T";
import { useT } from "./components/brand/i18n";

// Defer route-step UI so the initial (landing) home bundle stays small.
const Landing = dynamic(() => import("./components/bridge/Landing"));
const ClaimReview = dynamic(() => import("./components/bridge/ClaimReview"));
const FixtureBanner = dynamic(() => import("./components/bridge/FixtureBanner"));
const SourceConnector = dynamic(() => import("./components/bridge/SourceConnector"));
const Stepper = dynamic(() => import("./components/bridge/Stepper"));
const RoleList = dynamic(() => import("./components/bridge/RoleList"));
const ReportView = dynamic(() => import("./components/bridge/ReportView"));
const GithubSources = dynamic(() => import("./components/bridge/GithubSources"));
const MissingFromCv = dynamic(() => import("./components/bridge/MissingFromCv"));
const RoleLenses = dynamic(() => import("./components/bridge/RoleLenses"));
const DecodePanel = dynamic(() => import("./components/bridge/DecodePanel"));
const ApprovedElsewhere = dynamic(() => import("./components/bridge/ApprovedElsewhere"));

function RoleListSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-40 animate-pulse rounded-2xl border border-line bg-raised" />
      ))}
    </div>
  );
}

function ReportSkeleton({ message }: { message: string }) {
  return (
    <div aria-busy="true" aria-live="polite" className="mx-auto max-w-3xl space-y-4">
      <p className="text-sm text-muted">{message}</p>
      <div className="h-28 animate-pulse rounded-2xl border border-line bg-raised" />
      <div className="h-44 animate-pulse rounded-2xl border border-line bg-raised" />
      <div className="h-36 animate-pulse rounded-2xl border border-line bg-raised" />
    </div>
  );
}

type Step = 0 | 1 | 2 | 3;

/** Evidence-step sections /proof can deep-link to (`/?resume=1&step=evidence&source=…`). */
type EvidenceSection = "linkedin" | "github";
const SECTION_IDS: Record<EvidenceSection, string> = { linkedin: "evidence-linkedin", github: "evidence-github" };

/** What a `/?resume=1` URL asks for, read once from window.location. */
function resumeRequest(): { resume: boolean; evidence: boolean; section: EvidenceSection | null } {
  const params = new URLSearchParams(window.location.search);
  const source = params.get("source");
  return {
    resume: params.get("resume") === "1",
    evidence: params.get("step") === "evidence",
    section: source === "linkedin" || source === "github" ? source : null,
  };
}

type PickOptions = {
  evidence?: EvidenceItem[];
  /** Used when the profile state is not set yet (a resume in the same tick). */
  profile?: CandidateProfile;
  /** Keep the current report until the new one arrives (a role pre-picked on /path). */
  keepReport?: boolean;
  onDone?: () => void;
};

type RolesState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; roles: ApiRole[] }
  | { status: "error"; error: ApiError };

const ANALYZE_MESSAGES = [
  "Linking your approved evidence to this role's criteria…",
  "Checking every quote against your evidence…",
  "Computing confidence, eligibility, fit and readiness…",
];

/** Debounce for saving the flow snapshot (lib/flowStore.ts). */
const FLOW_SAVE_MS = 400;

function messageOf(error: unknown, fallback: string): string {
  return error instanceof BridgeApiError ? error.message : fallback;
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-6">
      <h1 id="step-heading" tabIndex={-1} className="text-2xl font-semibold tracking-tight text-text outline-none sm:text-3xl">
        <T>{title}</T>
      </h1>
      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted sm:text-base"><T>{subtitle}</T></p>
    </div>
  );
}

export default function Home() {
  const t = useT();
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
  const [githubItems, setGithubItems] = useState<EvidenceItem[]>([]);

  // Step 3: roles
  const [rolesState, setRolesState] = useState<RolesState>({ status: "idle" });
  const [fixtures, setFixtures] = useState(false);
  const [targetRoleId, setTargetRoleId] = useState<string | null>(null);

  // Step 4: report
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeMessage, setAnalyzeMessage] = useState(0);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [report, setReport] = useState<AnalyzeResponse | null>(null);
  const [lastRole, setLastRole] = useState<ApiRole | null>(null);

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

  // Restore the flow saved in this tab (lib/flowStore.ts) only on /?resume=1 (the landing's
  // "Continue where you left off" and the links back from /proof and /path): the evidence
  // step, or the report when one was open. A plain visit to / shows the landing.
  // `&step=evidence` (with `&source=linkedin|github`) opens the evidence step at that
  // section; a `pendingRoleId` written by /path is analysed, then cleared.
  const flowRestored = useRef(false);
  const savedFlow = useFlow();
  const [focusSection, setFocusSection] = useState<EvidenceSection | null>(null);
  function restoreFlow(request: { evidence: boolean; section: EvidenceSection | null } = { evidence: false, section: null }) {
    const saved = readFlow();
    if (!saved?.profile || saved.evidence.length === 0) return;
    const bySource = (type: string) => saved.evidence.filter((item) => item.sourceType === type);
    setProfileDraft(saved.profile);
    setTarget(saved.targetFamily);
    setCvItems(saved.evidence.filter((item) => item.sourceType !== "linkedin_pdf" && item.sourceType !== "github"));
    setLinkedInItems(bySource("linkedin_pdf"));
    setGithubItems(bySource("github"));
    const analysis = saved.analysis;
    const restoredReport = analysis && "role" in analysis && analysis.role.roleId === saved.roleId ? analysis : null;
    setStarted(true);
    if (restoredReport) {
      setReport(restoredReport);
      setLastRole(restoredReport.role as unknown as ApiRole);
    }
    setMaxStep(restoredReport ? 3 : 1);
    const pending = request.evidence ? undefined : saved.pendingRoleId;
    if (pending) {
      setStep(3);
      void analysePending(pending, saved.profile, saved.targetFamily, saved.evidence, restoredReport !== null);
    } else if (restoredReport && !request.evidence) {
      setStep(3);
    } else {
      setStep(1);
      setFocusSection(request.section);
    }
  }

  /** Analyses a role picked on /path, keeping the restored report until the new one arrives. */
  async function analysePending(
    roleId: string,
    savedProfile: CandidateProfile,
    savedTarget: RoleFamily | null | undefined,
    evidence: EvidenceItem[],
    hasReport: boolean,
  ) {
    const clearPending = () => writeFlow({ pendingRoleId: undefined });
    setAnalyzing(true);
    setAnalyzeMessage(0);
    const roles = await loadRoles();
    const role = roles?.find((r) => r.roleId === roleId);
    if (!role) {
      // Unknown role (or the list failed): drop the request and show what was restored.
      clearPending();
      setAnalyzing(false);
      if (!hasReport) setStep(roles ? 2 : 1);
      return;
    }
    const flowIdsNow = new Set(evidence.map((item) => item.id));
    const merged = mergeApproved(
      evidence.filter((item) => item.userApproved),
      flowIdsNow,
      readApprovedEvidence() as unknown as EvidenceItem[],
    );
    await pickRole(role, {
      evidence: merged,
      profile: { ...savedProfile, targetRoleFamily: savedTarget ?? null },
      keepReport: true,
      onDone: clearPending,
    });
  }

  useEffect(() => {
    flowRestored.current = true;
    const request = resumeRequest();
    if (!request.resume) return;
    // One-time restore from sessionStorage after hydration. The URL is then replaced with /
    // (the native History API, which Next.js integrates into its router), so a reload does
    // not re-run a pending action.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from sessionStorage after hydration
    restoreFlow(request);
    window.history.replaceState(null, "", "/");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on the first client render
  }, []);

  // Scroll to and focus the evidence section a /proof deep link asked for. The step's
  // panels load lazily, so it waits (briefly) for the section to appear.
  useEffect(() => {
    if (!focusSection || step !== 1) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = () => {
      const section = document.getElementById(SECTION_IDS[focusSection]);
      if (section) {
        section.scrollIntoView({ block: "start" });
        section.querySelector<HTMLElement>("input:not([disabled]), button:not([disabled])")?.focus({ preventScroll: true });
        setFocusSection(null);
        return;
      }
      if (++tries < 40) timer = setTimeout(attempt, 100);
    };
    timer = setTimeout(attempt, 0);
    return () => clearTimeout(timer);
  }, [focusSection, step]);

  // Save the flow snapshot when its pieces change (debounced; flushed on unmount so a
  // click to /proof right after a change still carries it). Not on step 0 ("New CV").
  const pendingFlow = useRef<FlowUpdate | null>(null);
  const flowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!flowRestored.current || !profileDraft || step === 0) return;
    pendingFlow.current = {
      profile: { ...profileDraft, targetRoleFamily: target ?? null },
      targetFamily: target,
      evidence: [...cvItems, ...linkedInItems, ...githubItems],
      links: report?.links ?? [],
      // The report's own role while one is shown (a /path pick keeps it until the new one arrives).
      roleId: report?.role.roleId ?? lastRole?.roleId ?? null,
      analysis: report,
    };
    flowTimer.current = setTimeout(() => {
      if (pendingFlow.current) writeFlow(pendingFlow.current);
      pendingFlow.current = null;
    }, FLOW_SAVE_MS);
    return () => {
      if (flowTimer.current) clearTimeout(flowTimer.current);
    };
  }, [profileDraft, target, cvItems, linkedInItems, githubItems, report, lastRole, step]);
  useEffect(() => () => {
    if (pendingFlow.current) writeFlow(pendingFlow.current);
  }, []);

  function newCv() {
    if (flowTimer.current) clearTimeout(flowTimer.current);
    pendingFlow.current = null;
    clearFlow();
    setStep(0);
  }

  // When approvals change elsewhere (an interview answer or review approved or switched off),
  // the open report is re-run with the new evidence so it links and scores it.
  const reanalyse = useRef<() => void>(() => {});
  useEffect(() => {
    reanalyse.current = () => {
      if (step === 3 && lastRole && profile) {
        const flowApproved = allEvidence.filter((item) => item.userApproved);
        const stored = readApprovedEvidence() as unknown as EvidenceItem[];
        void pickRole(lastRole, { evidence: mergeApproved(flowApproved, flowIds, stored) });
      } else {
        setReport(null);
      }
    };
  });
  useEffect(() => {
    const listener = () => reanalyse.current();
    window.addEventListener(APPROVED_EVIDENCE_EVENT, listener);
    return () => window.removeEventListener(APPROVED_EVIDENCE_EVENT, listener);
  }, []);

  const profile: CandidateProfile | null = profileDraft
    ? { ...profileDraft, targetRoleFamily: target ?? null }
    : null;
  // Memoised so the evidence panels only re-check when items or approvals change.
  const allEvidence = useMemo(() => [...cvItems, ...linkedInItems, ...githubItems], [cvItems, linkedInItems, githubItems]);
  // Evidence approved outside this flow (lib/approvedEvidence.ts, sessionStorage): interview
  // answers and reviewed projects. Merged in by id, so the report, what-if, progression,
  // save and badges all send it. The stored JSON string is the stable snapshot.
  const storedRaw = useSyncExternalStore(subscribeApprovedEvidence, approvedEvidenceSnapshot, () => "[]");
  const storedApproved = useMemo(
    () => parseApprovedEvidence(storedRaw) as unknown as EvidenceItem[],
    [storedRaw],
  );
  const flowIds = useMemo(() => new Set(allEvidence.map((item) => item.id)), [allEvidence]);
  const elsewhere = useMemo(() => storedApproved.filter((item) => !flowIds.has(item.id)), [storedApproved, flowIds]);
  const approved = useMemo(
    () => mergeApproved(allEvidence.filter((item) => item.userApproved), flowIds, storedApproved),
    [allEvidence, flowIds, storedApproved],
  );
  // The report's signed links and the evidence they were made from: the base for both lenses.
  const currentAnalysis = useMemo<CurrentAnalysis | null>(
    () => (report ? { roleId: report.role.roleId, evidence: approved, links: report.links } : null),
    [report, approved],
  );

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
    setGithubItems((items) => items.map((item) => (item.id === id ? withApproval(item, value) : item)));
  }

  /** New GitHub items replace earlier ones from the same profile or repository. */
  function addGithubItems(items: EvidenceItem[]) {
    if (items.length === 0) return;
    setReport(null);
    const refs = new Set(items.map((item) => item.sourceRef));
    const ids = new Set(items.map((item) => item.id));
    setGithubItems((existing) => [...existing.filter((item) => !refs.has(item.sourceRef) && !ids.has(item.id)), ...items]);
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

  /** Loads the role list; returns it, or null on error. */
  async function loadRoles(): Promise<ApiRole[] | null> {
    setRolesState({ status: "loading" });
    const result = await listRoles();
    if (result.error) {
      setRolesState({ status: "error", error: result.error });
      return null;
    }
    if (result.data.fixtures) setFixtures(true);
    setRolesState({ status: "ready", roles: result.data.roles });
    return result.data.roles;
  }

  function goToRoles() {
    go(2);
    if (rolesState.status !== "ready") void loadRoles();
  }

  function pickRoleById(roleId: string) {
    const role = rolesState.status === "ready" ? rolesState.roles.find((r) => r.roleId === roleId) : undefined;
    if (role) void pickRole(role);
  }

  async function pickRole(role: ApiRole, options: PickOptions = {}) {
    const forProfile = options.profile ?? profile;
    if (!forProfile) return;
    const evidence = options.evidence ?? approved;
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setLastRole(role);
    if (!options.keepReport) setReport(null);
    setAnalyzeError(null);
    setAnalyzeMessage(0);
    setAnalyzing(true);
    go(3);
    try {
      const result = await analyzeRole({ roleId: role.roleId, profile: forProfile, evidence }, ctrl.signal);
      setReport(result);
    } catch (error) {
      if (ctrl.signal.aborted) return;
      setAnalyzeError(messageOf(error, "The report could not be prepared. Please try again."));
    } finally {
      if (controller.current === ctrl) setAnalyzing(false);
      if (!ctrl.signal.aborted) options.onDone?.();
    }
  }

  function goToStep(index: number) {
    if (index > maxStep) return;
    if (index === 2) goToRoles();
    else setStep(index as Step);
  }

  return (
    <div
      id="top"
      className="flex min-h-[100dvh] flex-col bg-ink"
      style={{ "--banner-h": fixtures && started ? "37px" : "0px" } as CSSProperties}
    >
      <a
        href="#main-content"
        className="skip-link fixed left-3 z-[60] rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-accent-ink shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <T>Skip to main content</T>
      </a>
      {fixtures && started && <FixtureBanner />}

      {!started ? (
        <>
          {/* Wraps instead of overflowing: in Arabic at 390 px the controls move under the logo. */}
          <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
            <Logo size={22} />
            <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
              <a
                href="/yep"
                className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-muted transition-colors hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                YEP
              </a>
              <AccountButton />
              <LanguageToggle />
              <ThemeToggle />
            </div>
          </header>
          {savedFlow.flow?.profile && savedFlow.hasEvidence && (
            <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
              <Link
                href="/?resume=1"
                onClick={(event) => {
                  // Restores in place (the URL stays /); the href still works for a new tab.
                  event.preventDefault();
                  restoreFlow();
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-text transition-colors hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <T>Continue where you left off</T> <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
            </div>
          )}
          <main id="main-content" tabIndex={-1} className="flex flex-1 items-center">
            <Landing onStart={() => setStarted(true)} />
          </main>
        </>
      ) : (
        <>
          <header className="border-b border-line">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Logo size={20} />
                  <span className="hidden text-sm text-muted md:inline"><T>Find the right opportunity. Prove you&apos;re ready.</T></span>
                </div>
                <div className="ms-auto flex items-center gap-1.5 sm:gap-2 lg:hidden">
                  <AccountButton />
                  <LanguageToggle />
                  <ThemeToggle />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Stepper current={step} onGo={goToStep} />
                <FlowLinks />
                <div className="hidden items-center gap-2 lg:flex">
                  <AccountButton />
                  <LanguageToggle />
                  <ThemeToggle />
                </div>
              </div>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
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
                <div className="mt-8 space-y-6">
                  <GithubSources items={githubItems} onItems={addGithubItems} onToggle={toggle} />
                  <ApprovedElsewhere items={elsewhere} />
                  <MissingFromCv evidence={allEvidence} />
                </div>
                <div className="sticky bottom-0 z-20 -mx-4 mt-10 border-t border-line bg-ink/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" onClick={newCv} className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                      <ArrowLeft aria-hidden className="h-4 w-4" /> <T>New CV</T>
                    </button>
                    <div className="flex items-center gap-3">
                      <span className="hidden text-xs text-muted sm:inline">
                        {approved.length === 0 ? <T>Approve at least one claim</T> : target === undefined ? <T>Choose a target, or “Not sure yet”</T> : fill(t("{count} approved"), { count: approved.length })}
                      </span>
                      <button
                        type="button"
                        onClick={goToRoles}
                        disabled={approved.length === 0 || target === undefined}
                        className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-ink transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted"
                      >
                        <T>Find roles</T> <ArrowRight aria-hidden className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted sm:hidden">
                    {approved.length === 0 ? <T>Approve at least one claim to continue.</T> : target === undefined ? <T>Choose a target role family, or “Not sure yet”.</T> : fill(t("{count} approved."), { count: approved.length })}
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
                {rolesState.status === "error" && <ApiErrorNote error={rolesState.error} onRetry={loadRoles} />}
                {rolesState.status === "ready" && (
                  <div className="space-y-10">
                    <RoleLenses
                      roles={rolesState.roles}
                      current={currentAnalysis}
                      targetRoleId={targetRoleId}
                      onTargetChange={setTargetRoleId}
                      onPick={(role) => void pickRole(role)}
                    />
                    <DecodePanel />
                    <section aria-labelledby="all-roles-heading">
                      <h2 id="all-roles-heading" className="text-xl font-semibold text-text"><T>All checked roles</T></h2>
                      <p className="mb-4 mt-1 text-sm text-muted"><T>Every role BRIDGE lists, as returned, with its check status and date.</T></p>
                      <RoleList roles={rolesState.roles} onPick={(role) => void pickRole(role)} />
                    </section>
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="animate-rise">
                <button type="button" onClick={goToRoles} className="mb-5 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-muted hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <ArrowLeft aria-hidden className="h-4 w-4" /> <T>All roles</T>
                </button>
                <h1 id="step-heading" tabIndex={-1} className="sr-only"><T>Readiness report</T></h1>
                {analyzing && <ReportSkeleton message={ANALYZE_MESSAGES[analyzeMessage]} />}
                {!analyzing && analyzeError && (
                  <div dir="auto" role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-warn/30 bg-warn/10 p-5 text-sm text-warn">
                    <span className="break-words">{analyzeError}</span>
                    {lastRole && (
                      <button type="button" onClick={() => pickRole(lastRole)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-warn/40 px-3 py-1.5 text-xs font-semibold hover:bg-warn/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                        <RotateCcw aria-hidden className="h-3.5 w-3.5" /> <T>Try again</T>
                      </button>
                    )}
                  </div>
                )}
                {!analyzing && !analyzeError && !report && (
                  <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted"><T>Your evidence changed. Choose a role to see an updated report.</T></p>
                )}
                {!analyzing && !analyzeError && report && profile && <ReportView report={report} profile={profile} evidence={approved} targetRoleId={targetRoleId} onOpenRole={pickRoleById} onRecheck={() => pickRole(lastRole ?? (report.role as unknown as ApiRole), { keepReport: true })} />}
              </div>
            )}
          </main>
          <footer className="mx-auto w-full max-w-6xl px-4 pb-6 text-xs leading-relaxed text-muted sm:px-6">
            <T>{READINESS_DISCLAIMER}</T>
          </footer>
        </>
      )}
    </div>
  );
}
