import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { localTaskKeys } from "../queries/localTaskQueries";

/**
 * Refetches Local Task data when the daemon reports a change, Task Context documents included: the daemon reports
 * each one it writes. Returns one teardown; `subscribe` is faked in tests.
 */
export function startLocalTaskEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("localTask.changed", () => {
    void rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.all(getQueryScope()) });
  });
}
