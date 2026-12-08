import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** How often the relay status is read while it is shown: it changes on its own as the relay reconnects. */
const RELAY_STATUS_POLL_MS = 5_000;

export const relayKeys = {
  status: (scope: QueryScope) => [scope, "relay-status"] as const,
};

export const relayQueries = {
  /** The remote access setting and the daemon's relay connection. */
  status: (scope: QueryScope) =>
    queryOptions({
      queryKey: relayKeys.status(scope),
      queryFn: () => daemonClient.call("app.relayStatus"),
      refetchInterval: RELAY_STATUS_POLL_MS,
    }),
};
