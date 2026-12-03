import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const sessionQueries = {
  /** Past pi sessions of a folder. Running chats add to them all the time, so always re-read. */
  history: (scope: QueryScope, cwd: string) =>
    queryOptions({
      queryKey: [scope, "agent-session-history", cwd],
      queryFn: () => daemonClient.call("pi.listSessions", { cwd }),
      staleTime: 0,
      networkMode: "always",
    }),
};
