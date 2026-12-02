// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/transport/daemon/daemonEvents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/daemon/daemonEvents")>()),
  subscribeDaemonConnectionStatus: vi.fn(() => () => {}),
}));

import { invalidateWorkspaceViews } from "@renderer/domains/workspace";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/daemonEvents.testUtils";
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
    expect(gitProjectionStore.getState().currentBranchByWorkspaceId["ws-1"]).toBe("feature");
  });

  it("stores pull request updates", () => {
    const pullRequest = { number: 7, title: "Fix" } as never;
    bus.emit("workspace.pullRequest.updated", { workspaceId: "ws-1", workspaceWorktreePath: WORKTREE, pullRequest });

    expect(gitProjectionStore.getState().pullRequestByWorkspaceId?.["ws-1"]).toEqual(pullRequest);
  });

  it("refreshes invalidated worktrees at once", () => {
    const before = refreshVersion();
    invalidateWorkspaceViews([WORKTREE]);

    expect(refreshVersion()).toBe(before + 1);
  });
});
