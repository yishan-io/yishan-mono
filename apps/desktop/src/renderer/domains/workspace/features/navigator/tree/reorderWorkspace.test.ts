import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import { getWorkspaces } from "../../../queries/workspaceLookups";
import { reorderWorkspace } from "./reorderWorkspace";

const project = vi.hoisted(() => ({ saveWorkspaceOrder: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => ({
    "project.reorderWorkspaces": (params) => project.saveWorkspaceOrder(params.workspaceIds),
  }));
});

function workspace(id: string, projectId: string): WorkspaceRecord {
  return buildWorkspace({ id, projectId, name: id, sourceBranch: "main", branch: id, nodeId: "node" });
}

const ids = () => getWorkspaces().map((item) => item.id);

beforeEach(() => {
  seedWorkspaces([workspace("a1", "a"), workspace("b1", "b"), workspace("a2", "a")]);
  project.saveWorkspaceOrder.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("reorderWorkspace", () => {
  it("moves the workspace at once and stores its project's new order", async () => {
    await reorderWorkspace({ draggedWorkspaceId: "a2", targetWorkspaceId: "a1", position: "before" });

    expect(ids()).toEqual(["a2", "a1", "b1"]);
    expect(project.saveWorkspaceOrder).toHaveBeenCalledWith(["a2", "a1"]);
  });

  it("restores the previous order when the write fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    project.saveWorkspaceOrder.mockRejectedValueOnce(new Error("offline"));

    await reorderWorkspace({ draggedWorkspaceId: "a2", targetWorkspaceId: "a1", position: "before" });

    expect(ids()).toEqual(["a1", "a2", "b1"]);
  });

  it("does not store anything for a move across projects", async () => {
    await reorderWorkspace({ draggedWorkspaceId: "b1", targetWorkspaceId: "a1", position: "before" });

    expect(ids()).toEqual(["a1", "a2", "b1"]);
    expect(project.saveWorkspaceOrder).not.toHaveBeenCalled();
  });
});
