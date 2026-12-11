import { useQueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Webhook } from "@yishan-io/core/daemon/generated";
import { webhookKeys, webhookQueries } from "../queries/webhookQueries";

/** The webhooks of this computer. */
export function useWebhooksQuery() {
  return useQuery(webhookQueries.list(useQueryScope()));
}

/** The event types the webhooks received lately. */
export function useWebhookRecentTypesQuery(webhookIds: string[]) {
  return useQuery(webhookQueries.recentTypes(useQueryScope(), webhookIds));
}

/** Creates a webhook. The result holds its secret, which is never readable again. */
export function useCreateWebhook() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    // The secret goes with the dialog that shows it, not into a cache that outlives it.
    gcTime: 0,
    mutationFn: (label: string) => daemonClient.call("webhook.create", { label }),
    onSuccess: ({ webhook }) =>
      queryClient.setQueryData(webhookKeys.list(scope), (webhooks: Webhook[] | undefined) =>
        webhooks ? [...webhooks, webhook] : undefined,
      ),
  });
}

/** Revokes a webhook: its URL stops working at once. */
export function useRevokeWebhook() {
  const scope = useQueryScope();
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: (webhookId: string) => daemonClient.call("webhook.revoke", { webhookId }),
    onSuccess: (_result, webhookId) =>
      queryClient.setQueryData(webhookKeys.list(scope), (webhooks: Webhook[] | undefined) =>
        webhooks?.filter((webhook) => webhook.id !== webhookId),
      ),
  });
}
