import { sessionStore } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { resolveWorkspaceProjectId } from "../workspaceTypes";

type WorkspaceOpenProjectEntry = {
  workspaceId: string;
  worktreePath: string;
  projectId: string;
  orgId: string;
  kind?: "folder";
};

type WorkspaceOpenCandidate = Pick<WorkspaceRecord, "id" | "projectId" | "localPath" | "kind"> &
  Partial<Pick<WorkspaceRecord, "state">>;

export function buildWorkspaceOpenProjectEntries(
  workspaces: WorkspaceOpenCandidate[],
  organizationId: string,
): WorkspaceOpenProjectEntry[] {
  return workspaces.flatMap((workspace) => {
    const projectId = resolveWorkspaceProjectId(workspace);
    const worktreePath = workspace.localPath;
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
    if (!isCurrent()) return;
    await daemonClient.call("workspace.openProject", { workspaces: entries });
  } catch (error) {
    console.error("[warmup] workspace.openProject failed", error);
  }
}
