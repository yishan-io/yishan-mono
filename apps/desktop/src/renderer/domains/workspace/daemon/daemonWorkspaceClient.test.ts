// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeWorkspaceOnDaemon,
  fetchRefreshedWorkspace,
  listWorkspacePullRequests,
  resolveWorkspaceId,
} from "./daemonWorkspaceClient";

const rpc = vi.hoisted(() => ({
  list: vi.fn(),
  "workspace.close": vi.fn(),
  "workspace.listPullRequests": vi.fn(),
  "workspace.refreshPullRequest": vi.fn(),
}));
vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls(() => rpc);
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolving a workspace id", () => {
  it("reuses listed workspace ids when worktree paths only differ by slashes", async () => {
    rpc.list.mockResolvedValue([{ id: "workspace-1", path: "/tmp/slashes" }]);

    const workspaceId = await resolveWorkspaceId({ workspaceWorktreePath: "/tmp/slashes/" });

    expect(workspaceId).toBe("workspace-1");
    expect(rpc.list).toHaveBeenCalledTimes(1);
  });

  it("answers a repeated path from the cache without asking the daemon again", async () => {
    rpc.list.mockResolvedValue([{ id: "workspace-2", path: "/tmp/cached" }]);

    await resolveWorkspaceId({ cwd: "/tmp/cached" });
    const workspaceId = await resolveWorkspaceId({ cwd: "/tmp/cached/" });

    expect(workspaceId).toBe("workspace-2");
    expect(rpc.list).toHaveBeenCalledTimes(1);
  });

  it("throws when preferred workspace id is not found in the daemon list", async () => {
    rpc.list.mockResolvedValue([{ id: "workspace-stale", path: "/tmp/stale" }]);

    await expect(
      resolveWorkspaceId({ workspaceWorktreePath: "/tmp/stale", workspaceId: "workspace-1" }),
    ).rejects.toThrow("daemon workspace not found for id: workspace-1");
    expect(rpc.list).toHaveBeenCalledTimes(1);
  });

  it("throws when no workspace is open at the path", async () => {
    rpc.list.mockResolvedValue([]);

    await expect(resolveWorkspaceId({ cwd: "/tmp/missing" })).rejects.toThrow(
      "daemon workspace is not open for path: /tmp/missing",
    );
  });

  it("uses a bare workspace id as is and rejects an empty input", async () => {
    expect(await resolveWorkspaceId({ workspaceId: "workspace-3" })).toBe("workspace-3");
    await expect(resolveWorkspaceId({})).rejects.toThrow("workspaceId or workspaceWorktreePath is required");
    expect(rpc.list).not.toHaveBeenCalled();
  });

  it("learns a refreshed workspace's worktree path", async () => {
    rpc["workspace.refreshPullRequest"].mockResolvedValue({
      id: "workspace-4",
      path: "/tmp/refreshed/",
      pullRequest: { number: 42, title: "Refresh me" },
    });

    const workspace = await fetchRefreshedWorkspace("workspace-4");

    expect(rpc["workspace.refreshPullRequest"]).toHaveBeenCalledWith({ workspaceId: "workspace-4" });
    expect(workspace.pullRequest).toEqual({ number: 42, title: "Refresh me" });
    expect(await resolveWorkspaceId({ cwd: "/tmp/refreshed" })).toBe("workspace-4");
    expect(rpc.list).not.toHaveBeenCalled();
  });
});

describe("closeWorkspaceOnDaemon", () => {
  it("closes the resolved workspace forcing the worktree and branch removal", async () => {
    rpc["workspace.close"].mockResolvedValue({});

    await closeWorkspaceOnDaemon({ workspaceId: "workspace-5", organizationId: "org-1", projectId: "project-1" });

    expect(rpc["workspace.close"]).toHaveBeenCalledWith({
      workspaceId: "workspace-5",
      organizationId: "org-1",
      projectId: "project-1",
      branch: undefined,
      removeBranch: false,
      forceWorktree: true,
      forceBranch: true,
      postHook: "",
    });
  });
});

describe("listWorkspacePullRequests", () => {
  it("lists recorded pull requests, parsing their metadata", async () => {
    const row = {
      workspaceId: "workspace-1",
      organizationId: "org-1",
      title: null,
      url: null,
      branch: null,
      baseBranch: null,
      detectedAt: "2026-07-03T00:00:00Z",
      resolvedAt: null,
    };
    rpc["workspace.listPullRequests"].mockResolvedValue({
      pullRequests: [
        { ...row, id: "pr-row-1", prId: "42", state: "merged", metadata: '{"number":42,"isDraft":true}' },
        { ...row, id: "pr-row-2", prId: "43", state: "open", metadata: null },
      ],
    });

    const records = await listWorkspacePullRequests("workspace-1");

    expect(rpc["workspace.listPullRequests"]).toHaveBeenCalledWith({ workspaceId: "workspace-1" });
    expect(records).toEqual([
      { ...row, id: "pr-row-1", prId: "42", state: "merged", metadata: { number: 42, isDraft: true } },
      { ...row, id: "pr-row-2", prId: "43", state: "open", metadata: null },
    ]);
  });
});
