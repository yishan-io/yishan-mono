import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { describe, expect, it } from "vitest";

import { pickStartWorkspace, toDrawerProjects, workspaceLabel } from "@/workspaces/drawerSections";

const workspace = (id: string, overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord => ({
  id,
  projectId: "p1",
  nodeId: "n1",
  kind: "managed",
  status: "active",
  localPath: `/${id}`,
  state: "active",
  name: id,
  createdAt: "",
  updatedAt: "",
  ...overrides,
});

const project = (id: string, workspaces: WorkspaceRecord[], hidden = false, sourceType = "git") =>
  ({ id, name: id, hidden, sourceType, workspaces }) as unknown as ProjectWithWorkspaces;

describe("toDrawerProjects", () => {
  it("lists visible projects with their open workspaces, the primary checkout first", () => {
    const projects = toDrawerProjects([
      project("yishan", [
        workspace("feature"),
        workspace("main", { kind: "primary" }),
        workspace("old", { status: "closed" }),
      ]),
      project("hidden", [workspace("x")], true),
      project("empty", [workspace("closed", { status: "closed" })]),
    ]);
    expect(projects.map((entry) => [entry.name, entry.workspaces.map((item) => item.id)])).toEqual([
      ["yishan", ["main", "feature"]],
    ]);
  });
});

describe("pickStartWorkspace", () => {
  const projects = toDrawerProjects([project("yishan", [workspace("a"), workspace("b")])]);

  it("opens the last workspace when it is still there", () => {
    expect(pickStartWorkspace(projects, "b")).toEqual({ workspaceId: "b", openDrawer: false });
  });

  it("opens the first one with the drawer when there is no usable last one", () => {
    expect(pickStartWorkspace(projects, "gone")).toEqual({ workspaceId: "a", openDrawer: true });
    expect(pickStartWorkspace([], null)).toEqual({ workspaceId: null, openDrawer: true });
  });
});

describe("workspaceLabel", () => {
  const main = workspace("main", { kind: "primary", branch: "main" });

  it("names a folder's workspace after its project, as the desktop's one folder row", () => {
    const [notes] = toDrawerProjects([project("notes", [main], false, "folder")]);
    expect(notes?.isFolder).toBe(true);
    expect(notes && workspaceLabel(main, notes)).toBe("notes");
  });

  it("names a git project's own checkout by its branch and other workspaces by name", () => {
    const [app] = toDrawerProjects([project("app", [main, workspace("feature")])]);
    expect(app?.isFolder).toBe(false);
    expect(app?.workspaces.map((item) => workspaceLabel(item, app))).toEqual(["main", "feature"]);
  });
});
