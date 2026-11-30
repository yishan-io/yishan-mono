// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type RefreshableOpenTab, useOpenTabAutoRefresh } from "./useOpenTabAutoRefresh";

type DaemonConnectionStatus = "connected" | "connecting" | "disconnected";

type EventTopic = "workspace.files.changed" | "git.changed";
type EventPayload = { workspaceId?: string; workspaceWorktreePath: string; changedRelativePaths?: string[] };
type EventListener = (payload: EventPayload) => void;

const mocked = vi.hoisted(() => ({
  listenersByName: new Map<EventTopic, Set<EventListener>>(),
  subscribeDaemonEvent: vi.fn((topic: EventTopic, listener: EventListener) => {
    const listeners = mocked.listenersByName.get(topic) ?? new Set<EventListener>();
    listeners.add(listener);
    mocked.listenersByName.set(topic, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        mocked.listenersByName.delete(topic);
      }
    };
  }),
}));

vi.mock("../../../../events", () => ({
  subscribeDaemonEvent: mocked.subscribeDaemonEvent,
  subscribeDaemonConnectionStatus: vi.fn(() => () => undefined),
}));

function emitDaemonEvent(topic: EventTopic, payload: EventPayload) {
  for (const listener of mocked.listenersByName.get(topic) ?? []) {
    listener(payload);
  }
}

function createCommands() {
  return {
    readDiff: vi.fn(async ({ relativePath }: { relativePath: string }) => ({
      oldContent: `old:${relativePath}`,
      newContent: `new:${relativePath}`,
    })),
    readCommitDiff: vi.fn(async ({ relativePath }: { relativePath: string }) => ({
      oldContent: `commit-old:${relativePath}`,
      newContent: `commit-new:${relativePath}`,
    })),
    readBranchComparisonDiff: vi.fn(async ({ relativePath }: { relativePath: string }) => ({
      oldContent: `branch-old:${relativePath}`,
      newContent: `branch-new:${relativePath}`,
    })),
    refreshDiffTabContent: vi.fn(),
  };
}

async function flushRefreshWork() {
  await vi.runAllTimersAsync();
}

function createDaemonStatusHarness() {
  const state: { listener: ((status: DaemonConnectionStatus) => void) | null } = { listener: null };
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((listener: (status: DaemonConnectionStatus) => void) => {
    state.listener = listener;
    return unsubscribe;
  });

  return {
    subscribe,
    unsubscribe,
    emit(status: DaemonConnectionStatus) {
      state.listener?.(status);
    },
  };
}

