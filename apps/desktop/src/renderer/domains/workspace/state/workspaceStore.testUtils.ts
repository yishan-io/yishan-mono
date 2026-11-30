import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { projectKeys } from "../../project/queries/projectKeys";
import { buildProject } from "../../project/state/projectStore.testUtils";
import { isFolderWorkspace } from "../local-folder/localFolder";
import { workspaceKeys } from "../queries/workspaceQueries";

/** A daemon workspace row with defaults for what a test does not care about. */
export function buildWorkspace(overrides: Partial<WorkspaceRecord> & { id: string }): WorkspaceRecord {
  return {
    organizationId: "",
    projectId: "",
    nodeId: "",
    kind: "worktree",
    status: "active",
    localPath: "",
    state: "active",
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

/**
 * Test seeding for workspace data. Writes the cached data of the current
 * session scope that the workspace lookups read: project workspaces into
 * their cached projects (a project the test did not seed is added hidden, so
 * its workspaces show), local folders into the folder query.
 */
export function seedWorkspaces(workspaces: Array<Partial<WorkspaceRecord> & { id: string }>): void {
  const scope = getQueryScope();
  const records = workspaces.map((workspace) => buildWorkspace(workspace));
  const folders = records.filter((workspace) => isFolderWorkspace(workspace));
  const projectWorkspaces = records.filter((workspace) => !isFolderWorkspace(workspace));
  const existing =
    rendererQueryClient.getQueryData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(scope)) ?? [];
  const projects: ProjectWithWorkspaces[] = existing.map((project) => ({
    ...project,
    workspaces: projectWorkspaces.filter((workspace) => workspace.projectId === project.id),
  }));
  for (const projectId of new Set(projectWorkspaces.map((workspace) => workspace.projectId))) {
    if (projects.some((project) => project.id === projectId)) continue;
    projects.push(
      buildProject({
        id: projectId,
        hidden: true,
        workspaces: projectWorkspaces.filter((workspace) => workspace.projectId === projectId),
      }),
    );
  }
  rendererQueryClient.setQueryData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(scope), projects);
  rendererQueryClient.setQueryData<WorkspaceRecord[]>(workspaceKeys.localFolders(scope), folders);
}

/** Clears seeded workspaces. */
export function resetSeededWorkspaces(): void {
  seedWorkspaces([]);
}
