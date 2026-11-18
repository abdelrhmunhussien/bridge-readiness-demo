"use client";

import { LazyMotion, m, useReducedMotion } from "motion/react";
import { ArrowRight, ArrowUpRight, Check, Quote } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { READINESS_DISCLAIMER, TRUST_META, TONE_TEXT, cx } from "./system";
import { TRUST_ORDER } from "../../../lib/contract";
import BridgeSceneBoundary from "./BridgeSceneBoundary";
import Logo from "../brand/Logo";
import T from "../brand/T";

const loadMotionFeatures = () => import("./motionFeatures").then((module) => module.default);

const LazyBridgeScene = dynamic(() => import("./BridgeScene"), {
  ssr: false,
  loading: () => null,
});

const STEPS = [
  {
    lead: "Start with what you have.",
    title: "Add your CV",
    description: "Upload it in Arabic or English. BRIDGE suggests claims and shows the exact source quote for each one.",
    mark: "A starting point",
  },
  {
    lead: "Choose a direction.",
    title: "Pick a real role",
    description: "Browse tech internships and entry-level roles, with the official-source check and date in view.",
    mark: "Your next move",
  },
  {
    lead: "See what supports the match.",
    title: "Understand the gap",
    description: "Review your readiness, the evidence behind it, and the highest-impact gap the report identifies.",
    mark: "Evidence in context",
  },
];

const TRUST_BLOCKS: Record<(typeof TRUST_ORDER)[number], string> = {
  claimed: "border-dashed border-muted/70 bg-transparent",
  supported: "border-accent/55 bg-accent/15",
  verified: "border-good bg-good/80",
  demonstrated: "border-accent bg-accent",
};

const reveal = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0 },
};

function BridgePoster({ scene, sceneReady }: { scene: ReactNode; sceneReady: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-[1.75rem] border border-line bg-surface p-4 shadow-[0_24px_70px_-38px_color-mix(in_srgb,var(--color-accent)_30%,transparent)] sm:p-6">
      <div className="absolute inset-x-8 top-8 h-px bg-line/80" aria-hidden />
      <div className="relative flex items-center justify-between gap-3 px-1 pb-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted"><T>Evidence becomes a clearer path</T></span>
        <span className="rounded-full border border-line px-2.5 py-1 text-[10px] font-medium text-muted"><T>A simple guide</T></span>
      </div>
      <div className="relative">
        <div className={`transition-opacity duration-500 ${sceneReady ? "pointer-events-none opacity-0" : "opacity-100"}`} aria-hidden={sceneReady}>
          <svg
            viewBox="0 0 680 390"
            role="img"
            aria-label="A calm architectural illustration of a bridge assembling from outlined, supported, solid and highlighted evidence blocks"
            className="h-auto w-full"
          >
        <defs>
          <pattern id="bridge-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="var(--color-line)" opacity=".65" />
          </pattern>
          <linearGradient id="bridge-water" x1="0" x2="1">
            <stop offset="0" stopColor="var(--color-accent)" stopOpacity=".02" />
            <stop offset=".52" stopColor="var(--color-accent)" stopOpacity=".12" />
            <stop offset="1" stopColor="var(--color-good)" stopOpacity=".06" />
          </linearGradient>
        </defs>
        <rect x="10" y="16" width="660" height="348" rx="24" fill="url(#bridge-grid)" />
        <path d="M48 292h584" stroke="var(--color-line)" strokeWidth="1.5" />
        <path d="M56 297c72-11 123 10 190 0s107-10 174 0 111 8 204-1v54H56z" fill="url(#bridge-water)" />
        <path d="M80 278c56-7 75-11 126-18 53-8 78-16 123-24 47-8 77-23 127-32 43-8 81-18 144-31" fill="none" stroke="var(--color-line)" strokeWidth="3" strokeLinecap="round" />
        <path d="M80 278c56-7 75-11 126-18 53-8 78-16 123-24 47-8 77-23 127-32 43-8 81-18 144-31" fill="none" stroke="var(--color-accent)" strokeOpacity=".28" strokeWidth="1" strokeDasharray="4 8" />
        <path d="M148 305v-42m174 42v-61m175 61v-91" stroke="var(--color-line)" strokeWidth="3" strokeLinecap="round" />
        <path d="M133 305h30m143 0h32m159 0h40" stroke="var(--color-line)" strokeWidth="5" strokeLinecap="round" />
        <g transform="translate(84 244)">
          <path d="M0 0l39-7v30L0 30z" fill="var(--color-surface)" stroke="var(--color-muted)" strokeWidth="2" strokeDasharray="5 4" />
          <path d="M5 6l29-5v18L5 24z" fill="none" stroke="var(--color-line)" />
        </g>
        <g transform="translate(177 220)">
          <path d="M0 0l43-8v30L0 30z" fill="var(--color-accent)" fillOpacity=".18" stroke="var(--color-accent)" strokeOpacity=".7" strokeWidth="1.5" />
          <path d="M8 3v22" stroke="var(--color-accent)" strokeOpacity=".35" />
        </g>
        <g transform="translate(268 196)">
          <path d="M0 0l44-9v30L0 30z" fill="var(--color-good)" fillOpacity=".72" stroke="var(--color-good)" strokeWidth="1.5" />
          <path d="M11 1v28" stroke="var(--color-ink)" strokeOpacity=".18" />
        </g>
        <g transform="translate(360 168)">
          <path d="M0 0l46-9v31L0 31z" fill="var(--color-accent)" stroke="var(--color-accent)" strokeWidth="1.5" />
          <path d="M12 2v28" stroke="var(--color-accent-ink)" strokeOpacity=".24" />
          <circle cx="37" cy="3" r="3" fill="var(--color-accent-ink)" opacity=".8" />
        </g>
        <g transform="translate(458 142)">
          <path d="M0 0l45-9v31L0 31z" fill="var(--color-good)" fillOpacity=".86" stroke="var(--color-good)" strokeWidth="1.5" />
          <path d="M12 2v28" stroke="var(--color-ink)" strokeOpacity=".2" />
        </g>
        <g transform="translate(555 116)">
          <path d="M0 0l48-10v32L0 32z" fill="var(--color-accent)" stroke="var(--color-accent)" strokeWidth="1.5" />
          <path d="M12 2v28" stroke="var(--color-accent-ink)" strokeOpacity=".24" />
          <path d="M35 3h7" stroke="var(--color-accent-ink)" strokeWidth="2" strokeLinecap="round" />
        </g>
        <g transform="translate(604 78)">
          <path d="M0 0h26v26H0z" rx="5" fill="var(--color-raised)" stroke="var(--color-line)" />
          <path d="M7 13h12M13 7v12" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinecap="round" />
        </g>
        <circle cx="112" cy="222" r="3" fill="var(--color-muted)" opacity=".65" />
        <circle cx="242" cy="194" r="2.5" fill="var(--color-accent)" opacity=".7" />
        <circle cx="515" cy="112" r="2.5" fill="var(--color-good)" opacity=".75" />
          </svg>
        </div>
        <div className={`absolute inset-0 transition-opacity duration-500 ${sceneReady ? "opacity-100" : "pointer-events-none opacity-0"}`} aria-hidden="true">
          {scene}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-3 text-[11px] text-muted">
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-muted" /><T>Claimed</T></span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm border border-accent/60 bg-accent/20" /><T>Supported</T></span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-good" /><T>Verified</T></span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-accent" /><T>Demonstrated</T></span>
      </div>
    </div>
  );
}

