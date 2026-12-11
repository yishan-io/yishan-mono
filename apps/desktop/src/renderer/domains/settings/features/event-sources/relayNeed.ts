import type { ConnectionStatus } from "@yishan-io/core/daemon/generated";

/** What is missing for events to reach this computer: they come in through the relay, for a signed-in user. */
export type RelayNeed = "unavailable" | "signIn" | "remoteAccess" | "connection";

/** The first thing missing, or null while events can arrive or it is not known yet. */
export function relayNeedOf(status: ConnectionStatus | undefined, isSignedOut: boolean): RelayNeed | null {
  if (!status) return null;
  if (!status.enabled) return "unavailable";
  if (isSignedOut || status.state === "signedOut") return "signIn";
  if (!status.remoteAccess) return "remoteAccess";
  // A relay that is still connecting for the first time has no error yet.
  return status.state === "connecting" && status.lastError ? "connection" : null;
}
