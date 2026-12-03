import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { describe, expect, it } from "vitest";
import { buildTreeRows } from "./buildTreeRows";
import type { TreeProject, TreeWorkspace } from "./types";

const folders: TreeWorkspace[] = [
  { id: "folder-1", name: "My Project", projectId: LOCAL_FOLDER_PROJECT_ID, isLocalFolder: true },
  { id: "folder-2", name: "Notes", projectId: LOCAL_FOLDER_PROJECT_ID, isLocalFolder: true },
];

function build(workspaces: TreeWorkspace[], projects: TreeProject[] = [], foldedProjectIds: string[] = []) {
  return buildTreeRows({ projects, workspaces, foldedProjectIds, localFoldersLabel: "Local Folders" });
}

describe("buildTreeRows", () => {
  it("puts local folders under a synthetic non-git group, even with no projects", () => {
    const [group, ...children] = build(folders);

    expect(group).toMatchObject({
      id: "project:local-folder",
      kind: "project",
      depth: 0,
      hasChildren: true,
      project: { name: "Local Folders", supportsGitFeatures: false, isLocalFolderGroup: true },
    });
    expect(children).toHaveLength(2);
    expect(children.every((row) => row.kind === "workspace" && row.depth === 1 && row.parentId === group?.id)).toBe(
      true,
    );
  });

  it("leaves the group out when there are no local folders", () => {
    const rows = build(
      [{ id: "workspace-1", name: "Workspace 1", projectId: "project-1" }],
      [{ id: "project-1", name: "Project 1" }],
    );

    expect(rows.map((row) => row.id)).toEqual(["project:project-1", "workspace:workspace-1"]);
  });

  it("hides the children of a folded group", () => {
    const rows = build(folders, [], [LOCAL_FOLDER_PROJECT_ID]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ hasChildren: true, isExpanded: false });
  });
});
