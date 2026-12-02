// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { projectStore } from "../../../domains/workspace/state/projectStore";
import { getGitAuthorName, inspectGitRepository, listGitBranches, listGitChanges } from "./gitCommands";

const mocks = vi.hoisted(() => ({
  commitGitChanges: vi.fn(),
  getGitAuthorName: vi.fn(),
  getGitBranchStatus: vi.fn(),
  gitInspect: vi.fn(),
  gitInspectPath: vi.fn(),
  listGitBranches: vi.fn(),
  listGitChanges: vi.fn(),
  listGitCommitsToTarget: vi.fn(),
  publishGitBranch: vi.fn(),
  pushGitBranch: vi.fn(),
  readBranchComparisonDiff: vi.fn(),
  readCommitDiff: vi.fn(),
  readDiff: vi.fn(),
  renameGitBranch: vi.fn(),
  revertGitChanges: vi.fn(),
  trackGitChanges: vi.fn(),
  unstageGitChanges: vi.fn(),
}));

vi.mock("@renderer/rpc", async () => {
  const { mockDaemonCalls } = await import("@renderer/rpc/daemonCallMock.testUtils");
  return mockDaemonCalls({
    "file.diff": mocks.readDiff,
    "git.commit": mocks.commitGitChanges,
    "git.branchStatus": mocks.getGitBranchStatus,
    "git.authorName": mocks.getGitAuthorName,
    "git.inspect": mocks.gitInspect,
    "git.inspectPath": mocks.gitInspectPath,
    "git.branches": mocks.listGitBranches,
    "git.listChanges": mocks.listGitChanges,
    "git.commitsToTarget": mocks.listGitCommitsToTarget,
    "git.publish": mocks.publishGitBranch,
    "git.push": mocks.pushGitBranch,
    "git.branchDiff": mocks.readBranchComparisonDiff,
    "git.commitDiff": mocks.readCommitDiff,
    "git.renameBranch": mocks.renameGitBranch,
    "git.revert": mocks.revertGitChanges,
    "git.track": mocks.trackGitChanges,
    "git.unstage": mocks.unstageGitChanges,
  });
});

describe("gitCommands", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not cache null git author name results", async () => {
    mocks.getGitAuthorName.mockResolvedValueOnce(null).mockResolvedValueOnce("Alice Chen");

    const firstResult = await getGitAuthorName({ workspaceId: "workspace-null-author" });
    const secondResult = await getGitAuthorName({ workspaceId: "workspace-null-author" });

    expect(firstResult).toBeNull();
    expect(secondResult).toBe("Alice Chen");
    expect(mocks.getGitAuthorName).toHaveBeenCalledTimes(2);
    expect(mocks.getGitAuthorName).toHaveBeenNthCalledWith(1, { workspaceId: "workspace-null-author" });
    expect(mocks.getGitAuthorName).toHaveBeenNthCalledWith(2, { workspaceId: "workspace-null-author" });
  });

  it("caches git author name by workspace id", async () => {
    mocks.getGitAuthorName.mockResolvedValue("Alice Chen");

    await getGitAuthorName({ workspaceId: "workspace-1" });
    await getGitAuthorName({ workspaceId: "workspace-1" });

    expect(mocks.getGitAuthorName).toHaveBeenCalledTimes(1);
    expect(mocks.getGitAuthorName).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
  });

  it("deduplicates concurrent listGitChanges calls for one worktree", async () => {
    let resolveListChanges: ((value: unknown) => void) | undefined;
    const deferredListChanges = new Promise((resolve) => {
      resolveListChanges = resolve;
    });
    mocks.listGitChanges.mockReturnValueOnce(deferredListChanges);

    const firstRequest = listGitChanges({ workspaceId: "workspace-1" });
    const secondRequest = listGitChanges({ workspaceId: "workspace-1" });
    resolveListChanges?.({ unstaged: [], staged: [], untracked: [] });

    await Promise.all([firstRequest, secondRequest]);

    expect(mocks.listGitChanges).toHaveBeenCalledTimes(1);
    expect(mocks.listGitChanges).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
  });

  it("returns empty git sections for a folder workspace without calling the daemon", async () => {
    seedWorkspaces([
      {
        id: "folder-workspace-1",
        projectId: "local-folder",
        name: "Folder",
        sourceBranch: "",
        branch: "",
        localPath: "/tmp/plain-folder",
        kind: "folder",
      },
    ]);

    const result = await listGitChanges({ workspaceId: "folder-workspace-1" });

    expect(result).toEqual({ staged: [], unstaged: [], untracked: [] });
    expect(mocks.listGitChanges).not.toHaveBeenCalled();
  });

  it("returns a non-git result for a folder workspace without calling the daemon inspect", async () => {
    seedWorkspaces([
      {
        id: "folder-workspace-1",
        projectId: "local-folder",
        name: "Folder",
        sourceBranch: "",
        branch: "",
        localPath: "/tmp/plain-folder",
        kind: "folder",
      },
    ]);

    const result = await inspectGitRepository({ workspaceId: "folder-workspace-1" });

    expect(result).toEqual({ isGitRepository: false });
    expect(mocks.gitInspect).not.toHaveBeenCalled();
  });

  it("returns empty git sections for a non-git workspace without calling the daemon", async () => {
    seedWorkspaces([
      {
        id: "workspace-plain",
        projectId: "project-plain",
        name: "local",
        sourceBranch: "",
        branch: "",
        localPath: "/tmp/plain-folder",
      },
    ]);

    seedProjects([{ id: "project-plain", name: "Plain", sourceType: "unknown" }]);

    const result = await listGitChanges({ workspaceId: "workspace-plain" });

    expect(result).toEqual({ staged: [], unstaged: [], untracked: [] });
    expect(mocks.listGitChanges).not.toHaveBeenCalled();
  });
});
