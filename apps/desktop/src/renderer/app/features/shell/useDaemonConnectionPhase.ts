import { type ConnectionStatus, daemonClient } from "@renderer/transport/daemon";
import { useEffect, useState } from "react";

/**
 * Where the app stands with the daemon: starting before the first connection,
 * unreachable when a first attempt failed (the client keeps trying),
 * connected, or reconnecting after a connection was lost.
 */
export type DaemonConnectionPhase = "starting" | "unreachable" | "connected" | "reconnecting";

/** The phase for a status, given whether the client was ever connected. */
export function connectionPhase(status: ConnectionStatus, wasEverConnected: boolean): DaemonConnectionPhase {
  if (status === "connected") return "connected";
  if (wasEverConnected) return "reconnecting";
  return status === "disconnected" ? "unreachable" : "starting";
}

/** The app's current phase with the daemon. */
export function useDaemonConnectionPhase(): DaemonConnectionPhase {
  const [phase, setPhase] = useState<DaemonConnectionPhase>("starting");
  useEffect(
    () =>
      daemonClient.subscribeConnectionStatus((status) =>
        setPhase(connectionPhase(status, daemonClient.wasEverConnected())),
      ),
    [],
  );
  return phase;
}
