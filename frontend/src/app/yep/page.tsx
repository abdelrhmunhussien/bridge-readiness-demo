import type { Metadata } from "next";
import Link from "next/link";
import Logo from "../components/brand/Logo";
import LanguageToggle from "../components/brand/LanguageToggle";
import ThemeToggle from "../components/brand/ThemeToggle";
import { ArrowRight, ArrowUpRight, Check, Gamepad2, ListChecks, MessageSquareText } from "lucide-react";

export const metadata: Metadata = {
  title: "YEP program hub — BRIDGE",
  description: "The YEP program in one place: your current task, the session journey, the Idea Lab game, and a chance to test BRIDGE.",
};

// Update this one number as the program moves forward.
const CURRENT_SESSION = 12;

const GAME_URL = "/yep-idea-lab.html";

type Session = { n: number; title: string; goal: string };

const STAGES: { code: string; name: string; sessions: Session[] }[] = [
  {
    code: "P",
    name: "Practice the process",
    sessions: [
      { n: 6, title: "Mapping Your Zone", goal: "Find meaningful problems in the places and routines you know." },
      { n: 7, title: "Desk Research & Interview Preparation", goal: "Research with credible evidence and design questions that get stories." },
      { n: 8, title: "Interview Unpacking & Evidence Gathering", goal: "Separate evidence from opinion and find the strongest pains and needs." },
      { n: 9, title: "Ideation Marathon", goal: "Generate many ideas, then narrow them to a shortlist." },
      { n: 10, title: "Desirability, Feasibility, Viability", goal: "Score your shortlist and choose one winning idea." },
    ],
  },
  {
    code: "L",
    name: "Link up & learn",
    sessions: [
      { n: 11, title: "Idea Checking & Prototype 1", goal: "Get peer feedback and build a first prototype you can learn from." },
      { n: 12, title: "Testing Preparation", goal: "Make your prototype test-ready, pick one question, and plan a real test." },
      { n: 13, title: "Feedback Unpacking & Iteration", goal: "Find patterns in your test results and decide what to keep, change, remove or add." },
    ],
  },
  {
    code: "E",
    name: "Extend the impact",
    sessions: [
      { n: 14, title: "Business Model: Partners, Resources, Activities", goal: "Define what your business depends on." },
      { n: 15, title: "Business Model: Value, Customers, Channels", goal: "Who you serve, what you offer, and how they find you." },
      { n: 16, title: "Business Model: Cost Structure", goal: "Estimate your fixed and variable costs." },
      { n: 17, title: "Business Model: Revenue Streams", goal: "Decide how you make money and set a first price." },
      { n: 18, title: "Storytelling & Pitch, Part 1", goal: "Turn your journey into a human story and a slide deck." },
      { n: 19, title: "Storytelling & Pitch, Part 2", goal: "Rehearse out loud and act on feedback before the showcase." },
    ],
  },
];

const GAME_STAGES = ["Problem", "Interview", "Focus", "Format", "Build", "Test", "Fix"];

function status(n: number): "done" | "now" | "next" {
  if (n < CURRENT_SESSION) return "done";
  if (n === CURRENT_SESSION) return "now";
  return "next";
}

const linkFocus =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

