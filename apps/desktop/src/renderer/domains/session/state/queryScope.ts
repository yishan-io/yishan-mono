import { useMemo } from "react";
import { sessionStore } from "./sessionStore";

/**
 * Where daemon data comes from. Every react-query key for daemon data starts
 * with a QueryScope, so another daemon never serves this one's cached rows.
 */
export type QueryScope = {
  daemonId: string | null;
};

/** Builds a QueryScope from a daemon id; an empty one becomes null. */
export function toQueryScope(daemonId: string | undefined): QueryScope {
  return { daemonId: daemonId?.trim() || null };
}

/** Reads the current QueryScope outside React. */
export function getQueryScope(): QueryScope {
  return toQueryScope(sessionStore.getState().daemonId);
}

/** Subscribes to the current QueryScope; the object is stable while it is unchanged. */
export function useQueryScope(): QueryScope {
  const daemonId = sessionStore((state) => state.daemonId);
  return useMemo(() => toQueryScope(daemonId), [daemonId]);
}

/**
 * Watches the scope while a mutation runs: `isCurrent` turns false for good
 * when the daemon changes, even if it changes back. Call `dispose` when it ends.
 */
export function trackQueryScope() {
  const scope = getQueryScope();
  let isCurrent = true;
  const dispose = sessionStore.subscribe(() => {
    if (getQueryScope().daemonId !== scope.daemonId) isCurrent = false;
  });
  return { isCurrent: () => isCurrent, dispose };
}
