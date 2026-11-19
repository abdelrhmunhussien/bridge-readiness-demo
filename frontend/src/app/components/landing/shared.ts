import type { TrustLevel } from "../../../lib/contract";

/** BRIDGE easing (prototype "BRIDGE_EASE"): a quick start that settles softly. */
export const BRIDGE_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * The mark's single stroke, copied from brand/Logo.tsx (official export, 2026-11-17).
 * Only ever drawn left to right with dir="ltr" around it: the check is never mirrored.
 */
export const MARK_PATH = "M12 40 L27 54 C42 36 60 18 82 16 C94 15 103 18 110 22";
export const MARK_VIEW_BOX = "6 8 110 54";

/**
 * Trust ladder swatches, shared by the landing illustrations and the 3D poster legend.
 * Shape and fill carry the level, not colour alone: dashed outline (claimed),
 * translucent (supported), solid (verified), solid glowing Bridge blue (demonstrated).
 */
export const TRUST_SWATCH: Record<TrustLevel, string> = {
  claimed: "border-2 border-dashed border-muted bg-transparent",
  supported: "border border-accent/60 bg-accent/20",
  verified: "border border-good bg-good",
  demonstrated:
    "border border-mark bg-mark shadow-[0_0_14px_-2px_color-mix(in_srgb,var(--color-mark)_75%,transparent)]",
};

/** Story beats, in the order of the product vision. Section ids double as anchors. */
export const STORY_BEATS = [
  { id: "decode", label: "Decode" },
  { id: "readiness", label: "Readiness" },
  { id: "gap", label: "Gap" },
  { id: "proof", label: "Proof" },
  { id: "progression", label: "Progression" },
] as const;
