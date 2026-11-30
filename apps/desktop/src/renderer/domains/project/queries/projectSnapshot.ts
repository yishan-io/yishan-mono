import { resolveHydratedWorkspaceDisplayMetadata } from "@renderer/domains/workspace";
import type { WorkspaceItem, WorkspaceStatus } from "@renderer/domains/workspace";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getFileName } from "@shared/path/paths";
import type { WorkspaceProjectRecord } from "../projectTypes";
import type { ProjectSnapshot } from "./projectKeys";

/**
 * Maps the daemon's project list into the navigator shape. A project's path
 * comes from its primary workspace; closed workspaces are left out, since
 * the only way one reaches this list is the daemon's local-status overlay of
 * a workspace just closed on this host.
 */
export function toProjectSnapshot(records: ProjectWithWorkspaces[]): ProjectSnapshot {
  const workspacesFromApi = records.flatMap((record) => record.workspaces);
  const preferredWorkspaceByProjectId = new Map<string, WorkspaceRecord>();
  for (const workspace of workspacesFromApi) {
    const projectId = workspace.projectId.trim();
    if (!projectId) continue;
    const existing = preferredWorkspaceByProjectId.get(projectId);
    if (!existing || (workspace.kind === "primary" && existing.kind !== "primary")) {
      preferredWorkspaceByProjectId.set(projectId, workspace);
    }
  }

  const projects = records.map(({ workspaces: _, ...record }) => {
    const preferredWorkspace = preferredWorkspaceByProjectId.get(record.id);
    const path = preferredWorkspace?.localPath?.trim() ?? "";
    return {
      ...record,
      key: record.repoKey ?? record.id,
      name: record.name?.trim() || (path ? getFileName(path) : record.id),
      path,
      missing: !path,
      gitUrl: record.repoUrl ?? "",
      localPath: path,
      worktreePath: path,
      defaultBranch: preferredWorkspace?.branch ?? "",
      // The daemon sends strings where the navigator has unions; the daemon writes only these values.
      sourceType: record.sourceType as WorkspaceProjectRecord["sourceType"],
    } satisfies WorkspaceProjectRecord;
  });

  const projectIds = new Set(projects.map((project) => project.id));
  const workspaces = workspacesFromApi
    .filter((workspace) => projectIds.has(workspace.projectId) && workspace.status !== "closed")
    .map((workspace) => {
      const displayMetadata = resolveHydratedWorkspaceDisplayMetadata(workspace);
      return {
        id: workspace.id,
        createdAt: workspace.createdAt,
        organizationId: workspace.organizationId,
        projectId: workspace.projectId,
        repoId: workspace.projectId,
        name: displayMetadata.name,
        title: displayMetadata.title,
        sourceBranch: workspace.sourceBranch ?? "",
        branch: workspace.branch ?? "",
        summaryId: workspace.id,
        worktreePath: workspace.localPath,
        nodeId: workspace.nodeId,
        kind: workspace.kind === "primary" ? "local" : "managed",
        status: workspace.status as WorkspaceStatus,
        state: workspace.state as WorkspaceItem["state"],
        health: workspace.health as WorkspaceItem["health"],
      } satisfies WorkspaceItem;
    });

  return { projects, workspaces };
}
