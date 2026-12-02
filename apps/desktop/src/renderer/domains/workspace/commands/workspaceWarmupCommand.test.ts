// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildWorkspaceOpenProjectEntries, openWorkspaceEntries } from "./workspaceWarmupCommand";

const rpc = vi.hoisted(() => ({ "workspace.openProject": vi.fn() }));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

afterEach(() => {
  vi.resetAllMocks();
});

describe("buildWorkspaceOpenProjectEntries", () => {
  it("excludes error workspaces from open-project warmup so error state is not clobbered", () => {
    const entries = buildWorkspaceOpenProjectEntries(
      [
        { id: "ws-ok", projectId: "project-1", localPath: "/tmp/ok", kind: "worktree" },
        { id: "ws-broken", projectId: "project-1", localPath: "/tmp/broken", kind: "worktree", state: "error" },
      ],
      "org-1",
    );
    expect(entries).toEqual([
      { workspaceId: "ws-ok", worktreePath: "/tmp/ok", projectId: "project-1", orgId: "org-1" },
    ]);
  });

  it("forwards folder kind without adding a kind to normal workspace entries", () => {
    const entries = buildWorkspaceOpenProjectEntries(
      [
        { id: "ws-folder", projectId: "local-folder", localPath: "/tmp/folder", kind: "folder" },
        { id: "ws-normal", projectId: "project-1", localPath: "/tmp/project", kind: "worktree" },
      ],
      "org-1",
    );

    expect(entries).toEqual([
      {
        workspaceId: "ws-folder",
        worktreePath: "/tmp/folder",
        projectId: "local-folder",
        orgId: "org-1",
        kind: "folder",
      },
      {
        workspaceId: "ws-normal",
        worktreePath: "/tmp/project",
        projectId: "project-1",
        orgId: "org-1",
      },
    ]);
  });
});

describe("open-entries currency fence", () => {
  it.each(["invalidated", "current", "default"] as const)("handles a %s fence", async (fence) => {
    const entries = [{ workspaceId: "ws", worktreePath: "/old", projectId: "project", orgId: "org" }];
    rpc["workspace.openProject"].mockResolvedValue({ opened: ["ws"], skipped: [], errors: [] });
    const isCurrent = fence === "default" ? undefined : () => fence === "current";

    await openWorkspaceEntries(entries, isCurrent);

    if (fence === "invalidated") {
      expect(rpc["workspace.openProject"]).not.toHaveBeenCalled();
    } else {
      expect(rpc["workspace.openProject"]).toHaveBeenCalledTimes(1);
      expect(rpc["workspace.openProject"]).toHaveBeenCalledWith({
        workspaces: [expect.objectContaining({ workspaceId: "ws", worktreePath: "/old", projectId: "project" })],
      });
    }
  });
});
