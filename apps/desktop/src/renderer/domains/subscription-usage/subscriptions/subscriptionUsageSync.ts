import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import type { SubscriptionUsageSnapshot } from "@shared/contracts/generated/daemon";
import { replaceSnapshot, subscriptionUsageKeys } from "../queries/subscriptionUsageQueries";

/** Keeps the cached subscription usage in step with the daemon's snapshots. */
export function startSubscriptionUsageSync(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("subscriptionUsage.snapshot.changed", (snapshot) => {
      const key = subscriptionUsageKeys.list(getQueryScope());
      rendererQueryClient.setQueryData<SubscriptionUsageSnapshot[]>(key, (current) =>
        replaceSnapshot(current, snapshot),
      );
    }),
    // What changed while there was no connection was not reported.
    daemonClient.subscribeConnectionStatus((status) => {
      if (status !== "connected") return;
      void rendererQueryClient.invalidateQueries({ queryKey: subscriptionUsageKeys.list(getQueryScope()) });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
