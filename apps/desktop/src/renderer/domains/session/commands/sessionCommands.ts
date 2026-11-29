import { listOrganizations } from "@renderer/domains/organization";
/**
 * SessionCommands — the public command surface for the Session feature.
 *
 * Owns session bootstrap reads, auth-expiry signaling, and the daemon-info
 * refresh subscription. UI and hooks call these instead of opening transport
 * (api/restClient, api/sessionApi, rpc) directly.
 */
import {
  RestApiError,
  onAuthExpired,
  resetAuthExpiredState as resetAuthExpiredStateFromApi,
} from "../../../api/restClient";
import { sessionStore } from "../../../domains/session/state/sessionStore";
import { getCurrentUser } from "../api/sessionApi";
import { subscribeDaemonConnectionStatus as subscribeDaemonConnectionStatusFromSessionInfra } from "../daemon/daemonSessionProcedures";

/** Loads the session bootstrap payload (user, orgs, preferences). */
export async function getSessionBootstrapData() {
  const [currentUser, organizations] = await Promise.all([getCurrentUser(), listOrganizations()]);
  return { currentUser, organizations };
}

/** Clears the expired-auth flag after a successful re-login. */
export function resetAuthExpiredState(): void {
  resetAuthExpiredStateFromApi();
}

/**
 * Subscribes one listener to auth-expired signals from the REST layer.
 * Returns a teardown.
 */
export function subscribeAuthExpired(listener: () => void): () => void {
  return onAuthExpired(listener);
}

/** Returns true when the error is a 401 auth-expired REST error. */
export function isAuthExpiredError(error: unknown): boolean {
  return error instanceof RestApiError && error.status === 401;
}

/**
 * Subscribes one listener to daemon connection status changes. Returns a
 * teardown. Session owns the transport binding; hooks reflect the state.
 */
export function subscribeDaemonConnectionStatus(
  listener: (status: "connected" | "connecting" | "disconnected") => void,
): () => void {
  return subscribeDaemonConnectionStatusFromSessionInfra(listener);
}
