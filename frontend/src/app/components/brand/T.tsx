"use client";

import { useT } from "./i18n";

/** <T>English text</T> renders the text in the current interface language. */
export default function T({ children }: { children: string }) {
  const t = useT();
  return <>{t(children)}</>;
}
