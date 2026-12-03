// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({});
});

import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { fileTreeStore } from "../state/fileTreeStore";
import { startFileTreeEventHandlers } from "./fileTreeEventHandlers";

const WORKTREE = "/tmp/repo/.worktrees/task-1";

describe("startFileTreeEventHandlers", () => {
  let bus = createDaemonEventTestBus();
  let stop: () => void = () => {};

  beforeEach(() => {
    bus = createDaemonEventTestBus();
    stop = startFileTreeEventHandlers(bus.subscribe);
  });

  afterEach(() => {
    stop();
  });

  it("refreshes the tree on file changes", () => {
    const treeVersion = fileTreeStore.getState().fileTreeRefreshVersion;
    bus.emit("workspace.files.changed", { workspaceWorktreePath: WORKTREE, changedRelativePaths: ["src/a.ts"] });

    expect(fileTreeStore.getState().fileTreeRefreshVersion).toBe(treeVersion + 1);
    expect(fileTreeStore.getState().fileTreeChangedRelativePathsByWorktreePath[WORKTREE]).toEqual(["src/a.ts"]);
  });
});
