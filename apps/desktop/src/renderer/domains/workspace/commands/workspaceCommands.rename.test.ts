import { getWorkspaces } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workspaceStore } from "../state/workspaceStore";
import type { WorkspaceItem } from "../workspaceTypes";
import { renameWorkspace } from "./workspaceCommands";

const daemon = vi.hoisted(() => ({ rename: vi.fn() }));
vi.mock("../daemon/daemonWorkspaceClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../daemon/daemonWorkspaceClient")>()),
  getWorkspaceRpc: async () => ({ rename: daemon.rename }),
}));

const initialWorkspaceState = workspaceStore.getState();
const workspace: WorkspaceItem = {
  id: "ws",
  repoId: "project",
  projectId: "project",
  name: "feature",
  title: "feature",
  sourceBranch: "main",
  branch: "feature",
  summaryId: "ws",
};
const shownName = () => getWorkspaces()[0]?.name;

beforeEach(() => {
  seedWorkspaces([workspace]);
  daemon.rename.mockResolvedValue(undefined);
});

afterEach(() => {
  workspaceStore.setState(initialWorkspaceState, true);
  vi.clearAllMocks();
});

describe("renameWorkspace", () => {
  it("shows the new name and stores it on the daemon", async () => {
    await renameWorkspace({ repoId: "project", workspaceId: "ws", name: " Checkout flow " });

    expect(shownName()).toBe("Checkout flow");
    expect(daemon.rename).toHaveBeenCalledWith("ws", "Checkout flow");
  });

  it("restores the previous name when the write fails", async () => {
    daemon.rename.mockRejectedValueOnce(new Error("offline"));

    await expect(renameWorkspace({ repoId: "project", workspaceId: "ws", name: "Other" })).rejects.toThrow("offline");

    expect(shownName()).toBe("feature");
  });
});
