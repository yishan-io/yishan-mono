import type { ConnectionStatus } from "@yishan-io/core/daemon";
import type { RelayNodeStatus } from "@yishan-io/core/relay";

/**
 * What the app shows about the connection to the chosen computer:
 * - `connecting`: no socket to the relay yet, or waiting for the relay to say whether the computer is there;
 * - `connected`: the daemon answers through the relay;
 * - `offline`: the relay is reachable but the computer's daemon is not connected;
 * - `signInAgain`: the sign-in expired, so the app stopped trying.
 */
export type ConnectionState = "connecting" | "connected" | "offline" | "signInAgain";

/** What the connection state is derived from. */
export type ConnectionInputs = {
  socketStatus: ConnectionStatus;
  /** The last `relay.nodeStatus` on the current socket; null before the first one. */
  nodeStatus: RelayNodeStatus | null;
  sessionExpired: boolean;
};

/** Derives the connection state shown to the user. */
export function deriveConnectionState(inputs: ConnectionInputs): ConnectionState {
  if (inputs.sessionExpired) {
    return "signInAgain";
  }
  if (inputs.socketStatus !== "connected" || inputs.nodeStatus === null) {
    return "connecting";
  }
  return inputs.nodeStatus === "online" ? "connected" : "offline";
}
