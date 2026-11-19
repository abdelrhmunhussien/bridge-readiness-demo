"use client";

import { Award } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { issueBadge, type ApiError, type Schemas } from "../../../lib/api/client";
import { useSession } from "../../../lib/auth/session";
import { useT } from "../brand/i18n";
import { ApiErrorNotice, BTN_SECONDARY, LINK } from "./ui";

type State =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "issued"; badge: Schemas["BadgePage"] }
  | { kind: "refused"; reason: string }
  | { kind: "error"; error: ApiError };

/**
 * "Issue pilot badge" for one criterion. The API decides eligibility; when it refuses,
 * its `reason` is shown exactly (for example `not_backed_by_cv`). Evidence and links are
 * sent back exactly as received, signatures untouched. Hidden when signed out.
 */
export default function IssueBadgeButton({
  roleId,
  criterionId,
  evidence,
  links,
}: {
  roleId: string;
  criterionId: string;
  evidence: Schemas["EvidenceItem"][];
  links: Schemas["CriterionLink"][];
}) {
  const t = useT();
  const session = useSession();
  const [state, setState] = useState<State>({ kind: "idle" });

  if (session.status !== "signed-in") return null;

  async function onIssue() {
    setState({ kind: "busy" });
    const result = await issueBadge({ type: "skill_evidence", roleId, criterionId, evidence, links });
    if (result.error) return setState({ kind: "error", error: result.error });
    const { issued, reason, badge } = result.data;
    if (issued && badge) return setState({ kind: "issued", badge });
    setState({ kind: "refused", reason: reason ?? t("The badge was not issued.") });
  }

  if (state.kind === "issued") {
    return (
      <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-good">
        <Award aria-hidden className="h-4 w-4" />
        {t("Pilot badge issued.")}{" "}
        <Link href={`/badges/${encodeURIComponent(state.badge.id)}`} className={LINK}>{t("Open badge page")}</Link>
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={onIssue} disabled={state.kind === "busy"} aria-busy={state.kind === "busy"} className={BTN_SECONDARY}>
        <Award aria-hidden className="h-4 w-4" />
        {state.kind === "busy" ? t("Checking…") : t("Issue pilot badge")}
      </button>
      {state.kind === "refused" && (
        <p role="status" dir="auto" className="text-sm text-muted">{state.reason}</p>
      )}
      {state.kind === "error" && <ApiErrorNotice error={state.error} />}
    </div>
  );
}
