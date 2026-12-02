import { invalidateLocalTaskQueries, refreshLocalTaskContextsForFileChanges } from "@renderer/domains/local-task";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/daemonEvents";

/**
 * The one place that maps daemon events to react-query cache updates
 * (ARCHITECTURE.md, "Server Data"). Each Domain owns its keys and exposes an
 * invalidation function; this file only decides which event triggers which.
 * Returns one teardown.
 */
export function startQueryBindings(): () => void {
  const unsubscribers = [
    subscribeDaemonEvent("localTask.changed", () => {
      void invalidateLocalTaskQueries();
    }),
    // Task Context documents live in the workspace's .my-context tree.
    subscribeDaemonEvent("workspace.files.changed", (payload) => {
      void refreshLocalTaskContextsForFileChanges(payload.changedRelativePaths);
    }),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}
