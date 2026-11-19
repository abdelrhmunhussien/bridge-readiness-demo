"use client";

import Link from "next/link";

import T from "../components/brand/T";
import { useFlow } from "../../lib/flowStore";

/** Placeholder: reads the flow saved by the home page (lib/flowStore.ts). */
export default function ProofPage() {
  const { hasEvidence } = useFlow();
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-[100dvh] w-full max-w-5xl bg-ink px-4 py-10 text-text sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl"><T>Your proof</T></h1>
      <p className="mt-1.5 text-sm text-muted"><T>Your proof and path are built from the evidence you approve.</T></p>
      {!hasEvidence && (
        <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 text-sm font-semibold text-accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <T>Start with your CV</T>
        </Link>
      )}
      {hasEvidence && (
        <Link href="/?resume=1" className="mt-6 inline-flex min-h-11 items-center text-sm font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <T>Back to BRIDGE</T>
        </Link>
      )}
    </main>
  );
}
