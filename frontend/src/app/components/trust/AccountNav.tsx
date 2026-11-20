"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useRole, useSession, type Role } from "../../../lib/auth/session";
import { useFlow } from "../../../lib/flowStore";
import { COACH_PAGE, FLOW_PAGES } from "../bridge/FlowLinks";
import { useT } from "../brand/i18n";

type Item = { href: string; label: string; roles: readonly Role[] };

// Learner pages for learners; viewer pages for mentors (and companies for Shared).
// The mentor queue is never linked for a learner.
const ITEMS: Item[] = [
  { href: "/saved", label: "Saved", roles: ["learner"] },
  { href: "/reviews", label: "Reviews", roles: ["learner"] },
  { href: "/mentors", label: "Mentors", roles: ["learner"] },
  { href: "/shared", label: "Shared with me", roles: ["mentor", "company"] },
  { href: "/mentor/queue", label: "Review queue", roles: ["mentor"] },
];

/** Small set of account links for signed-in users; nothing when signed out.
 *  "Your proof", "Your skills", "Your path" and the coach lead the list once this tab's flow has evidence;
 *  before that, learners still get the (public) progression coach. */
export default function AccountNav({ className = "" }: { className?: string }) {
  const t = useT();
  const session = useSession();
  const role = useRole();
  const pathname = usePathname();
  const { hasEvidence } = useFlow();
  if (session.status !== "signed-in" || role.status !== "ready") return null;
  const items = [
    ...(hasEvidence ? FLOW_PAGES : role.role === "learner" ? [COACH_PAGE] : []),
    ...ITEMS.filter((item) => item.roles.includes(role.role)),
  ];
  if (!items.length) return null;
  return (
    <nav aria-label={t("Your BRIDGE pages")} className={className}>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => {
          const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${current ? "border-accent/50 bg-accent/10 text-text" : "border-line text-muted hover:bg-raised hover:text-text"}`}
              >
                {t(item.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
