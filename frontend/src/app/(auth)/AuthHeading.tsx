"use client";

import { useT } from "../components/brand/i18n";

export default function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useT();
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">{t(title)}</h1>
      {subtitle && <p className="mt-3 text-sm text-muted">{t(subtitle)}</p>}
    </div>
  );
}
