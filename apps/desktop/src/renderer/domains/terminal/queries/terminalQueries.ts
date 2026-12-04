import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** What the daemon's terminals run; its events keep the data current. */
export const terminalQueries = {
  key: ["terminal"] as const,

  /** Every running session, whether or not the renderer shows it. */
  sessions: () =>
    queryOptions({
      queryKey: [...terminalQueries.key, "sessions"],
      queryFn: () => daemonClient.call("terminal.listSessions", {}),
      networkMode: "always",
    }),

  /** The ports that programs in terminals listen on. */
  ports: () =>
    queryOptions({
      queryKey: [...terminalQueries.key, "ports"],
      queryFn: () => daemonClient.call("terminal.listDetectedPorts"),
      networkMode: "always",
    }),
};
