import { sessionStore } from "@renderer/domains/session";
import { daemonInfoQueries } from "@renderer/domains/settings";
import { fetchLatestQuery } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";

/** Reads the daemon's identity through the daemon info query, so the daemon settings view sees it too. */
async function refreshDaemonIdentity(): Promise<void> {
  try {
    const info = await fetchLatestQuery(daemonInfoQueries.info());
    sessionStore.getState().setDaemonId(info.daemonId);
  } catch (error) {
    console.error("[daemonIdentity] Failed to read the daemon identity after connecting", error);
  }
}

/** Reads the daemon's identity again on every daemon connection, and records its id in the session; returns one teardown. */
export function startDaemonIdentitySync(): () => void {
  return daemonClient.subscribeConnectionStatus((status) => {
    if (status === "connected") {
      void refreshDaemonIdentity();
    }
  });
}
