import { sessionStore } from "@renderer/domains/session";
import { daemonInfoQueries } from "@renderer/domains/settings";
import { subscribeDaemonConnectionStatus } from "@renderer/transport/daemon/daemonEvents";
import { fetchLatestQuery } from "../../queryClient";

/**
 * Daemon identity refresh runtime: whenever the daemon WebSocket connects,
 * reads the daemon's identity again (through the daemon info query, so the
 * daemon settings view sees it too) and records its id and version in the
 * session.
 */
async function refreshDaemonIdentity(): Promise<void> {
  try {
    const info = await fetchLatestQuery(daemonInfoQueries.info());
    sessionStore.getState().setDaemonInfo({ daemonId: info.daemonId, daemonVersion: info.version });
  } catch (error) {
    console.error("[daemonIdentity] Failed to read the daemon identity after connecting", error);
  }
}

/**
 * Starts the daemon identity refresh runtime: refreshes on every daemon
 * connection. Returns one teardown.
 */
export function startDaemonIdentityRuntime(): () => void {
  return subscribeDaemonConnectionStatus((status) => {
    if (status === "connected") {
      void refreshDaemonIdentity();
    }
  });
}
