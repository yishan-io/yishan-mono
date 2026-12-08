import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { SubscriptionUsageSnapshot } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

export const subscriptionUsageKeys = {
  list: (scope: QueryScope) => [scope, "subscription-usage"] as const,
};

/** The newest usage of each subscription the daemon tracks; its change event keeps the data current. */
export const subscriptionUsageQueries = {
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: subscriptionUsageKeys.list(scope),
      queryFn: async () => (await daemonClient.call("subscriptionUsage.list")).snapshots,
      networkMode: "always",
    }),
};

/** Puts a changed snapshot in place of its family's one, keeping the others and their order. */
export function replaceSnapshot(
  snapshots: SubscriptionUsageSnapshot[] | undefined,
  changed: SubscriptionUsageSnapshot,
): SubscriptionUsageSnapshot[] {
  const current = snapshots ?? [];
  if (!current.some((snapshot) => snapshot.family === changed.family)) return [...current, changed];
  return current.map((snapshot) => (snapshot.family === changed.family ? changed : snapshot));
}
