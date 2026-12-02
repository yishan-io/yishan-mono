// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/transport/daemon/daemonEvents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/daemon/daemonEvents")>()),
  subscribeDaemonConnectionStatus: vi.fn(() => () => {}),
}));

import { invalidateWorkspaceViews } from "@renderer/domains/workspace";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/daemonEvents.testUtils";
import { fileTreeStore } from "../state/fileTreeStore";
import { startFileTreeEventHandlers } from "./fileTreeEventHandlers";

const WORKTREE = "/tmp/repo/.worktrees/task-1";
const gitStatusVersion = () => fileTreeStore.getState().gitStatusVersionByWorktreePath[WORKTREE] ?? 0;

describe("startFileTreeEventHandlers", () => {
  let bus = createDaemonEventTestBus();
  let stop: () => void = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    bus = createDaemonEventTestBus();
    stop = startFileTreeEventHandlers(bus.subscribe);
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("refreshes the tree on file changes and coalesces the git status badges", () => {
    const treeVersion = fileTreeStore.getState().fileTreeRefreshVersion;
    const before = gitStatusVersion();
    bus.emit("workspace.files.changed", { workspaceWorktreePath: WORKTREE, changedRelativePaths: ["src/a.ts"] });
    bus.emit("git.changed", { workspaceWorktreePath: WORKTREE });

    expect(fileTreeStore.getState().fileTreeRefreshVersion).toBe(treeVersion + 1);
    expect(fileTreeStore.getState().fileTreeChangedRelativePathsByWorktreePath[WORKTREE]).toEqual(["src/a.ts"]);
    expect(gitStatusVersion()).toBe(before);
    vi.advanceTimersByTime(2_000);
    expect(gitStatusVersion()).toBe(before + 1);
  });

  it("reloads invalidated worktrees and their badges at once", () => {
    const treeVersion = fileTreeStore.getState().fileTreeRefreshVersion;
    const before = gitStatusVersion();
    invalidateWorkspaceViews([WORKTREE]);

    expect(fileTreeStore.getState().fileTreeRefreshVersion).toBe(treeVersion + 1);
    expect(gitStatusVersion()).toBe(before + 1);
  });
});
