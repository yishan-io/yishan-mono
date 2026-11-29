import { describe, expect, it } from "vitest";
import { orderNavigatorWorkspaces } from "./navigatorOrder";
import type { WorkspaceItem } from "./workspaceTypes";

const workspace = (id: string, extra: Partial<WorkspaceItem> = {}): WorkspaceItem => ({
  id,
  projectId: "project-a",
  repoId: "project-a",
  name: id,
  title: id,
  summaryId: id,
  sourceBranch: "main",
  branch: id,
  ...extra,
});
const ids = (entries: ReturnType<typeof orderNavigatorWorkspaces>) => entries.map((entry) => entry.workspace.id);

describe("orderNavigatorWorkspaces", () => {
  it("follows project order, groups a project's workspaces by node, and puts folders last", () => {
    const entries = orderNavigatorWorkspaces(
      [{ id: "project-b" }, { id: "project-a" }],
      [
        workspace("folder-1", { projectId: "local-folder", repoId: "folder-1", kind: "folder" }),
        workspace("a-node-b", { nodeId: "node-b" }),
        workspace("a1", { nodeId: "node-a" }),
        workspace("b1", { projectId: "project-b", repoId: "project-b" }),
        workspace("a2", { nodeId: "node-a" }),
      ],
    );

    expect(ids(entries)).toEqual(["b1", "a1", "a2", "a-node-b", "folder-1"]);
  });

  it("leaves out hidden projects' workspaces", () => {
    expect(ids(orderNavigatorWorkspaces([{ id: "project-b" }], [workspace("a1")]))).toEqual([]);
  });

  it("shows a managed workspace at the project's path as its local checkout instead of the local row", () => {
    const entries = orderNavigatorWorkspaces(
      [{ id: "project-a", localPath: "/repo" }],
      [workspace("local", { kind: "local", worktreePath: "/repo" }), workspace("managed", { worktreePath: "/repo" })],
    );

    expect(entries).toEqual([
      expect.objectContaining({
        workspace: expect.objectContaining({ id: "managed" }),
        localDisplayWorkspaceId: "managed",
      }),
    ]);
  });
});
