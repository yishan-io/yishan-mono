import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { pointKeys } from "../queries/pointQueries";

/** Re-reads a chat's points when its list changes or starts or stops updating. */
export function startPointSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("points.changed", ({ sessionId }) => {
      void rendererQueryClient.invalidateQueries({ queryKey: pointKeys.list(getQueryScope(), sessionId) });
    }),
    // What changed while there was no connection was not reported.
    daemonClient.subscribeConnectionStatus((status) => {
      if (status !== "connected") return;
      void rendererQueryClient.invalidateQueries({ queryKey: pointKeys.all(getQueryScope()) });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
