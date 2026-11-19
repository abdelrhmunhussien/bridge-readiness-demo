"use client";

// Placeholder. The trust/people agent replaces this file with the real save and share bar.
// It is mounted by components/bridge/ReportView.tsx, right under the report header.

import type { CandidateProfile, CriterionLink, EvidenceItem } from "../../../lib/contract";

export type SaveShareBarProps = {
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];
  links: CriterionLink[];
};

export default function SaveShareBar(props: SaveShareBarProps) {
  void props;
  return null;
}
