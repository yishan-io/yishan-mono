import { getWorkspaces } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceStore } from "../state/workspaceStore";
import type { WorkspaceItem } from "../workspaceTypes";
import { reorderWorkspace } from "./workspaceCommands";

const project = vi.hoisted(() => ({ saveWorkspaceOrder: vi.fn() }));
vi.mock("@renderer/domains/project", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/project")>()),
  saveWorkspaceOrder: project.saveWorkspaceOrder,
}));

const initialWorkspaceState = workspaceStore.getState();

function workspace(id: string, repoId: string): WorkspaceItem {
  return {
    id,
    repoId,
    projectId: repoId,
    name: id,
    title: id,
    sourceBranch: "main",
    branch: id,
    summaryId: id,
    nodeId: "node",
  };
}

const ids = () => getWorkspaces().map((item) => item.id);

beforeEach(() => {
  seedWorkspaces([workspace("a1", "a"), workspace("b1", "b"), workspace("a2", "a")]);
  project.saveWorkspaceOrder.mockResolvedValue(undefined);
});

afterEach(() => {
  workspaceStore.setState(initialWorkspaceState, true);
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

    expect(ids()).toEqual(["a1", "b1", "a2"]);
  });

  it("does not store anything for a move across projects", async () => {
    await reorderWorkspace({ draggedWorkspaceId: "b1", targetWorkspaceId: "a1", position: "before" });

    expect(ids()).toEqual(["a1", "b1", "a2"]);
    expect(project.saveWorkspaceOrder).not.toHaveBeenCalled();
  });
});
