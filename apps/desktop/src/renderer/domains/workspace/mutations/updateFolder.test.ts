// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getWorkspace } from "../queries/workspaceLookups";
import { updateFolder } from "./workspaceMutations";

const daemon = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "workspace.update": daemon.update });
});

beforeEach(() => {
  seedWorkspaces([{ id: "folder-1", name: "notes", kind: "folder", localPath: "/tmp/notes" }]);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("updateFolder", () => {
  it("shows the new name and look and stores them on the daemon", async () => {
    daemon.update.mockResolvedValueOnce({ updated: true });

    await updateFolder("folder-1", { name: "Review bot", icon: "bot", color: "#40A02B" });

    expect(daemon.update).toHaveBeenCalledWith({
      workspaceId: "folder-1",
      name: "Review bot",
      icon: "bot",
      color: "#40A02B",
    });
    expect(getWorkspace("folder-1")).toMatchObject({ name: "Review bot", icon: "bot", color: "#40A02B" });
  });

  it("restores the previous values when the daemon refuses", async () => {
    daemon.update.mockRejectedValueOnce(new Error("offline"));

    await expect(updateFolder("folder-1", { name: "Review bot", icon: "bot" })).rejects.toThrow("offline");

    expect(getWorkspace("folder-1")).toMatchObject({ name: "notes", icon: "" });
  });
});
