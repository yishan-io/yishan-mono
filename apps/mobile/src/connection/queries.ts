import { queryOptions } from "@tanstack/react-query";

import { pingDaemon } from "@/connection/connectionActions";
import { daemonQueryKey } from "@/connection/queryKeys";

/** `daemon.ping` through the relay, with its round trip. */
export function daemonPingQueryOptions(nodeId: string) {
  return queryOptions({
    queryKey: [...daemonQueryKey(nodeId), "ping"],
    queryFn: pingDaemon,
  });
}
