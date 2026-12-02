// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getWorkspace } from "../state/workspaceLookups";
import { renameWorkspaceBranch } from "./workspaceCommands";

const rpcMocks = vi.hoisted(() => ({ renameGitBranch: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "git.renameBranch": rpcMocks.renameGitBranch,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("workspace branch rename command", () => {
  it("renames one managed workspace branch through backend and store", async () => {
    seedWorkspaces([
      {
        id: "workspace-1",
        name: "Feature A",
        sourceBranch: "main",
        branch: "feature-a",
        localPath: "/tmp/worktrees/feature-a",
        kind: "worktree",
        projectId: "repo-1",
      },
    ]);
    rpcMocks.renameGitBranch.mockResolvedValueOnce({ ok: true });

    await renameWorkspaceBranch({
      projectId: "repo-1",
      workspaceId: "workspace-1",
      branch: "feature-b",
    });

    expect(rpcMocks.renameGitBranch).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      nextBranch: "feature-b",
    });
    expect(getWorkspace("workspace-1")?.branch).toBe("feature-b");
  });

  it("does not rename branch for local workspaces", async () => {
    seedWorkspaces([
      {
        id: "workspace-1",
        name: "local",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/repo-1",
        kind: "primary",
        projectId: "repo-1",
      },
    ]);

    await renameWorkspaceBranch({
      projectId: "repo-1",
      workspaceId: "workspace-1",
      branch: "feature-b",
    });

    expect(rpcMocks.renameGitBranch).not.toHaveBeenCalled();
    expect(getWorkspace("workspace-1")?.branch).toBe("main");
  });

  it("throws when backend branch rename fails", async () => {
    seedWorkspaces([
      {
        id: "workspace-1",
        name: "Feature A",
        sourceBranch: "main",
        branch: "feature-a",
        localPath: "/tmp/worktrees/feature-a",
        kind: "worktree",
        projectId: "repo-1",
      },
    ]);
    rpcMocks.renameGitBranch.mockRejectedValueOnce(new Error("rename failed"));

    await expect(
      renameWorkspaceBranch({
        projectId: "repo-1",
        workspaceId: "workspace-1",
        branch: "feature-b",
      }),
    ).rejects.toThrow("rename failed");
    expect(getWorkspace("workspace-1")?.branch).toBe("feature-a");
  });
});
