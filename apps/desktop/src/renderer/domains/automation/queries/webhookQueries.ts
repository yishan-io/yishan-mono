import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const webhookKeys = {
  list: (scope: QueryScope) => [scope, "webhook", "list"] as const,
  recentTypes: (scope: QueryScope, webhookIds: string[]) => [scope, "webhook", "recentTypes", webhookIds] as const,
};

export const webhookQueries = {
  /** The webhooks of this computer, without their secrets. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: webhookKeys.list(scope),
      queryFn: () => daemonClient.call("webhook.list"),
    }),
  /** The event types the webhooks received lately, newest first; read again for each form, as requests come in. */
  recentTypes: (scope: QueryScope, webhookIds: string[]) =>
    queryOptions({
      queryKey: webhookKeys.recentTypes(scope, webhookIds),
      queryFn: () => daemonClient.call("webhook.recentTypes", { webhookIds }),
      enabled: webhookIds.length > 0,
      staleTime: 0,
    }),
};
