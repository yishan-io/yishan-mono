import { sessionStore } from "./state/sessionStore";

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

/** Reads the current QueryScope outside React (commands, event bindings). */
export function getQueryScope(): QueryScope {
  return toQueryScope(sessionStore.getState());
}