function IllustratedWhatIf({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="relative mx-auto flex min-h-72 w-full max-w-sm items-center justify-center rounded-[1.75rem] border border-line bg-raised p-8">
      <div className="absolute left-5 top-5 rounded-full border border-line bg-surface px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
        <T>Illustration</T>
      </div>
      <svg viewBox="0 0 240 240" role="img" aria-label="Illustration of readiness changing as evidence is strengthened" className="h-52 w-52 overflow-visible">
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
      <div className="absolute bottom-5 left-5 right-5 flex items-center gap-2 text-xs text-muted">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-good/15 text-good"><Check aria-hidden className="h-3 w-3" /></span>
        <T>A stronger source changes the evidence picture.</T>
      </div>
    </div>
  );
}

export default function Landing({ onStart }: { onStart: () => void }) {
  const reduceMotion = useReducedMotion() ?? false;
  const [sceneEnabled, setSceneEnabled] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const sceneHostRef = useRef<HTMLDivElement>(null);
  const handleSceneReady = useCallback(() => setSceneReady(true), []);
  const handleSceneFailure = useCallback(() => {
    setSceneReady(false);
    setSceneEnabled(false);
  }, []);

  useEffect(() => {
    if (reduceMotion) return;

    // The 3D scene is decorative. Skip it on small/coarse-pointer devices
    // (and Lighthouse mobile) to keep the home page's main-thread cost low;
    // the SVG poster remains the visual.
    const canRenderScene =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      window.innerWidth >= 1024 &&
      (navigator.hardwareConcurrency ?? 4) >= 4 &&
      !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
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
      // Wait until the illustration can actually be seen, not merely its top edge.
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
    <div className="w-full overflow-hidden">
      <section className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pb-20 pt-10 sm:px-6 sm:pb-28 sm:pt-16 lg:grid-cols-[0.92fr_1.08fr] lg:gap-14 lg:pb-32 lg:pt-20">
        <div className="relative z-10">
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
          <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={onStart}
              className="group inline-flex min-h-12 shrink-0 items-center justify-center gap-3 whitespace-nowrap rounded-xl bg-accent px-6 py-3.5 text-base font-semibold text-accent-ink shadow-sm transition-[transform,filter] hover:-translate-y-0.5 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
            >
              <T>Check my readiness</T>
              <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <p className="max-w-xs text-sm leading-6 text-muted"><T>No account needed. You approve what counts.</T></p>
          </div>
          <div className="mt-7 flex items-center gap-3 border-l-2 border-accent/45 pl-4">
            <Quote aria-hidden className="h-4 w-4 shrink-0 text-accent" />
            <p className="text-xs leading-5 text-muted"><T>A readiness measure, not a hiring prediction.</T></p>
          </div>
        </div>
        <div ref={sceneHostRef} className="relative lg:translate-x-4">
          <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-accent/[0.035] blur-2xl" aria-hidden />
          <BridgePoster scene={scene} sceneReady={sceneReady && !reduceMotion} />
        </div>
      </section>

      <m.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.16 }}
        variants={reveal}
        transition={{ duration: reduceMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="scroll-reveal border-y border-line bg-surface/55"
      >
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <div className="mb-12 flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent"><T>A clearer route</T></p>
              <h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-tight text-text sm:text-4xl"><T>From your CV to a next step you can explain.</T></h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-muted"><T>Start with your own evidence. The report shows where each conclusion comes from.</T></p>
          </div>
          <div className="grid gap-0 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch">
            {STEPS.map((step, index) => (
              <m.div
                key={step.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.4 }}
                variants={reveal}
                transition={{ duration: reduceMotion ? 0 : 0.45, delay: reduceMotion ? 0 : index * 0.1, ease: [0.22, 1, 0.36, 1] }}
                className={cx("scroll-reveal relative border-t border-line py-6 md:py-5", index === 1 && "md:border-l md:pl-7", index === 2 && "md:border-l md:pl-7")}
              >
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent"><T>{step.mark}</T></p>
                <p className="mt-7 text-sm text-muted"><T>{step.lead}</T></p>
                <h3 className="mt-1.5 text-xl font-semibold text-text"><T>{step.title}</T></h3>
                <p className="mt-3 max-w-sm text-sm leading-6 text-muted"><T>{step.description}</T></p>
              </m.div>
            ))}
          </div>
        </div>
      </m.section>

      <m.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.18 }}
        variants={reveal}
        transition={{ duration: reduceMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="scroll-reveal mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16"
      >
        <div className="max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent"><T>A visible trust ladder</T></p>
          <h2 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-text sm:text-4xl"><T>A claim is a start. Evidence gives it weight.</T></h2>
          <p className="mt-5 text-sm leading-7 text-muted"><T>Every item keeps its source and trust level in view. Colour is only one cue; each step is named and shaped differently.</T></p>
        </div>
        <ol className="space-y-3">
          {TRUST_ORDER.map((level) => {
            const meta = TRUST_META[level];
            const Icon = meta.icon;
            return (
              <m.li
                key={level}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.4 }}
                variants={reveal}
                transition={{ duration: reduceMotion ? 0 : 0.45, delay: reduceMotion ? 0 : meta.rung * 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="scroll-reveal grid grid-cols-[2.5rem_2.5rem_1fr] items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-4 sm:grid-cols-[3rem_3rem_1fr] sm:gap-4 sm:px-5"
              >
                <span className={cx("flex h-9 w-9 items-center justify-center rounded-lg border-2", TRUST_BLOCKS[level])} aria-hidden />
                <Icon aria-hidden className={cx("h-5 w-5", TONE_TEXT[meta.tone])} strokeWidth={2} />
                <span>
                  <span className={cx("block text-sm font-semibold", TONE_TEXT[meta.tone])}><T>{meta.label}</T></span>
                  <span className="mt-0.5 block text-xs leading-5 text-muted"><T>{meta.description}</T></span>
                </span>
              </m.li>
            );
          })}
        </ol>
      </m.section>

      <m.section
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.18 }}
        variants={reveal}
        transition={{ duration: reduceMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="scroll-reveal border-y border-line bg-surface/55"
      >
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1fr_0.8fr] lg:gap-20">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent"><T>What if?</T></p>
            <h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-tight text-text sm:text-4xl"><T>When the evidence grows stronger, the picture can change.</T></h2>
            <p className="mt-5 max-w-lg text-sm leading-7 text-muted">
              <T>This small illustration shows the idea—not a prediction or a result for any real candidate. Your report uses the evidence you approve and the role you choose.</T>
            </p>
          </div>
          <IllustratedWhatIf reduceMotion={reduceMotion} />
        </div>
      </m.section>

      <footer className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Logo size={16} />
        <p><T>{READINESS_DISCLAIMER}</T></p>
        <a href="#top" className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 font-medium transition-colors hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          <T>Back to top</T> <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
        </a>
      </footer>
    </div>
    </LazyMotion>
  );
}
