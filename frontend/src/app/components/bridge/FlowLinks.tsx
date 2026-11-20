"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useFlow } from "../../../lib/flowStore";
import { useT } from "../brand/i18n";

export const FLOW_PAGES = [
  { href: "/proof", label: "Your proof" },
  { href: "/skills", label: "Your skills" },
  { href: "/path", label: "Your path" },
  { href: "/coach", label: "Progression coach" },
] as const;

/** The coach is public: linked for signed-in learners even before the flow has evidence. */
export const COACH_PAGE = FLOW_PAGES[3];

const LINK =
  "inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** "Your proof", "Your skills", "Your path" and the "Progression coach", shown once the saved flow (lib/flowStore.ts) has evidence. */
export default function FlowLinks({ className = "" }: { className?: string }) {
  const t = useT();
  const pathname = usePathname();
  const { hasEvidence } = useFlow();
  if (!hasEvidence) return null;
  return (
    <nav aria-label={t("Your proof, skills and path")} className={className}>
      <ul className="flex flex-wrap gap-2">
        {FLOW_PAGES.map((page) => {
          const current = pathname === page.href;
          return (
            <li key={page.href}>
              <Link
                href={page.href}
                aria-current={current ? "page" : undefined}
                className={`${LINK} ${current ? "border-accent/50 bg-accent/10 text-text" : "border-line text-muted hover:bg-raised hover:text-text"}`}
              >
                {t(page.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
