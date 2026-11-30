import { useMemo } from "react";
import { type QueryScope, toQueryScope } from "../queryScope";
import { sessionStore } from "../state/sessionStore";

/** Subscribes to the current QueryScope; the object is stable while it is unchanged. */
export function useQueryScope(): QueryScope {
  const userId = sessionStore((state) => state.currentUser?.id);
  const daemonId = sessionStore((state) => state.daemonId);
  const selectedOrganizationId = sessionStore((state) => state.selectedOrganizationId);
  return useMemo(
    () => toQueryScope({ currentUser: userId ? { id: userId } : null, daemonId, selectedOrganizationId }),
    [userId, daemonId, selectedOrganizationId],
  );
}
