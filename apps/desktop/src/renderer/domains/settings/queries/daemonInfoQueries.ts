import { getDesktopHostBridge } from "@renderer/transport/host/hostBridge";
import { queryOptions } from "@tanstack/react-query";

/** Daemon identity (id, version, WebSocket address) as the main process reports it. */
export const daemonInfoKeys = {
  info: () => ["daemon-info"] as const,
};

export const daemonInfoQueries = {
  /** Always re-read: the daemon may have restarted since the last read. */
  info: () =>
    queryOptions({
      queryKey: daemonInfoKeys.info(),
      queryFn: () => getDesktopHostBridge().daemon.getInfo(),
      staleTime: 0,
    }),
};
