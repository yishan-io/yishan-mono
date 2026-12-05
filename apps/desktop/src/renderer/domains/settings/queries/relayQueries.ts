import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

/** How often the relay status is read while it is shown: it changes on its own as the relay reconnects. */
const RELAY_STATUS_POLL_MS = 5_000;

export const relayQueries = {
  /** The daemon's relay connection, which needs a signed-in cloud account. */
  status: (scope: QueryScope) =>
    queryOptions({
      queryKey: [scope, "relay-status"],
      queryFn: () => daemonClient.call("app.relayStatus"),
      refetchInterval: RELAY_STATUS_POLL_MS,
    }),
};
