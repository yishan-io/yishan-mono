import { buildWorkspace, seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import { getWorkspaces } from "../../queries/workspaceLookups";
import { renameWorkspace } from "./renameWorkspace";

const daemon = vi.hoisted(() => ({ rename: vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "workspace.rename": daemon.rename });
});

const workspace: WorkspaceRecord = buildWorkspace({
  id: "ws",
  projectId: "project",
  name: "feature",
  sourceBranch: "main",
  branch: "feature",
});

const shownName = () => getWorkspaces()[0]?.name;

beforeEach(() => {
  seedWorkspaces([workspace]);
  daemon.rename.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("renameWorkspace", () => {
  it("shows the new name and stores it on the daemon", async () => {
    await renameWorkspace({ projectId: "project", workspaceId: "ws", name: " Checkout flow " });

    expect(shownName()).toBe("Checkout flow");
    expect(daemon.rename).toHaveBeenCalledWith({ workspaceId: "ws", name: "Checkout flow" });
  });

  it("restores the previous name when the write fails", async () => {
    daemon.rename.mockRejectedValueOnce(new Error("offline"));

    await expect(renameWorkspace({ projectId: "project", workspaceId: "ws", name: "Other" })).rejects.toThrow(
      "offline",
    );

    expect(shownName()).toBe("feature");
  });
});
