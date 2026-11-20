"use client";

import { LazyMotion, m } from "motion/react";
import { ArrowRight, ArrowUpRight, Check, Quote } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { READINESS_DISCLAIMER, TRUST_META, TONE_TEXT, cx } from "./system";
import { TRUST_ORDER } from "../../../lib/contract";
import { listRoles } from "../../../lib/api/client";
import BridgeSceneBoundary from "./BridgeSceneBoundary";
import Logo from "../brand/Logo";
import T from "../brand/T";
import { useT } from "../brand/i18n";
import BridgeTopoBg from "../landing/BridgeTopoBg";
import BridgeMarquee from "../landing/BridgeMarquee";
import BridgeHeroPoster from "../landing/BridgeHeroPoster";
import BridgeIntroLoader from "../landing/BridgeIntroLoader";
import HeroDecodeTitle from "../landing/HeroDecodeTitle";
import BlockWipeReveal from "../landing/BlockWipeReveal";
import BridgeScrollSignature from "../landing/BridgeScrollSignature";
import BridgeBadgeSeal from "../landing/BridgeBadgeSeal";
import NextRoleSpan from "../landing/NextRoleSpan";
import StickyReadinessRing from "../landing/StickyReadinessRing";
import { RealEmployers, RoleCountChip, type RolesState } from "../landing/RealRoles";
import LandingMentors from "../landing/LandingMentors";
import { TRUST_SWATCH } from "../landing/shared";
import useReducedMotionSafe from "../landing/useReducedMotionSafe";

const loadMotionFeatures = () => import("./motionFeatures").then((module) => module.default);

// three.js lives only in this chunk: loaded after first paint, on capable desktops only.
const LazyBridgeScene = dynamic(() => import("./BridgeScene"), {
  ssr: false,
  loading: () => null,
});

const SECONDARY_LINK =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-5 py-3 text-sm font-semibold text-text transition-colors hover:border-accent hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

function hasWebGL() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

function PrimaryCta({ onStart }: { onStart: () => void }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className="group inline-flex min-h-12 shrink-0 items-center justify-center gap-3 whitespace-nowrap rounded-xl bg-accent px-6 py-3.5 text-base font-semibold text-accent-ink shadow-sm transition-[transform,filter] hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
    >
      <T>Check my readiness</T>
      <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}

function SecondaryLinks() {
  return (
    <>
      <Link href="/proof" className={SECONDARY_LINK}>
        <T>Your proof</T>
      </Link>
      <Link href="/path" className={SECONDARY_LINK}>
        <T>Your path</T>
      </Link>
    </>
  );
}

