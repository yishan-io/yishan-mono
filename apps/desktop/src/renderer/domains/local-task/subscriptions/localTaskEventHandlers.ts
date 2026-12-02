import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { invalidateLocalTaskQueries, refreshLocalTaskContextsForFileChanges } from "../commands/localTaskCommands";

/** Refetches Local Task data when the daemon reports a change; returns one teardown. `subscribe` is faked in tests. */
export function startLocalTaskEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("localTask.changed", () => {
      void invalidateLocalTaskQueries();
    }),
    // Task Context documents live in the workspace's .my-context tree.
    subscribe("workspace.files.changed", (payload) => {
      void refreshLocalTaskContextsForFileChanges(payload.changedRelativePaths);
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
