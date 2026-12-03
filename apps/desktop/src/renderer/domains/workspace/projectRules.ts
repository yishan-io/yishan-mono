import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";

/** The workspace a project's path and default branch come from: its primary one, else the first. */
export function projectPrimaryWorkspace(
  project: Pick<ProjectWithWorkspaces, "workspaces">,
): WorkspaceRecord | undefined {
  return project.workspaces.find((workspace) => workspace.kind === "primary") ?? project.workspaces[0];
}

/** The project's checkout path ("" when it has none, which is when the project is missing). */
export function projectPath(project: Pick<ProjectWithWorkspaces, "workspaces">): string {
  return projectPrimaryWorkspace(project)?.localPath ?? "";
}

/** The branch checked out in the project's primary workspace ("" when unknown). */
export function projectDefaultBranch(project: Pick<ProjectWithWorkspaces, "workspaces">): string {
  return projectPrimaryWorkspace(project)?.branch ?? "";
}
