import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { queryOptions } from "@tanstack/react-query";

/** Daemon identity (id, version, WebSocket address) as the main process reports it. */
export const daemonInfoKeys = {
  info: () => ["daemon-info"] as const,
  appVersion: () => ["app-version"] as const,
};

export const daemonInfoQueries = {
  /** Always re-read: the daemon may have restarted since the last read. */
  info: () =>
    queryOptions({
      queryKey: daemonInfoKeys.info(),
      queryFn: () => getDesktopHostBridge().daemon.getInfo(),
      staleTime: 0,
    }),

  /** The desktop app's own version, which the daemon's is compared with. */
  appVersion: () =>
    queryOptions({
      queryKey: daemonInfoKeys.appVersion(),
      queryFn: () => getDesktopHostBridge().app.getVersion(),
      staleTime: Number.POSITIVE_INFINITY,
    }),
};
