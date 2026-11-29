import { invalidateLocalTaskQueries, refreshLocalTaskContextsForFileChanges } from "@renderer/domains/local-task";
import { subscribeBackendEvent } from "@renderer/events";

/**
 * The one place that maps daemon events to react-query cache updates
 * (ARCHITECTURE.md, "Server Data"). Each Domain owns its keys and exposes an
 * invalidation function; this file only decides which event triggers which.
 * Returns one teardown.
 */
export function startQueryBindings(): () => void {
  const unsubscribers = [
    subscribeBackendEvent("localTask.changed", (event) => {
      if (event.source === "localTaskChanged") void invalidateLocalTaskQueries();
    }),
    // Task Context documents live in the workspace's .my-context tree.
    subscribeBackendEvent("workspace.files.changed", (event) => {
      if (event.source === "workspaceFilesChanged") {
        void refreshLocalTaskContextsForFileChanges(event.payload.changedRelativePaths);
      }
    }),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}
