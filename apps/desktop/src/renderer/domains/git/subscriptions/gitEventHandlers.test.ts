// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { seedWorkspaces } from "../../workspace/queries/workspaceData.testUtils";
import { branchQueries } from "../queries/branchQueries";
import { changeQueries } from "../queries/changeQueries";
import { pullRequestQueries } from "../queries/pullRequestQueries";
import { startGitEventHandlers } from "./gitEventHandlers";

const WORKTREE = "/tmp/repo/.worktrees/task-1";

describe("startGitEventHandlers", () => {
  let bus = createDaemonEventTestBus();
  let stop: () => void = () => {};
  const invalidate = vi.spyOn(rendererQueryClient, "invalidateQueries");
  const refreshes = () =>
    invalidate.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === changeQueries.key("ws-1")[0]);

  beforeEach(() => {
    vi.useFakeTimers();
    seedWorkspaces([{ id: "ws-1", projectId: "p1", localPath: WORKTREE }]);
    invalidate.mockReset().mockResolvedValue();
    bus = createDaemonEventTestBus();
    stop = startGitEventHandlers(bus.subscribe);
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  const emitFilesChanged = () =>
    bus.emit("workspace.files.changed", { workspaceWorktreePath: WORKTREE, changedRelativePaths: ["a.ts"] });

  it("coalesces git and file changes for a worktree into one refresh of its workspace", async () => {
    bus.emit("git.changed", { workspaceId: "ws-1", workspaceWorktreePath: WORKTREE, currentBranch: "feature" });
    emitFilesChanged();

    expect(refreshes()).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(refreshes()).toEqual([[{ queryKey: changeQueries.key("ws-1") }]]);
    expect(rendererQueryClient.getQueryData(branchQueries.current("ws-1").queryKey)).toBe("feature");
  });

  it("refreshes again for a change during a slow refresh, without restarting it", async () => {
    let finish = () => {};
    const slowRefresh = new Promise<void>((resolve) => {
      finish = resolve;
    });
    invalidate.mockReturnValueOnce(slowRefresh);
    emitFilesChanged();
    await vi.advanceTimersByTimeAsync(2_000);
    emitFilesChanged();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(refreshes()).toHaveLength(1);

    finish();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(refreshes()).toHaveLength(2);

    emitFilesChanged();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(refreshes()).toHaveLength(3);
  });

  it("does not refresh after it is stopped", async () => {
    emitFilesChanged();
    stop();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(refreshes()).toEqual([]);
  });

  it("stores pull request updates", () => {
    const pullRequest = { number: 7, title: "Fix" } as never;
    bus.emit("workspace.pullRequest.updated", { workspaceId: "ws-1", workspaceWorktreePath: WORKTREE, pullRequest });

    expect(rendererQueryClient.getQueryData(pullRequestQueries.live("ws-1").queryKey)).toEqual(pullRequest);
  });

  it("marks the tracked pull requests stale on tracking and GitHub status events", () => {
    const { queryKey } = pullRequestQueries.tracked("ws-1");
    const trackedRefreshes = () => invalidate.mock.calls.filter(([filters]) => filters?.queryKey?.[0] === queryKey[0]);

    bus.emit("workspace.trackedPullRequest.updated", {
      workspaceId: "ws-1",
      workspaceWorktreePath: WORKTREE,
      trackedPullRequest: { pullRequest: { number: 7 }, source: "agent" },
      isUntracked: false,
    });
    bus.emit("workspace.githubStatus.changed", { workspaceId: "ws-1", status: { kind: "network", message: "x" } });

    expect(trackedRefreshes()).toHaveLength(2);
  });
});