function SceneFrame({ scene, sceneReady }: { scene: ReactNode; sceneReady: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-[1.75rem] border border-line bg-surface p-4 shadow-[0_24px_70px_-38px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] sm:p-6">
      <div className="relative flex items-center justify-between gap-3 px-1 pb-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted"><T>Evidence becomes a clearer path</T></span>
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px] font-medium text-muted"><T>Illustration</T></span>
      </div>
      <div className="relative">
        <div className={`transition-opacity duration-500 ${sceneReady ? "pointer-events-none opacity-0" : "opacity-100"}`} aria-hidden={sceneReady}>
          <BridgeHeroPoster />
        </div>
        <div className={`absolute inset-0 transition-opacity duration-500 ${sceneReady ? "opacity-100" : "pointer-events-none opacity-0"}`} aria-hidden="true">
          {scene}
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3 text-[11px] text-muted">
        {TRUST_ORDER.map((level) => (
          <li key={level} className="flex items-center gap-2">
            <span aria-hidden className={cx("h-2.5 w-2.5 rounded-sm", TRUST_SWATCH[level])} />
            <T>{TRUST_META[level].label}</T>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Beat({ id, index, eyebrow, title, body, children, tinted = false }: {
  id: string;
  index: number;
  eyebrow: string;
  title: string;
  body: string;
  children: ReactNode;
  tinted?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cx("scroll-mt-6", tinted && "border-y border-line bg-surface/55")}>
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <BlockWipeReveal className="mb-10 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
            <span className="tabular-nums">0{index}</span> · <T>{eyebrow}</T>
          </p>
          <h2 id={`${id}-title`} className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-text sm:text-4xl"><T>{title}</T></h2>
          <p className="mt-4 text-sm leading-7 text-muted sm:text-base"><T>{body}</T></p>
        </BlockWipeReveal>
        {children}
      </div>
    </section>
  );
}

function IllustratedWhatIf({ reduceMotion }: { reduceMotion: boolean }) {
  const t = useT();
  return (
    <div className="relative mx-auto flex min-h-72 w-full max-w-sm items-center justify-center rounded-[1.75rem] border border-line bg-raised p-8">
      <div className="absolute start-5 top-5 rounded-full border border-line bg-surface px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        <T>Illustration</T>
      </div>
      <svg viewBox="0 0 240 240" role="img" aria-label={t("Illustration of readiness changing as evidence is strengthened")} className="h-52 w-52 overflow-visible">
        <circle cx="120" cy="120" r="78" fill="none" stroke="var(--color-line)" strokeWidth="9" />
        <m.circle
          cx="120"
          cy="120"
          r="78"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="9"
          strokeLinecap="round"
          transform="rotate(-90 120 120)"
          initial={{ pathLength: 0.38 }}
          animate={reduceMotion ? { pathLength: 0.38 } : { pathLength: [0.38, 0.72] }}
          transition={{ duration: 2.8, ease: "easeInOut", repeat: Infinity, repeatType: "reverse" }}
        />
        <circle cx="120" cy="120" r="55" fill="var(--color-surface)" />
        <path d="M91 133l18-19 14 12 26-31" fill="none" stroke="var(--color-good)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M141 95h8v8" fill="none" stroke="var(--color-good)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <m.g
          initial={{ y: 3 }}
          animate={reduceMotion ? { y: 3 } : { y: [3, -7] }}
          transition={{ duration: 2.8, ease: "easeInOut", repeat: Infinity, repeatType: "reverse" }}
        >
          <rect x="100" y="162" width="40" height="19" rx="4" fill="var(--color-accent)" />
          <path d="M108 166v11m8-11v11m8-11v11m8-11v11" stroke="var(--color-accent-ink)" strokeOpacity=".28" strokeWidth="1.5" />
        </m.g>
      </svg>
      <div className="absolute bottom-5 end-5 start-5 flex items-center gap-2 text-xs text-muted">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-good/15 text-good"><Check aria-hidden className="h-3 w-3" /></span>
        <T>A stronger source changes the evidence picture.</T>
      </div>
    </div>
  );
}

/** Beat 3: one missing block in an otherwise standing span. Illustration. */
function GapCard() {
  const blocks = ["demonstrated", "verified", "supported"] as const;
  return (
    <div className="rounded-[1.75rem] border border-warn/60 bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]">
        <span className="text-warn"><T>The one gap to close first</T></span>
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px] text-muted"><T>Illustration</T></span>
      </div>
      <div className="mt-6 flex items-end gap-2" aria-hidden>
        {blocks.map((level, index) => (
          <span key={level} className={cx("w-12 rounded-md", TRUST_SWATCH[level])} style={{ height: 56 - index * 8 }} />
        ))}
        <span className="h-8 w-12 rounded-md border-2 border-dashed border-warn" />
      </div>
      <p className="mt-6 text-lg font-semibold text-text"><T>Integration tests</T> · <span className="text-warn"><T>Claimed</T></span></p>
      <p className="mt-2 text-sm leading-6 text-muted">
        <T>Your report names one gap: the requirement where better evidence would help most. Close it, then re-check.</T>
      </p>
    </div>
  );
}

export default function Landing({ onStart }: { onStart: () => void }) {
  const reduceMotion = useReducedMotionSafe();
  const [sceneEnabled, setSceneEnabled] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [roles, setRoles] = useState<RolesState>({ status: "loading" });
  const sceneHostRef = useRef<HTMLDivElement>(null);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  const handleSceneFailure = useCallback(() => {
    setSceneReady(false);
    setSceneEnabled(false);
  }, []);

  // Real numbers only: the role count and employers come from GET /api/roles.
  useEffect(() => {
    const controller = new AbortController();
    listRoles({ signal: controller.signal })
      .then((result) => {
        if (result.error) setRoles({ status: "error", detail: result.error.detail });
        else setRoles({ status: "ready", roles: result.data.roles, fixtures: result.data.fixtures });
      })
      .catch(() => {
        // Aborted on unmount; nothing to show.
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (reduceMotion) return;

    // The 3D scene is decorative. Skip it on small/coarse-pointer devices, weak CPUs
    // and without WebGL, to keep the home page's main-thread cost low; the SVG poster
    // remains the visual.
    const canRenderScene =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      window.innerWidth >= 1024 &&
      (navigator.hardwareConcurrency ?? 4) >= 4 &&
      !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) &&
      hasWebGL();
    if (!canRenderScene) return;

    const host = sceneHostRef.current;
    if (!host) return;

    type IdleWindow = Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleWindow = window as IdleWindow;
    let observer: IntersectionObserver | null = null;
    let idleId: number | null = null;
    let frameId = 0;
    let scheduled = false;
    let mounted = false;
    let cancelled = false;
    let fallbackScroll = false;

    const nearViewport = () => {
      const rect = host.getBoundingClientRect();
      const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
      return visibleHeight >= Math.min(rect.height, window.innerHeight) * 0.75;
    };

    const scheduleMount = () => {
      if (cancelled || mounted || scheduled || !nearViewport()) return;
      scheduled = true;
      const mount = () => {
        idleId = null;
        frameId = 0;
        scheduled = false;
        if (cancelled || document.visibilityState !== "visible" || !nearViewport()) return;
        mounted = true;
        observer?.disconnect();
        setSceneEnabled(true);
      };
      if (idleWindow.requestIdleCallback) {
        idleId = idleWindow.requestIdleCallback(mount, { timeout: 1200 });
      } else {
        frameId = window.requestAnimationFrame(mount);
      }
    };

    if (typeof IntersectionObserver === "undefined") {
      fallbackScroll = true;
      window.addEventListener("scroll", scheduleMount, { passive: true });
      window.addEventListener("resize", scheduleMount);
      scheduleMount();
    } else {
      observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && nearViewport()) scheduleMount();
      }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
      observer.observe(host);
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !mounted && nearViewport()) scheduleMount();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (fallbackScroll) {
        window.removeEventListener("scroll", scheduleMount);
        window.removeEventListener("resize", scheduleMount);
      }
      if (idleId !== null) idleWindow.cancelIdleCallback?.(idleId);
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [reduceMotion]);

  const scene = !reduceMotion && sceneEnabled ? (
    <BridgeSceneBoundary onError={handleSceneFailure}>
      <LazyBridgeScene onReady={handleSceneReady} onFailure={handleSceneFailure} />
    </BridgeSceneBoundary>
  ) : null;

  return (
    <LazyMotion features={loadMotionFeatures}>
      <BridgeIntroLoader />
      <div className="w-full overflow-x-clip">
        {/* Hero: text and the main button are plain HTML, painted before any 3D. */}
        <section className="relative">
          <BridgeTopoBg className="opacity-70" />
          <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-16 lg:grid-cols-[0.92fr_1.08fr] lg:gap-14 lg:pb-28 lg:pt-20">
            <div className="relative z-10 min-w-0">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-good" />
                <T>Built for the first steps into tech</T>
              </div>
              <h1 className="max-w-3xl text-[2.65rem] font-semibold leading-[1.04] tracking-[-0.045em] text-text sm:text-6xl lg:text-[4.25rem]">
                <T>See how ready you are,</T> <span className="text-accent"><T>and prove it.</T></span>
              </h1>
              {/* Second-language line: Arabic under the English headline, English under the Arabic one. */}
              <p lang="ar" dir="rtl" className="hide-in-ar mt-5 w-fit max-w-xl text-right text-xl leading-relaxed text-muted sm:text-2xl">
                اعرف مدى جاهزيتك، واستند إلى أدلة واضحة.
              </p>
              <p lang="en" dir="ltr" className="hide-in-en mt-5 w-fit max-w-xl text-left text-xl leading-relaxed text-muted sm:text-2xl">
                See how ready you are, and prove it with clear evidence.
              </p>
              <p className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
                <T>BRIDGE reads your CV, checks the evidence behind each claim, and shows the one gap to close first for real tech roles in Egypt.</T>
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <PrimaryCta onStart={onStart} />
                <SecondaryLinks />
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <RoleCountChip state={roles} />
                <p className="text-sm leading-6 text-muted"><T>No account needed. You approve what counts.</T></p>
              </div>
              <div className="mt-6 flex items-center gap-3 border-s-2 border-accent/45 ps-4">
                <Quote aria-hidden className="h-4 w-4 shrink-0 text-accent" />
                <p className="text-xs leading-5 text-muted"><T>A readiness measure, not a hiring prediction.</T></p>
              </div>
            </div>
            <div ref={sceneHostRef} className="relative min-w-0 lg:translate-x-4 rtl:lg:-translate-x-4">
              <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-accent/[0.035] blur-2xl" aria-hidden />
              <SceneFrame scene={scene} sceneReady={sceneReady && !reduceMotion} />
            </div>
          </div>
        </section>

        <BridgeMarquee />

        <Beat
          id="decode"
          index={1}
          eyebrow="Decode"
          title="A role title becomes requirements you can check."
          body="BRIDGE breaks a real posting into the requirements behind it, so you can see what the role actually asks for."
        >
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
            <ol className="space-y-4 text-sm leading-6 text-muted">
              {[
                ["Add your CV", "Upload it in Arabic or English. BRIDGE suggests claims and shows the exact source quote for each one."],
                ["Pick a real role", "Browse tech internships and entry-level roles, with the official-source check and date in view."],
              ].map(([title, description]) => (
                <li key={title} className="border-s-2 border-line ps-4">
                  <p className="font-semibold text-text"><T>{title}</T></p>
                  <p className="mt-1"><T>{description}</T></p>
                </li>
              ))}
            </ol>
            <HeroDecodeTitle />
          </div>
        </Beat>

        <Beat
          id="readiness"
          index={2}
          tinted
          eyebrow="Readiness"
          title="A claim is a start. Evidence gives it weight."
          body="Every item keeps its source and trust level in view. Colour is only one cue; each step is named and shaped differently."
        >
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST_ORDER.map((level) => {
              const meta = TRUST_META[level];
              const Icon = meta.icon;
              return (
                <li key={level} className="rounded-2xl border border-line bg-surface p-5">
                  <div className="flex items-center justify-between">
                    <span className={cx("h-12 w-12 rounded-md", TRUST_SWATCH[level])} aria-hidden />
                    <Icon aria-hidden className={cx("h-5 w-5", TONE_TEXT[meta.tone])} strokeWidth={2} />
                  </div>
                  <p className={cx("mt-4 text-base font-semibold", TONE_TEXT[meta.tone])}><T>{meta.label}</T></p>
                  <p className="mt-1 text-xs leading-5 text-muted"><T>{meta.description}</T></p>
                </li>
              );
            })}
          </ol>
        </Beat>

        <Beat
          id="gap"
          index={3}
          eyebrow="Gap"
          title="When the evidence grows stronger, the picture can change."
          body="This small illustration shows the idea—not a prediction or a result for any real candidate. Your report uses the evidence you approve and the role you choose."
        >
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_0.8fr] lg:gap-16">
            <GapCard />
            <IllustratedWhatIf reduceMotion={reduceMotion} />
          </div>
        </Beat>

        <Beat
          id="proof"
          index={4}
          tinted
          eyebrow="Proof"
          title="Proof that was checked, not a score you bought."
          body="When your evidence is verified or demonstrated, it can become a pilot badge you control."
        >
          <BridgeBadgeSeal />
          <div className="mt-8">
            <Link href="/proof" className={SECONDARY_LINK}>
              <T>Your proof</T> <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
        </Beat>

        <LandingMentors linkClassName={SECONDARY_LINK} />

        <Beat
          id="progression"
          index={5}
          eyebrow="Progression"
          title="Your evidence carries forward to the next role."
          body="What you prove for one role stays with you. See which real roles it moves you toward."
        >
          <div className="space-y-6">
            <BridgeScrollSignature />
            <NextRoleSpan />
            <RealEmployers state={roles} />
          </div>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <PrimaryCta onStart={onStart} />
            <Link href="/path" className={SECONDARY_LINK}>
              <T>Your path</T> <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
            <Link href="/coach" className={SECONDARY_LINK}>
              <T>Open the progression coach</T> <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
        </Beat>

        <footer className="mx-auto flex max-w-6xl flex-col gap-4 border-t border-line px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo size={16} />
          <p><T>{READINESS_DISCLAIMER}</T></p>
          <a href="#top" className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 font-medium transition-colors hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
            <T>Back to top</T> <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
          </a>
        </footer>
      </div>
      <StickyReadinessRing />
    </LazyMotion>
  );
}
