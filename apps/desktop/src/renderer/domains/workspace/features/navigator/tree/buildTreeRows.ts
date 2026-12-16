import type { TreeProject, TreeRow, TreeWorkspace } from "./types";

type TreeRowsInput = {
  projects: TreeProject[];
  workspaces: TreeWorkspace[];
  foldedProjectIds: string[];
};

/** Flattens the projects and their workspaces into the visible rows. A folder project is one row, without children. */
export function buildTreeRows({ projects, workspaces, foldedProjectIds }: TreeRowsInput): TreeRow[] {
  const workspacesByProjectId = new Map<string, TreeWorkspace[]>();
  for (const workspace of workspaces) {
    const siblings = workspacesByProjectId.get(workspace.projectId);
    if (siblings) siblings.push(workspace);
    else workspacesByProjectId.set(workspace.projectId, [workspace]);
  }

  return projects.flatMap((project): TreeRow[] => {
    const children = project.folderWorkspace ? [] : (workspacesByProjectId.get(project.id) ?? []);
    const isExpanded = !foldedProjectIds.includes(project.id);
    const row: TreeRow = {
      kind: "project",
      id: `project:${project.id}`,
      parentId: null,
      depth: 0,
      hasChildren: children.length > 0,
      isExpanded,
      project,
      workspaceCount: children.length,
    };
    return isExpanded ? [row, ...children.map((workspace) => toWorkspaceRow(workspace, row.id))] : [row];
  });
}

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
