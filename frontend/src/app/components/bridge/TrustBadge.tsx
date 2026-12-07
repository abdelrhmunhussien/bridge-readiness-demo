"use client";

import { CircleMinus } from "lucide-react";

import type { TrustLevel } from "../../../lib/contract";
import { TONE_CHIP, TRUST_META, cx } from "./system";
import { useT } from "../brand/i18n";
import T from "../brand/T";

/**
 * Trust level chip: icon + label + a four-rung ladder indicator, so the level
 * reads without relying on colour. `level === null` means no linked evidence.
 */
export default function TrustBadge({ level, size = "sm" }: { level: TrustLevel | null; size?: "xs" | "sm" }) {
  const t = useT();
  if (level === null) {
    return (
      <span className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line font-medium text-muted whitespace-nowrap",
        size === "xs" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
      )}>
        <CircleMinus aria-hidden className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} />
        {t("No evidence")}
      </span>
    );
  }
  const meta = TRUST_META[level];
  const Icon = meta.icon;
  return (
    <span
      title={`${t(meta.label)}: ${t(meta.description)}`}
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap",
        level === "claimed" ? "border-dashed" : "border-solid",
        size === "xs" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        TONE_CHIP[meta.tone],
      )}
    >
      <Icon aria-hidden className={size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={2.25} />
      <T>{meta.label}</T>
      <span aria-hidden className="ml-0.5 inline-flex items-end gap-[2px]">
        {[1, 2, 3, 4].map((rung) => (
          <span
            key={rung}
            className={cx("w-1 rounded-[2px] bg-current", rung <= meta.rung ? "opacity-100" : "opacity-20")}
            style={{ height: 3 + rung * 2 }}
          />
        ))}
      </span>
      <span className="sr-only"><T>{`Level ${meta.rung} of 4`}</T></span>
    </span>
  );
}
