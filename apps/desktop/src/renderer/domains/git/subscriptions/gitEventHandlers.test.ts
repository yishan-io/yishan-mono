// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

import { rendererQueryClient } from "@renderer/query/queryClient";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { branchQueries } from "../queries/branchQueries";
import { pullRequestQueries } from "../queries/pullRequestQueries";
import { gitProjectionStore } from "../state/gitProjectionStore";
import { startGitEventHandlers } from "./gitEventHandlers";

const WORKTREE = "/tmp/repo/.worktrees/task-1";
const refreshVersion = () => gitProjectionStore.getState().gitRefreshVersionByWorktreePath?.[WORKTREE] ?? 0;

describe("startGitEventHandlers", () => {
  let bus = createDaemonEventTestBus();
  let stop: () => void = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    bus = createDaemonEventTestBus();
    stop = startGitEventHandlers(bus.subscribe);
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("coalesces git and file changes for a worktree into one refresh", () => {
    const before = refreshVersion();
    bus.emit("git.changed", { workspaceId: "ws-1", workspaceWorktreePath: WORKTREE, currentBranch: "feature" });
    bus.emit("workspace.files.changed", { workspaceWorktreePath: WORKTREE, changedRelativePaths: ["a.ts"] });

    expect(refreshVersion()).toBe(before);
    vi.advanceTimersByTime(2_000);

    expect(refreshVersion()).toBe(before + 1);
    expect(rendererQueryClient.getQueryData(branchQueries.current("ws-1").queryKey)).toBe("feature");
  });

  it("stores pull request updates", () => {
    const pullRequest = { number: 7, title: "Fix" } as never;
    bus.emit("workspace.pullRequest.updated", { workspaceId: "ws-1", workspaceWorktreePath: WORKTREE, pullRequest });

    expect(rendererQueryClient.getQueryData(pullRequestQueries.live("ws-1").queryKey)).toEqual(pullRequest);
  });
});
