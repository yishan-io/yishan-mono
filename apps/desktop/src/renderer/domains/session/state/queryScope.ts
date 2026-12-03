import { useMemo } from "react";
import { sessionStore } from "./sessionStore";

/**
 * Who and where daemon data belongs to. Every react-query key for daemon data
 * starts with a QueryScope, so switching user, daemon or organization never
 * serves another scope's cached rows.
 */
export type QueryScope = {
  userId: string | null;
  daemonId: string | null;
  organizationId: string | null;
};

type ScopeSource = {
  currentUser: { id: string } | null;
  daemonId?: string;
  selectedOrganizationId?: string;
};

/** Builds a QueryScope from session state; empty values become null. */
export function toQueryScope(state: ScopeSource): QueryScope {
  return {
    userId: state.currentUser?.id || null,
    daemonId: state.daemonId?.trim() || null,
    organizationId: state.selectedOrganizationId?.trim() || null,
  };
}

/** Reads the current QueryScope outside React. */
export function getQueryScope(): QueryScope {
  return toQueryScope(sessionStore.getState());
}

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

/**
 * Watches the scope while a mutation runs: `isCurrent` turns false for good
 * when the user, organization or daemon changes, even if it changes back.
 * Call `dispose` when it ends.
 */
export function trackQueryScope() {
  const scope = getQueryScope();
  let isCurrent = true;
  const dispose = sessionStore.subscribe(() => {
    const { userId, daemonId, organizationId } = getQueryScope();
    if (userId !== scope.userId || daemonId !== scope.daemonId || organizationId !== scope.organizationId)
      isCurrent = false;
  });
  return { organizationId: scope.organizationId, isCurrent: () => isCurrent, dispose };
}
