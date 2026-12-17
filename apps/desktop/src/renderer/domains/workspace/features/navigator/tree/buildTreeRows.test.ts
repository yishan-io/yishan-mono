import { describe, expect, it } from "vitest";
import { buildTreeRows } from "./buildTreeRows";
import type { TreeProject, TreeWorkspace } from "./types";

const notes: TreeWorkspace = { id: "notes-primary", name: "Notes", projectId: "notes", kind: "local" };
const folderProject: TreeProject = { id: "notes", name: "Notes", folderWorkspace: notes };

function build(workspaces: TreeWorkspace[], projects: TreeProject[], foldedProjectIds: string[] = []) {
  return buildTreeRows({ projects, workspaces, foldedProjectIds });
}

describe("buildTreeRows", () => {
  it("shows a folder project as one row without children", () => {
    const rows = build([notes], [folderProject]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "project:notes", kind: "project", depth: 0, hasChildren: false });
  });

  it("puts a git project's workspaces under it, in the projects' order", () => {
    const rows = build(
      [notes, { id: "workspace-1", name: "Workspace 1", projectId: "project-1" }],
      [{ id: "project-1", name: "Project 1" }, folderProject],
    );

    expect(rows.map((row) => row.id)).toEqual(["project:project-1", "workspace:workspace-1", "project:notes"]);
  });

  it("hides the children of a folded project and keeps their count", () => {
    const rows = build(
      [{ id: "workspace-1", name: "Workspace 1", projectId: "project-1" }],
      [{ id: "project-1", name: "Project 1" }],
      ["project-1"],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ hasChildren: true, isExpanded: false, workspaceCount: 1 });
  });
});
