export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#050B1F] text-[#EAF8FF]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(0,245,255,0.18),_transparent_35%),radial-gradient(circle_at_bottom_left,_rgba(0,245,255,0.12),_transparent_30%)]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-6 py-16 md:px-10">
        <p className="mb-5 inline-flex w-fit items-center rounded-full border border-[#00F5FF]/40 bg-[#00F5FF]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#7DF9FF]">
          Opportunity to Outcome
        </p>

        <h1 className="max-w-4xl text-4xl font-bold tracking-tight text-white md:text-6xl">
          BRIDGE helps students understand how ready they are for an opportunity
          {" "}and what to fix before applying.
        </h1>

        <p className="mt-6 max-w-2xl text-base leading-7 text-[#CFE6F3] md:text-lg">
          From evidence to action in one guided flow: Opportunity → Evidence →
          Readiness → Gap → Action → Outcome.
        </p>

        <div className="mt-10">
          <button
            type="button"
            className="rounded-xl bg-[#00F5FF] px-7 py-3 text-base font-semibold text-[#031023] shadow-[0_0_24px_rgba(0,245,255,0.35)] transition hover:bg-[#6AFCFF]"
          >
            Check my readiness
          </button>
        </div>
      </div>
    </main>
  );
}
