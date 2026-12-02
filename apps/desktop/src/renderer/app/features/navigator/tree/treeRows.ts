import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import type { TreeProject, TreeRow, TreeWorkspace } from "./types";

type TreeRowsInput = {
  projects: TreeProject[];
  workspaces: TreeWorkspace[];
  foldedProjectIds: string[];
  localFoldersLabel: string;
};

/** Flattens the projects and their workspaces into the visible rows. */
export function buildTreeRows({ projects, workspaces, foldedProjectIds, localFoldersLabel }: TreeRowsInput): TreeRow[] {
  const workspacesByProjectId = new Map<string, TreeWorkspace[]>();
  for (const workspace of workspaces) {
    const siblings = workspacesByProjectId.get(workspace.projectId);
    if (siblings) siblings.push(workspace);
    else workspacesByProjectId.set(workspace.projectId, [workspace]);
  }

  // Local folders belong to no project: they get a group row of their own, which the project filter never hides.
  const groups = workspacesByProjectId.has(LOCAL_FOLDER_PROJECT_ID)
    ? [...projects, { ...LOCAL_FOLDER_GROUP, name: localFoldersLabel }]
    : projects;

  return groups.flatMap((project): TreeRow[] => {
    const children = workspacesByProjectId.get(project.id) ?? [];
    const isExpanded = !foldedProjectIds.includes(project.id);
    const row: TreeRow = {
      kind: "project",
      id: `project:${project.id}`,
      parentId: null,
      depth: 0,
      hasChildren: children.length > 0,
      isExpanded,
      project,
    };
    return isExpanded ? [row, ...children.map((workspace) => toWorkspaceRow(workspace, row.id))] : [row];
  });
}

const LOCAL_FOLDER_GROUP = {
  id: LOCAL_FOLDER_PROJECT_ID,
  supportsGitFeatures: false,
  isLocalFolderGroup: true,
};

function toWorkspaceRow(workspace: TreeWorkspace, parentId: string): TreeRow {
  return {
    kind: "workspace",
    id: `workspace:${workspace.id}`,
    parentId,
    depth: 1,
    hasChildren: false,
    isExpanded: false,
    workspace,
  };
}
