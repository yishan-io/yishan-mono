import { buildWorkspace } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { describe, expect, it } from "vitest";
import { orderNavigatorWorkspaces } from "./navigatorOrder";

const workspace = (id: string, extra: Partial<WorkspaceRecord> = {}) =>
  buildWorkspace({
    id,
    projectId: "project-a",
    name: id,
    sourceBranch: "main",
    branch: id,
    ...extra,
  });
const project = (id: string) => ({ id, workspaces: [] });
const ids = (entries: ReturnType<typeof orderNavigatorWorkspaces>) => entries.map((entry) => entry.workspace.id);

describe("orderNavigatorWorkspaces", () => {
  it("follows project order, groups a project's workspaces by node, and puts folders last", () => {
    const entries = orderNavigatorWorkspaces(
      [project("project-b"), project("project-a")],
      [
        workspace("folder-1", { projectId: "local-folder", kind: "folder" }),
        workspace("a-node-b", { nodeId: "node-b" }),
        workspace("a1", { nodeId: "node-a" }),
        workspace("b1", { projectId: "project-b" }),
        workspace("a2", { nodeId: "node-a" }),
      ],
    );

    expect(ids(entries)).toEqual(["b1", "a1", "a2", "a-node-b", "folder-1"]);
  });

  it("leaves out hidden projects' workspaces", () => {
    expect(ids(orderNavigatorWorkspaces([project("project-b")], [workspace("a1")]))).toEqual([]);
  });

  it("shows a managed workspace at the project's path as its local checkout instead of the local row", () => {
    const entries = orderNavigatorWorkspaces(
      [
        {
          ...project("project-a"),
          workspaces: [workspace("project-primary", { kind: "primary", localPath: "/repo" })],
        },
      ],
      [workspace("local", { kind: "primary" }), workspace("managed", { localPath: "/repo" })],
    );

    expect(entries).toEqual([
      expect.objectContaining({
        workspace: expect.objectContaining({ id: "managed" }),
        localDisplayWorkspaceId: "managed",
      }),
    ]);
  });
});
