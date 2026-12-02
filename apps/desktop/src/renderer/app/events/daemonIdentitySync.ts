import { sessionStore } from "@renderer/domains/session";
import { daemonInfoQueries } from "@renderer/domains/settings";
import { fetchLatestQuery } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";

/** Reads the daemon's identity through the daemon info query, so the daemon settings view sees it too. */
async function refreshDaemonIdentity(): Promise<void> {
  try {
    const info = await fetchLatestQuery(daemonInfoQueries.info());
    sessionStore.getState().setDaemonInfo({ daemonId: info.daemonId, daemonVersion: info.version });
  } catch (error) {
    console.error("[daemonIdentity] Failed to read the daemon identity after connecting", error);
  }
}

/** Records the daemon's id and version in the session on every daemon connection; returns one teardown. */
export function startDaemonIdentitySync(): () => void {
  return daemonClient.subscribeConnectionStatus((status) => {
    if (status === "connected") {
      void refreshDaemonIdentity();
    }
  });
}
