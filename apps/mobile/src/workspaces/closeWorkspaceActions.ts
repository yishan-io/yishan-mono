import { getDaemonClient } from "@/connection/connectionActions";
import { queryClient } from "@/queryClient";
import { useWorkspaceStore } from "@/state/workspaceStore";
import type { DrawerProject } from "@/workspaces/drawerSections";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";
import { openWorkspace } from "@/workspaces/workspaceActions";

/** The workspace to show once one closes: the one before it in the drawer, else the one after. */
export function neighbourWorkspace(projects: DrawerProject[], workspaceId: string): string | null {
  const ids = projects.flatMap((project) => project.workspaces.map((workspace) => workspace.id));
  const index = ids.indexOf(workspaceId);
  if (index < 0) return null;
  return ids[index - 1] ?? ids[index + 1] ?? null;
}

/**
 * Closes a workspace as the desktop does: its worktree goes even with changes, and its branch too when asked. The
 * shown workspace moves to its neighbour first, or to none with the drawer open.
 */
export async function closeWorkspace(
  nodeId: string,
  projects: DrawerProject[],
  workspaceId: string,
  removeBranch: boolean,
): Promise<void> {
  if (useWorkspaceStore.getState().workspaceId === workspaceId) {
    const next = neighbourWorkspace(projects, workspaceId);
    if (next) await openWorkspace(nodeId, next);
    else useWorkspaceStore.getState().showWorkspace(null, true);
  }
  try {
    await getDaemonClient().call("workspace.close", {
      workspaceId,
      removeBranch,
      forceWorktree: true,
      forceBranch: true,
    });
  } finally {
    await queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.projects(nodeId) });
  }
}
