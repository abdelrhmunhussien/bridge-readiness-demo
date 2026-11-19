"use client";

import type { Schemas } from "./api/client";

/**
 * Evidence the learner approved outside the CV flow (interview answers today, reviewed
 * projects from a mentor review), kept in this browser tab so the student flow can add
 * it to the `evidence` it sends to /api/score and /api/analyze.
 *
 * Storage: sessionStorage, key `bridge.approvedEvidence.v1`, value `EvidenceItem[]`.
 * Items are stored exactly as the API signed them; the only field changed is
 * `userApproved` (set to true). Nothing is sent to a server from here.
 */

type EvidenceItem = Schemas["EvidenceItem"];

export const APPROVED_EVIDENCE_KEY = "bridge.approvedEvidence.v1";
export const APPROVED_EVIDENCE_EVENT = "bridge:approved-evidence";

function isItem(value: unknown): value is EvidenceItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.claim === "string" && typeof item.signature === "string" &&
    typeof item.sourceType === "string" && typeof item.trustLevel === "string";
}

/** All approved items in this tab; [] when none or storage is blocked. */
export function readApprovedEvidence(): EvidenceItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(APPROVED_EVIDENCE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}

function write(items: EvidenceItem[]): boolean {
  try {
    window.sessionStorage.setItem(APPROVED_EVIDENCE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(APPROVED_EVIDENCE_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** Adds (or replaces by id) an approved copy of the item. False when storage is blocked. */
export function approveEvidence(item: EvidenceItem): boolean {
  const approved: EvidenceItem = { ...item, userApproved: true };
  return write([...readApprovedEvidence().filter((existing) => existing.id !== item.id), approved]);
}

/** Removes the item by id. False when storage is blocked. */
export function unapproveEvidence(id: string): boolean {
  return write(readApprovedEvidence().filter((existing) => existing.id !== id));
}

/** For useSyncExternalStore: re-render when approvals change in this tab. */
export function subscribeApprovedEvidence(listener: () => void): () => void {
  window.addEventListener(APPROVED_EVIDENCE_EVENT, listener);
  return () => window.removeEventListener(APPROVED_EVIDENCE_EVENT, listener);
}

/** A stable snapshot (the stored JSON string) for useSyncExternalStore; parse it with parseApprovedEvidence. */
export function approvedEvidenceSnapshot(): string {
  try {
    return window.sessionStorage.getItem(APPROVED_EVIDENCE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function parseApprovedEvidence(raw: string): EvidenceItem[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}
