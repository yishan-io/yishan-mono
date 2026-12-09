import type { QueryClient } from "@tanstack/react-query";
import type { SubscribeDaemonEvent } from "@yishan-io/core/daemon";

import { workspaceQueryKeys } from "@/workspaces/queryKeys";

/**
 * Keeps the workspace queries of one computer current: daemon events mark
 * the data they change as outdated, and the shown queries read it again.
 * Returns the teardown.
 */
export function startWorkspaceEventSync(
  nodeId: string,
  subscribe: SubscribeDaemonEvent,
  queryClient: QueryClient,
): () => void {
  const invalidate = (queryKey: readonly string[]) => void queryClient.invalidateQueries({ queryKey });
  const invalidateSessions = () => {
    invalidate(workspaceQueryKeys.ysSessions(nodeId));
    invalidate(workspaceQueryKeys.terminalSessions(nodeId));
  };
  const invalidateChanges = (workspaceId?: string) => invalidate(workspaceQueryKeys.changes(nodeId, workspaceId));

  const teardowns = [
    subscribe("workspace.snapshot.changed", () => invalidate(workspaceQueryKeys.projects(nodeId))),
    subscribe("workspace.state.changed", () => invalidate(workspaceQueryKeys.projects(nodeId))),
    // An agent's run starts, waits or stops (ys and terminal agents report it this way).
    subscribe("notification.event", (event) => {
      if (event.observerStatus) invalidateSessions();
    }),
    subscribe("terminal.session.changed", () => invalidate(workspaceQueryKeys.terminalSessions(nodeId))),
    subscribe("terminal.agent.changed", () => invalidate(workspaceQueryKeys.terminalSessions(nodeId))),
    subscribe("git.changed", (event) => invalidateChanges(event.workspaceId)),
    subscribe("workspace.files.changed", (event) => invalidateChanges(event.workspaceId)),
    subscribe("workspace.pullRequest.updated", (event) =>
      invalidate(workspaceQueryKeys.pullRequest(nodeId, event.workspaceId)),
    ),
  ];
  return () => {
    for (const teardown of teardowns) teardown();
  };
}
