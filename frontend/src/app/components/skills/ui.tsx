"use client";

// Shared visuals for the skill-track screens. The trust ladder reads without colour:
// Claimed = dashed outline, Supported = translucent, Verified = solid, Demonstrated =
// solid Bridge blue, Missing = muted; each also carries its icon and a text label.

import { Circle } from "lucide-react";

import type { SkillStatus } from "../../../lib/api/skills";
import type { TrustLevel } from "../../../lib/contract";
import { TRUST_META, cx } from "../bridge/system";
import { useLang, useT, type Lang } from "../brand/i18n";

export const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** The API's Arabic label when the interface is Arabic and one was returned; the English label otherwise. */
export function pickLabel(lang: Lang, label: string, labelAr: string | null | undefined): string {
  return lang === "ar" && labelAr ? labelAr : label;
}

export const CHIP_STYLE: Record<TrustLevel | "missing", string> = {
  claimed: "border-dashed border-muted bg-transparent text-text",
  supported: "border-accent/50 bg-accent/15 text-text",
  verified: "border-good bg-good text-ink",
  demonstrated: "border-accent bg-accent text-accent-ink",
  missing: "border-line bg-raised/50 text-muted",
};

/** The visual key for a skill: its best trust level when the API says "have", else missing. */
export function chipKey(status: SkillStatus | string, level: TrustLevel | null): TrustLevel | "missing" {
  return status === "have" && level ? level : "missing";
}

/** The level (or "Missing") as icon + text, for chips and sr-only text. */
export function LevelMark({ status, level, className = "h-3.5 w-3.5" }: { status: SkillStatus | string; level: TrustLevel | null; className?: string }) {
  const t = useT();
  const key = chipKey(status, level);
  if (key === "missing") {
    return (
      <>
        <Circle aria-hidden className={cx(className, "opacity-70")} strokeDasharray="3 3" />
        <span className="sr-only">{t(status === "have" ? "Have, level not returned" : "Missing")}</span>
      </>
    );
  }
  const meta = TRUST_META[key];
  const Icon = meta.icon;
  return (
    <>
      <Icon aria-hidden className={className} strokeWidth={2.25} />
      <span className="sr-only">{t(meta.label)}</span>
    </>
  );
}

/** One skill as a pill, styled by trust level. */
export function SkillPill({
  label,
  status,
  level,
  selected,
  onClick,
  controls,
}: {
  label: string;
  status: SkillStatus | string;
  level: TrustLevel | null;
  selected?: boolean;
  onClick?: () => void;
  controls?: string;
}) {
  const key = chipKey(status, level);
  const body = (
    <>
      <LevelMark status={status} level={level} />
      <span dir="auto" className="min-w-0 break-words">{label}</span>
    </>
  );
  const base = cx(
    "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-start text-sm font-medium",
    CHIP_STYLE[key],
    selected && "ring-2 ring-text ring-offset-2 ring-offset-surface",
  );
  if (!onClick) return <span className={base}>{body}</span>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-controls={controls}
      className={cx(base, "transition-[filter] hover:brightness-110 motion-reduce:transition-none", FOCUS)}
    >
      {body}
    </button>
  );
}

/** Coverage ring for a track: have of total, both exactly as returned. */
export function CoverageRing({ have, total, size = 52 }: { have: number; total: number; size?: number }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? Math.min(1, Math.max(0, have / total)) : 0;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} aria-hidden>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-line" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${share * c} ${c}`}
          className="text-accent"
        />
      </svg>
      <span className="absolute font-mono text-[11px] font-semibold tabular-nums text-text">{have}/{total}</span>
    </span>
  );
}

/** The trust ladder key shown above the skill chips. */
export function LadderKey() {
  const t = useT();
  const items: Array<{ key: TrustLevel | "missing"; label: string; level: TrustLevel | null; status: SkillStatus }> = [
    { key: "claimed", label: TRUST_META.claimed.label, level: "claimed", status: "have" },
    { key: "supported", label: TRUST_META.supported.label, level: "supported", status: "have" },
    { key: "verified", label: TRUST_META.verified.label, level: "verified", status: "have" },
    { key: "demonstrated", label: TRUST_META.demonstrated.label, level: "demonstrated", status: "have" },
    { key: "missing", label: "Missing", level: null, status: "missing" },
  ];
  return (
    <ul aria-label={t("Key")} className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item.key} className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", CHIP_STYLE[item.key])}>
          <LevelMark status={item.status} level={item.level} className="h-3 w-3" />
          <span aria-hidden>{t(item.label)}</span>
        </li>
      ))}
    </ul>
  );
}

export function useLabel() {
  const lang = useLang();
  return (label: string, labelAr?: string | null) => pickLabel(lang, label, labelAr);
}
