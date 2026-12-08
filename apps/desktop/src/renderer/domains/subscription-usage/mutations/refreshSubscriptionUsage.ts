import type { QueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { subscriptionUsageKeys } from "../queries/subscriptionUsageQueries";

/** Claude Code's /usage can take a while to answer, and the daemon checks every subscription in turn. */
const REFRESH_TIMEOUT_MS = 90_000;

/** Checks every subscription now and caches what the daemon read. */
export async function refreshSubscriptionUsage(scope: QueryScope): Promise<void> {
  const { snapshots } = await daemonClient.call("subscriptionUsage.refresh", undefined, REFRESH_TIMEOUT_MS);
  rendererQueryClient.setQueryData(subscriptionUsageKeys.list(scope), snapshots);
}
