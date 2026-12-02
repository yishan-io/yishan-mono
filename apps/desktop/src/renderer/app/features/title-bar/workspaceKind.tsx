import { projectPath } from "@renderer/domains/workspace";
import { isFolderWorkspace } from "@renderer/domains/workspace";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { HiCubeTransparent, HiOutlineCube } from "react-icons/hi2";
import { LuFolder } from "react-icons/lu";

/** Resolves the workspace displayed as local in the left pane for a project. */
export function resolvePrimaryWorkspaceId(project: ProjectWithWorkspaces | undefined, workspaces: WorkspaceRecord[]) {
  const preferredProjectPath = project ? projectPath(project) : "";
  if (!project || !preferredProjectPath) {
    return undefined;
  }

  return workspaces.find(
    (workspace) =>
      workspace.projectId === project.id &&
      workspace.kind !== "primary" &&
      workspace.localPath === preferredProjectPath,
  )?.id;
}

/** Renders the same workspace kind icon used by left-pane workspace rows. */
export function renderWorkspaceKindIcon(
  workspace: WorkspaceRecord | undefined,
  isPrimaryWorkspace: boolean,
  size: number,
) {
  if (isFolderWorkspace(workspace)) {
    return <LuFolder size={size} />;
  }

  if (workspace?.kind === "primary" || isPrimaryWorkspace) {
    return <HiOutlineCube size={size} />;
  }

  return <HiCubeTransparent size={size} />;
}