export default function YepPage() {
  return (
    <main id="top" className="w-full">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-6 sm:px-6">
        <Link href="/" className={`rounded-lg ${linkFocus}`} aria-label="BRIDGE home">
          <Logo size={22} />
        </Link>
        <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
        <nav aria-label="YEP sections" className="flex w-full flex-wrap items-center gap-1 text-sm text-muted">
          <a href="#task" className={`rounded-md px-2.5 py-2 hover:text-text ${linkFocus}`}>Your task</a>
          <a href="#game" className={`rounded-md px-2.5 py-2 hover:text-text ${linkFocus}`}>Game</a>
          <a href="#journey" className={`rounded-md px-2.5 py-2 hover:text-text ${linkFocus}`}>Program</a>
          <a href="#test-bridge" className={`rounded-md px-2.5 py-2 hover:text-text ${linkFocus}`}>Test BRIDGE</a>
        </nav>
      </header>

      <section className="mx-auto grid w-full max-w-6xl gap-10 px-4 pb-14 pt-6 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:pb-20 lg:pt-12">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-good" />
            YEP program hub · Session {CURRENT_SESSION}
          </div>
          <h1 className="max-w-2xl text-[2.4rem] font-semibold leading-[1.05] tracking-[-0.04em] text-text sm:text-5xl lg:text-6xl">
            Your YEP program, <span className="text-accent">in one place.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-muted sm:text-lg sm:leading-8">
            See what your team has to do next, play the Idea Lab game, follow the whole program, and help us test BRIDGE as a real user.
          </p>
          <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <a
              href={GAME_URL}
              className={`group inline-flex min-h-12 items-center justify-center gap-3 whitespace-nowrap rounded-xl bg-accent px-6 py-3.5 text-base font-semibold text-accent-ink shadow-sm transition-[transform,filter] hover:-translate-y-0.5 hover:brightness-110 ${linkFocus}`}
            >
              Play Idea Lab
              <Gamepad2 aria-hidden className="h-4 w-4" />
            </a>
            <a
              href="#task"
              className={`inline-flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface px-5 py-3.5 text-base font-semibold text-text transition-colors hover:bg-raised ${linkFocus}`}
            >
              See your task
              <ArrowRight aria-hidden className="h-4 w-4" />
            </a>
          </div>
        </div>

        <div id="task" className="scroll-mt-6 rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            <ListChecks aria-hidden className="h-4 w-4" />
            Due before Session {CURRENT_SESSION + 1}
          </div>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight text-text sm:text-3xl">Test your prototype with 5 or more real users</h2>
          <p className="mt-3 text-sm leading-6 text-muted sm:text-base">Worth 8 points. Use the User Testing Plan your team wrote in Session {CURRENT_SESSION}.</p>
          <ul className="mt-6 space-y-3">
            {[
              "Run your one testing question with every user.",
              "Use all three roles: facilitator, observer, note-taker.",
              "At least 3 of your 5 users are not close friends.",
              "Hand it over without explaining. Count to 10 before you help.",
              "Bring back what they did, their exact words, and what surprised you.",
            ].map((item) => (
              <li key={item} className="flex gap-3 text-sm leading-6 text-text sm:text-base">
                <Check aria-hidden className="mt-1 h-4 w-4 shrink-0 text-good" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="game" className="scroll-mt-6 border-y border-line bg-raised/50">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:py-20">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">The game</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-text sm:text-4xl">Idea Lab: from problem to prototype</h2>
            <p className="mt-4 max-w-lg text-base leading-7 text-muted">
              Play on one phone per team. Interview a student until you find the real problem, build a prototype screen by screen, then watch three users try it. They will get stuck. Fix it and test again.
            </p>
            <a
              href={GAME_URL}
              className={`mt-7 inline-flex min-h-12 items-center gap-2 rounded-xl bg-accent px-6 py-3.5 text-base font-semibold text-accent-ink transition-[filter] hover:brightness-110 ${linkFocus}`}
            >
              Open the game
              <ArrowUpRight aria-hidden className="h-4 w-4" />
            </a>
          </div>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-4">
            {GAME_STAGES.map((stage, i) => (
              <li
                key={stage}
                className={`rounded-xl border p-4 ${stage === "Build" ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-text"}`}
              >
                <span className={`text-2xl font-semibold tabular-nums ${stage === "Build" ? "" : "text-accent"}`}>{i + 1}</span>
                <span className="mt-1 block text-sm font-semibold">{stage}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="journey" className="mx-auto w-full max-w-6xl scroll-mt-6 px-4 py-14 sm:px-6 lg:py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">The program</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight text-text sm:text-4xl">Sessions 6 to 19</h2>
        <p className="mt-3 max-w-2xl text-base leading-7 text-muted">Each stage builds on the one before: find a real problem, test a real solution, then turn it into a business and a pitch.</p>
        <div className="mt-10 grid gap-8 lg:grid-cols-3">
          {STAGES.map((stage) => (
            <div key={stage.code} className="min-w-0">
              <div className="flex items-baseline gap-3 border-b border-line pb-3">
                <span className="text-3xl font-semibold text-accent">{stage.code}</span>
                <h3 className="text-base font-semibold text-text">{stage.name}</h3>
              </div>
              <ol className="mt-4 space-y-3">
                {stage.sessions.map((s) => {
                  const st = status(s.n);
                  return (
                    <li
                      key={s.n}
                      className={`rounded-xl border p-4 ${st === "now" ? "border-accent bg-surface shadow-sm" : "border-line bg-surface/60"}`}
                      aria-current={st === "now" ? "step" : undefined}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold tabular-nums text-muted">Session {s.n}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            st === "done" ? "bg-good/15 text-good" : st === "now" ? "bg-accent text-accent-ink" : "bg-raised text-muted"
                          }`}
                        >
                          {st === "done" ? "Done" : st === "now" ? "This week" : "Coming up"}
                        </span>
                      </div>
                      <p className={`mt-2 text-sm font-semibold ${st === "done" ? "text-muted" : "text-text"}`}>{s.title}</p>
                      <p className="mt-1 text-sm leading-6 text-muted">{s.goal}</p>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <section id="test-bridge" className="scroll-mt-6 border-t border-line">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:py-20">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">Be our test user</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-text sm:text-4xl">Test BRIDGE like you test a prototype</h2>
            <p className="mt-4 max-w-lg text-base leading-7 text-muted">
              BRIDGE checks how ready you are for tech internships and entry-level roles, using evidence from your CV. Try it the way your own users try your prototype, and notice every moment you get stuck.
            </p>
            <Link
              href="/"
              className={`mt-7 inline-flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface px-6 py-3.5 text-base font-semibold text-text transition-colors hover:bg-raised ${linkFocus}`}
            >
              Try BRIDGE
              <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
            <div className="flex items-center gap-2 text-sm font-semibold text-text">
              <MessageSquareText aria-hidden className="h-4 w-4 text-accent" />
              While you try it, note:
            </div>
            <ol className="mt-5 space-y-4 text-sm leading-6 text-muted sm:text-base">
              <li><span className="font-semibold text-text">Where did you stop?</span> The exact screen and button.</li>
              <li><span className="font-semibold text-text">What did you think it would do?</span> In your own words.</li>
              <li><span className="font-semibold text-text">What surprised you?</span> Good or bad.</li>
            </ol>
            <p className="mt-6 text-sm leading-6 text-muted">Tell your facilitator. That’s real user evidence, the same kind you collect for your own idea.</p>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <span className="font-semibold tracking-wide text-text">BRIDGE · YEP</span>
        <a href="#top" className={`inline-flex min-h-11 items-center gap-1 rounded-md px-2 font-medium hover:text-text ${linkFocus}`}>
          Back to top <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
        </a>
      </footer>
    </main>
  );
}
