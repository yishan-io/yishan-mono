import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { scheduledJobKeys } from "../queries/scheduledJobQueries";

/**
 * Refetches the job list, and the changed job's runs, when the daemon reports a
 * change, so the panel shows what an agent or the scheduler did; returns one
 * teardown. `subscribe` is faked in tests.
 */
export function startScheduledJobEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("scheduledJob.changed", ({ jobId, change }) => {
    const scope = getQueryScope();
    void rendererQueryClient.invalidateQueries({ queryKey: scheduledJobKeys.list(scope) });
    if (change === "deleted") {
      rendererQueryClient.removeQueries({ queryKey: scheduledJobKeys.runs(scope, jobId) });
    } else if (change === "run") {
      void rendererQueryClient.invalidateQueries({ queryKey: scheduledJobKeys.runs(scope, jobId) });
    }
  });
}
