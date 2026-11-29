import { queryOptions } from "@tanstack/react-query";
import { getDaemonInfo } from "../host/daemonHost";

/** Daemon identity (id, version, WebSocket address) as the main process reports it. */
export const daemonInfoKeys = {
  info: () => ["daemon-info"] as const,
};

export const daemonInfoQueries = {
  /** Always re-read: the daemon may have restarted since the last read. */
  info: () => queryOptions({ queryKey: daemonInfoKeys.info(), queryFn: getDaemonInfo, staleTime: 0 }),
};
