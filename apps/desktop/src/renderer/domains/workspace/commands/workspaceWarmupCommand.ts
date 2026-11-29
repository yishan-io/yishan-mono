import { sessionStore } from "@renderer/domains/session";
import { workspaceStore } from "../../../domains/workspace/state/workspaceStore";
import { getWorkspaceRpc } from "../daemon/daemonWorkspaceClient";

type WorkspaceOpenProjectEntry = {
  workspaceId: string;
  worktreePath: string;
  projectId: string;
  orgId: string;
  kind?: "folder";
};

type WorkspaceOpenCandidate = {
  id: string;
  projectId?: string;
  repoId?: string;
  worktreePath?: string;
  state?: "active" | "error" | "closing";
  kind?: "managed" | "local" | "folder";
};

export function buildWorkspaceOpenProjectEntries(
  workspaces: WorkspaceOpenCandidate[],
  organizationId: string,
): WorkspaceOpenProjectEntry[] {
  return workspaces.flatMap((workspace) => {
    const projectId = workspace.projectId ?? workspace.repoId ?? "";
    const worktreePath = workspace.worktreePath?.trim() ?? "";
    if (!projectId || !workspace.id || !worktreePath) {
      return [];
    }
    // Error workspaces are close-only: never warm them up, otherwise a
    // successful open would clobber the persisted error state back to active.
    if (workspace.state === "error") {
      return [];
    }
    return [
      {
        workspaceId: workspace.id,
        worktreePath,
        projectId,
        orgId: organizationId,
        ...(workspace.kind === "folder" ? { kind: "folder" as const } : {}),
      },
    ];
  });
}

/** Opens workspace entries only while the caller's optional request fence remains current. */
export async function openWorkspaceEntries(
  entries: WorkspaceOpenProjectEntry[],
  isCurrent: () => boolean = () => true,
): Promise<void> {
  if (entries.length === 0) {
    return;
  }

  try {
    const workspaceRpc = await getWorkspaceRpc();
    if (!isCurrent()) return;
    await workspaceRpc.openProject({ workspaces: entries });
  } catch (error) {
    console.error("[warmup] workspace.openProject failed", error);
  }
}
