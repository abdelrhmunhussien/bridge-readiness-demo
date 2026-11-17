import { ArrowRight } from "lucide-react";

import { TONE_TEXT, TRUST_META, cx } from "./system";
import { TRUST_ORDER } from "../../../lib/contract";

const VIEWS = [
  { name: "Opportunity confidence", text: "Is the role real and current? A check label with its date." },
  { name: "Eligibility", text: "Each mandatory requirement: appears satisfied, unmet or unresolved." },
  { name: "Fit", text: "How relevant you are, and whether the role moves you toward your goal." },
  { name: "Readiness", text: "How strong your evidence is for each selection criterion." },
];

export default function Landing({ onStart }: { onStart: () => void }) {
  return (
    <section className="animate-rise mx-auto grid w-full max-w-6xl gap-12 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-16 lg:pt-20">
      <div>
        <p className="text-sm font-medium text-cyan-300">Tech internships and entry-level roles in Egypt</p>
        <h1 className="mt-4 text-[2.5rem] font-semibold leading-[1.08] tracking-tight text-white sm:text-6xl">
          Find credible tech roles—and see the evidence behind your readiness.
        </h1>
        <p lang="ar" dir="rtl" className="mt-5 w-fit text-xl leading-relaxed text-slate-300 sm:text-2xl">
          وظائف تقنية موثوقة، والأدلة وراء جاهزيتك.
        </p>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400">
          Upload your CV in Arabic or English. BRIDGE turns it into claims you approve, shows how well each one is backed up,
          and explains your readiness for a role with the quotes behind every number.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent px-6 py-3.5 text-base font-semibold text-accent-ink transition hover:bg-cyan-300"
          >
            Start with your CV <ArrowRight aria-hidden className="h-4 w-4" />
          </button>
          <p className="text-sm text-slate-500">No account needed. Nothing counts until you approve it.</p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-sm font-semibold text-white">The trust ladder</p>
          <p className="mt-0.5 text-xs text-slate-400">Every claim shows how much of it is backed up.</p>
          <ol className="mt-4 space-y-2">
            {TRUST_ORDER.map((level) => {
              const meta = TRUST_META[level];
              const Icon = meta.icon;
              return (
                <li key={level} className="flex items-center gap-3 rounded-xl bg-raised px-3 py-2.5">
                  <span className="w-4 text-xs tabular-nums text-slate-500">{meta.rung}</span>
                  <Icon aria-hidden className={cx("h-4 w-4 shrink-0", TONE_TEXT[meta.tone])} strokeWidth={2.25} />
                  <span className={cx("w-28 shrink-0 text-sm font-semibold", TONE_TEXT[meta.tone])}>{meta.label}</span>
                  <span className="min-w-0 text-xs leading-snug text-slate-400">{meta.description}</span>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-sm font-semibold text-white">Four separate views, never one number</p>
          <dl className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-2">
            {VIEWS.map((view) => (
              <div key={view.name}>
                <dt className="text-xs font-semibold text-slate-200">{view.name}</dt>
                <dd className="mt-0.5 text-xs leading-snug text-slate-400">{view.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
