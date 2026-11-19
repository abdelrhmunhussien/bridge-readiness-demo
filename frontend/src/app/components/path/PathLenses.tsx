"use client";

// The two lenses ("Fits you now", "Moves you toward your target"), reusing RoleLenses.
// The role list for the target picker comes from GET /api/roles. Experienced roles are
// never in "Fits you now": the API removes them and RoleLenses shows the list as returned.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { listRoles, type ApiError } from "../../../lib/api/client";
import RoleLenses, { type CurrentAnalysis } from "../bridge/RoleLenses";
import { RoleListSkeleton } from "../bridge/RoleList";
import { ApiErrorNote, safeCall, type ApiRole } from "../bridge/flow";
import T from "../brand/T";
import { ANALYSE_HREF, pickForAnalysis } from "./BridgeExtends";
import { SectionHeading } from "./ui";

type Roles = { status: "loading" } | { status: "ready"; roles: ApiRole[] } | { status: "error"; error: ApiError };

export default function PathLenses({
  current,
  targetRoleId,
  onTargetChange,
}: {
  current: CurrentAnalysis;
  targetRoleId: string | null;
  onTargetChange: (roleId: string | null) => void;
}) {
  const router = useRouter();
  const [roles, setRoles] = useState<Roles>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      setRoles({ status: "loading" });
      const result = await safeCall(() => listRoles({ signal: ctrl.signal }));
      if (!result) return;
      setRoles(result.error ? { status: "error", error: result.error } : { status: "ready", roles: result.data.roles });
    })();
    return () => ctrl.abort();
  }, [attempt]);

  return (
    <section aria-labelledby="path-lenses-heading">
      <SectionHeading id="path-lenses-heading" step={5} title="Two ways to look at your next role">
        <T>Picking a role opens its report, built from the same approved evidence.</T>
      </SectionHeading>
      <div className="mt-5">
        {roles.status === "loading" && <RoleListSkeleton />}
        {roles.status === "error" && <ApiErrorNote error={roles.error} onRetry={() => setAttempt((n) => n + 1)} />}
        {roles.status === "ready" && (
          <RoleLenses
            roles={roles.roles}
            current={current}
            targetRoleId={targetRoleId}
            onTargetChange={onTargetChange}
            onPick={(role) => {
              pickForAnalysis(role.roleId);
              router.push(ANALYSE_HREF);
            }}
          />
        )}
      </div>
    </section>
  );
}
