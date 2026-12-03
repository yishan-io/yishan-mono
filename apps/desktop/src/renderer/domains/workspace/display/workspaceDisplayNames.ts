import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getFileName } from "@shared/path/paths";

export const LOCAL_WORKSPACE_DISPLAY_NAME = "local";
const DEFAULT_MANAGED_WORKSPACE_DISPLAY_NAME = "workspace";

type DisplayInput = Pick<WorkspaceRecord, "kind" | "branch" | "localPath" | "name">;

/** Resolves the display name and title of a workspace row. */
export function resolveHydratedWorkspaceDisplayMetadata(workspace: DisplayInput): { name: string; title: string } {
  const chosenName = workspace.name?.trim();
  if (chosenName) return { name: chosenName, title: chosenName };
  if (workspace.kind === "primary") {
    return {
      name: LOCAL_WORKSPACE_DISPLAY_NAME,
      title: LOCAL_WORKSPACE_DISPLAY_NAME,
    };
  }

  const path = workspace.localPath?.trim() ?? "";
  if (workspace.kind === "folder") {
    const folderName = getFileName(path) || path;
    return { name: folderName, title: folderName };
  }

  const branchDisplayName = workspace.branch?.trim() || DEFAULT_MANAGED_WORKSPACE_DISPLAY_NAME;
  const pathDisplayName = getFileName(path);

  return {
    name: branchDisplayName,
    title: pathDisplayName || branchDisplayName,
  };
}

/** The display name of a workspace row. */
export function workspaceName(workspace: DisplayInput): string {
  return resolveHydratedWorkspaceDisplayMetadata(workspace).name;
}

/** The display title of a workspace row. */
export function workspaceTitle(workspace: DisplayInput): string {
  return resolveHydratedWorkspaceDisplayMetadata(workspace).title;
}

/** Resolves the left-pane row label for a workspace. */
export function resolveWorkspaceListDisplayName(
  workspace: DisplayInput & Pick<WorkspaceRecord, "id">,
  localDisplayWorkspaceId: string,
): string {
  if (workspace.kind === "primary" || localDisplayWorkspaceId === workspace.id) {
    return LOCAL_WORKSPACE_DISPLAY_NAME;
  }

  return workspaceTitle(workspace);
}