describe("useOpenTabAutoRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    mocked.listenersByName.clear();
    vi.clearAllMocks();
  });

  it("refreshes only matching diff tabs when workspace files change", async () => {
    const commands = createCommands();
    const tabs: RefreshableOpenTab[] = [
      { id: "diff-1", kind: "diff", path: "src/changed.ts" },
      { id: "diff-2", kind: "diff", path: "src/other.ts" },
      { id: "diff-3", kind: "diff", path: "src/dirty.ts" },
    ];

    renderHook(() =>
      useOpenTabAutoRefresh({
        workspaceId: "workspace-1",
        tabs,
        commands: commands,
      }),
    );

    // Flush the mount-time eager refresh (first call loads existing tabs),
    // then clear so the event assertions below measure only the event path.
    await flushRefreshWork();
    commands.readDiff.mockClear();
    commands.refreshDiffTabContent.mockClear();

    emitDaemonEvent("workspace.files.changed", {
      workspaceId: "workspace-1",
      workspaceWorktreePath: "/repo",
      changedRelativePaths: ["src/changed.ts", "src/dirty.ts"],
    });
    await flushRefreshWork();

    expect(commands.readDiff).toHaveBeenCalledTimes(2);
    expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/changed.ts" });
    expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/dirty.ts" });
    expect(commands.refreshDiffTabContent).toHaveBeenCalledWith({
      tabId: "diff-1",
      path: "src/changed.ts",
      oldContent: "old:src/changed.ts",
      newContent: "new:src/changed.ts",
    });
  });

  it("ignores file changes from other workspaces", async () => {
    const commands = createCommands();
    const tabs: RefreshableOpenTab[] = [{ id: "diff-1", kind: "diff", path: "src/changed.ts" }];

    renderHook(() =>
      useOpenTabAutoRefresh({
        workspaceId: "workspace-1",
        tabs,
        commands: commands,
      }),
    );

    // Flush the mount-time eager refresh (first call loads existing tabs),
    // then clear so the event assertions below measure only the event path.
    await flushRefreshWork();
    commands.readDiff.mockClear();
    commands.refreshDiffTabContent.mockClear();

    emitDaemonEvent("workspace.files.changed", {
      workspaceId: "other",
      workspaceWorktreePath: "/other",
      changedRelativePaths: ["src/changed.ts"],
    });
    await flushRefreshWork();

    expect(commands.readDiff).not.toHaveBeenCalled();
  });

  it("refreshes diff tabs when git changes", async () => {
    const commands = createCommands();
    const tabs: RefreshableOpenTab[] = [
      { id: "diff-1", kind: "diff", path: "src/changed.ts" },
      { id: "diff-2", kind: "diff", path: "src/branch.ts", source: { kind: "branch", targetBranch: "main" } },
    ];

    renderHook(() =>
      useOpenTabAutoRefresh({
        workspaceId: "workspace-1",
        tabs,
        commands: commands,
      }),
    );

    // Flush the mount-time eager refresh (first call loads existing tabs),
    // then clear so the event assertions below measure only the event path.
    await flushRefreshWork();
    commands.readDiff.mockClear();
    commands.refreshDiffTabContent.mockClear();

    emitDaemonEvent("git.changed", { workspaceId: "workspace-1", workspaceWorktreePath: "/repo" });
    await flushRefreshWork();

    expect(commands.readDiff).toHaveBeenCalledTimes(1);
    expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/changed.ts" });
    expect(commands.readBranchComparisonDiff).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      targetBranch: "main",
      relativePath: "src/branch.ts",
    });
    expect(commands.refreshDiffTabContent).toHaveBeenCalledTimes(2);
  });

  it("unsubscribes event listeners on unmount", () => {
    const commands = createCommands();
    const tabs: RefreshableOpenTab[] = [{ id: "diff-1", kind: "diff", path: "src/changed.ts" }];

    const { unmount } = renderHook(() =>
      useOpenTabAutoRefresh({
        workspaceId: "workspace-1",
        tabs,
        commands: commands,
      }),
    );

    expect(mocked.listenersByName.get("workspace.files.changed")?.size).toBe(1);
    expect(mocked.listenersByName.get("git.changed")?.size).toBe(1);

    unmount();

    expect(mocked.listenersByName.size).toBe(0);
  });

  describe("daemon reconnect refresh", () => {
    it("re-reads all diff tabs when daemon reconnects after disconnect", async () => {
      const commands = createCommands();
      const tabs: RefreshableOpenTab[] = [
        { id: "diff-1", kind: "diff", path: "src/a.ts" },
        { id: "diff-2", kind: "diff", path: "src/b.ts" },
        { id: "diff-1", kind: "diff", path: "src/c.ts" },
      ];

      const daemonHarness = createDaemonStatusHarness();

      renderHook(() =>
        useOpenTabAutoRefresh({
          workspaceId: "workspace-1",
          tabs,
          commands,
          subscribeDaemonConnectionStatus: daemonHarness.subscribe,
        }),
      );

      expect(daemonHarness.subscribe).toHaveBeenCalledOnce();

      // Simulate daemon disconnect then reconnect.
      daemonHarness.emit("disconnected");
      daemonHarness.emit("connected");
      await flushRefreshWork();

      // Every open file tab is re-read on reconnect (dirty gating in Files store).
      expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/a.ts" });
      expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/b.ts" });
      // Diff tab should also be refreshed.
      expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/c.ts" });
    });

    it("does not refresh when connected fires without prior disconnect", async () => {
      const commands = createCommands();
      const tabs: RefreshableOpenTab[] = [{ id: "diff-1", kind: "diff", path: "src/a.ts" }];

      const daemonHarness = createDaemonStatusHarness();

      renderHook(() =>
        useOpenTabAutoRefresh({
          workspaceId: "workspace-1",
          tabs,
          commands,
          subscribeDaemonConnectionStatus: daemonHarness.subscribe,
        }),
      );

      // Flush the mount-time eager refresh (first call loads existing tabs),
      // then clear so the event assertions below measure only the event path.
      await flushRefreshWork();
      commands.readDiff.mockClear();
      commands.refreshDiffTabContent.mockClear();

      // Fire "connected" without any prior "disconnected".
      daemonHarness.emit("connected");
      await flushRefreshWork();

      expect(commands.readDiff).not.toHaveBeenCalled();
    });

    it("does not refresh on second connected if no new disconnect occurred", async () => {
      const commands = createCommands();
      const tabs: RefreshableOpenTab[] = [{ id: "diff-1", kind: "diff", path: "src/a.ts" }];

      const daemonHarness = createDaemonStatusHarness();

      renderHook(() =>
        useOpenTabAutoRefresh({
          workspaceId: "workspace-1",
          tabs,
          commands,
          subscribeDaemonConnectionStatus: daemonHarness.subscribe,
        }),
      );

      // Flush the mount-time eager refresh (first call loads existing tabs),
      // then clear so the event assertions below measure only the event path.
      await flushRefreshWork();
      commands.readDiff.mockClear();
      commands.refreshDiffTabContent.mockClear();

      // First reconnect.
      daemonHarness.emit("disconnected");
      daemonHarness.emit("connected");
      await flushRefreshWork();

      expect(commands.readDiff).toHaveBeenCalledTimes(1);

      // Second "connected" without a new "disconnected" in between.
      daemonHarness.emit("connected");
      await flushRefreshWork();

      // Should NOT trigger a second refresh.
      expect(commands.readDiff).toHaveBeenCalledTimes(1);
    });

    it("unsubscribes daemon connection status listener on unmount", () => {
      const commands = createCommands();
      const tabs: RefreshableOpenTab[] = [{ id: "diff-1", kind: "diff", path: "src/a.ts" }];
      const daemonHarness = createDaemonStatusHarness();

      const { unmount } = renderHook(() =>
        useOpenTabAutoRefresh({
          workspaceId: "workspace-1",
          tabs,
          commands,
          subscribeDaemonConnectionStatus: daemonHarness.subscribe,
        }),
      );

      unmount();

      expect(daemonHarness.unsubscribe).toHaveBeenCalledOnce();
    });
  });

  describe("eager refresh for newly-opened tabs", () => {
    it("refreshes new diff tabs added after initial mount", async () => {
      const commands = createCommands();
      const initialTabs: RefreshableOpenTab[] = [{ id: "diff-1", kind: "diff", path: "src/a.ts" }];

      const { rerender } = renderHook(
        ({ tabs }) =>
          useOpenTabAutoRefresh({
            workspaceId: "workspace-1",
            tabs,
            commands,
          }),
        { initialProps: { tabs: initialTabs } },
      );

      // Flush the mount-time eager refresh (first call loads existing tabs),
      // then clear so the event assertions below measure only the event path.
      await flushRefreshWork();
      commands.readDiff.mockClear();
      commands.refreshDiffTabContent.mockClear();

      await flushRefreshWork();
      expect(commands.readDiff).not.toHaveBeenCalled();

      // Add a new diff tab.
      const updatedTabs: RefreshableOpenTab[] = [
        ...initialTabs,
        { id: "diff-1", kind: "diff", path: "src/changed.ts" },
      ];
      rerender({ tabs: updatedTabs });
      await flushRefreshWork();

      expect(commands.readDiff).toHaveBeenCalledWith({ workspaceId: "workspace-1", relativePath: "src/changed.ts" });
      expect(commands.refreshDiffTabContent).toHaveBeenCalledWith({
        tabId: "diff-1",
        path: "src/changed.ts",
        oldContent: "old:src/changed.ts",
        newContent: "new:src/changed.ts",
      });
    });
  });
});
