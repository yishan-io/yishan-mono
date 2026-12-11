import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { automationKeys } from "../queries/automationQueries";

/**
 * Refetches the automation list, and the changed automation's runs, when the daemon reports a change, so the panel
 * shows what an agent or the hub did; returns one teardown. `subscribe` is faked in tests.
 */
export function startAutomationEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("automation.changed", ({ automationId, change }) => {
    const scope = getQueryScope();
    void rendererQueryClient.invalidateQueries({ queryKey: automationKeys.list(scope) });
    if (change === "deleted") {
      rendererQueryClient.removeQueries({ queryKey: automationKeys.runs(scope, automationId) });
    } else if (change === "run") {
      void rendererQueryClient.invalidateQueries({ queryKey: automationKeys.runs(scope, automationId) });
    }
  });
}
