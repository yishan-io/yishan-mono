// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import { agentSessionStore } from "../../../domains/agent/state/agentSessionStore";
import { chatStore } from "../../../domains/agent/state/chatStore";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { workspaceCreateProgressStore } from "../../../domains/workspace/state/workspaceCreateProgressStore";
import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  recordExplicitlyClosedTerminalTabId,
} from "../../terminal/runtime/terminalCloseTombstones";

import { getWorkspaces } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { createDaemonEventTestBus } from "../../../events/daemonEvents.testUtils";
import { workspaceLifecycleNoticeStore } from "../state/workspaceLifecycleNoticeStore";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { createWorkspaceEventHandlers } from "./workspaceEventHandlers";

let testBus = createDaemonEventTestBus();
beforeEach(() => {
  testBus = createDaemonEventTestBus();
});

function createGitChangedHarness() {
  return {
    subscribeGitChanged: testBus.subscribed("git.changed"),
    unsubscribe: testBus.unsubscribed("git.changed"),
    emit(workspaceId: string | undefined, workspaceWorktreePath: string, affectsBranch = true, currentBranch?: string) {
      testBus.emit("git.changed", { workspaceId, workspaceWorktreePath, affectsBranch, currentBranch });
    },
  };
}

/**
 * Creates one in-memory workspace.files.changed subscription harness.
 */
function createWorkspaceFilesChangedHarness() {
  return {
    subscribeWorkspaceFilesChanged: testBus.subscribed("workspace.files.changed"),
    unsubscribe: testBus.unsubscribed("workspace.files.changed"),
    emit(workspaceId: string | undefined, workspaceWorktreePath: string, changedRelativePaths?: string[]) {
      testBus.emit("workspace.files.changed", { workspaceId, workspaceWorktreePath, changedRelativePaths });
    },
  };
}

/**
 * Creates one in-memory app.notification subscription harness.
 */
function createInAppNotificationHarness() {
  return {
    subscribeInAppNotification: testBus.subscribed("notification.event"),
    unsubscribe: testBus.unsubscribed("notification.event"),
    emit(payload: DaemonEventPayload<"notification.event">) {
      testBus.emit("notification.event", payload);
    },
  };
}

function createDaemonConnectionStatusHarness() {
  let listener: ((status: "connected" | "connecting" | "disconnected") => void) | null = null;
  const unsubscribe = vi.fn();
  const subscribeDaemonConnectionStatus = vi.fn(
    (nextListener: (status: "connected" | "connecting" | "disconnected") => void) => {
      listener = nextListener;
      return () => {
        unsubscribe();
        listener = null;
      };
    },
  );

  return {
    subscribeDaemonConnectionStatus,
    unsubscribe,
    emit(status: "connected" | "connecting" | "disconnected") {
      listener?.(status);
    },
  };
}

function createWorkspacePullRequestUpdatedHarness() {
  return {
    subscribeWorkspacePullRequestUpdated: testBus.subscribed("workspace.pullRequest.updated"),
    unsubscribe: testBus.unsubscribed("workspace.pullRequest.updated"),
    emit(payload: DaemonEventPayload<"workspace.pullRequest.updated">) {
      testBus.emit("workspace.pullRequest.updated", payload);
    },
  };
}

function createWorkspaceSnapshotChangedHarness() {
  return {
    subscribeWorkspaceSnapshotChanged: testBus.subscribed("workspace.snapshot.changed"),
    unsubscribe: testBus.unsubscribed("workspace.snapshot.changed"),
    emit(payload: DaemonEventPayload<"workspace.snapshot.changed">) {
      testBus.emit("workspace.snapshot.changed", payload);
    },
  };
}

function createWorkspaceCreateCompletedHarness() {
  return {
    subscribeWorkspaceCreateCompleted: testBus.subscribed("workspace.create.completed"),
    unsubscribe: testBus.unsubscribed("workspace.create.completed"),
    emit(payload: DaemonEventPayload<"workspace.create.completed">) {
      testBus.emit("workspace.create.completed", payload);
    },
  };
}

function createWorkspaceCreateStartedHarness() {
  return {
    subscribeWorkspaceCreateStarted: testBus.subscribed("workspace.create.started"),
    unsubscribe: testBus.unsubscribed("workspace.create.started"),
    emit(payload: DaemonEventPayload<"workspace.create.started">) {
      testBus.emit("workspace.create.started", payload);
    },
  };
}

function createWorkspaceCreateProgressHarness() {
  return {
    subscribeWorkspaceCreateProgress: testBus.subscribed("workspace.create.progress"),
    unsubscribe: testBus.unsubscribed("workspace.create.progress"),
    emit(payload: DaemonEventPayload<"workspace.create.progress">) {
      testBus.emit("workspace.create.progress", payload);
    },
  };
}

function createTerminalSessionChangedHarness() {
  return {
    subscribeTerminalSessionChanged: testBus.subscribed("terminal.session.changed"),
    unsubscribe: testBus.unsubscribed("terminal.session.changed"),
    emit(payload: DaemonEventPayload<"terminal.session.changed">) {
      testBus.emit("terminal.session.changed", payload);
    },
  };
}

const initialTabStoreState = tabStore.getState();
const initialAgentSessionState = agentSessionStore.getState();
const initialWorkspaceCreateProgressStoreState = workspaceCreateProgressStore.getState();

describe("createWorkspaceEventHandlers", () => {
  beforeEach(() => {
    tabStore.setState(initialTabStoreState, true);
    agentSessionStore.setState(initialAgentSessionState, true);
    workspaceCreateProgressStore.setState(initialWorkspaceCreateProgressStoreState, true);
    __resetExplicitlyClosedTerminalTabIdsForTests();
  });

  afterEach(() => {
    tabStore.setState(initialTabStoreState, true);
    agentSessionStore.setState(initialAgentSessionState, true);
    workspaceCreateProgressStore.setState(initialWorkspaceCreateProgressStoreState, true);
    __resetExplicitlyClosedTerminalTabIdsForTests();
  });

  it("subscribes once and forwards git changed events to store action", () => {
    vi.useFakeTimers();
    try {
      const harness = createGitChangedHarness();
      const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
      const inAppNotificationHarness = createInAppNotificationHarness();
      const daemonConnectionHarness = createDaemonConnectionStatusHarness();
      const incrementFileTreeRefreshVersion = vi.fn();
      const incrementGitRefreshVersion = vi.fn();
      const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
      const recordWorkspaceUnreadNotification = vi.fn();
      const dispatchSystemNotification = vi.fn(async () => undefined);
      const playNotificationSound = vi.fn(async () => undefined);

      const startBindings = createWorkspaceEventHandlers({
        subscribe: testBus.subscribe,
        subscribeDaemonConnectionStatus: daemonConnectionHarness.subscribeDaemonConnectionStatus,
        listWorkspaceWorktreePaths: () => ["/tmp/repo/.worktrees/task-1"],
        incrementFileTreeRefreshVersion,
        incrementGitRefreshVersion,
      });

      const stopBindings = startBindings();
      harness.emit("ws-1", "/tmp/repo/.worktrees/task-1");
      vi.advanceTimersByTime(2_000);

      expect(harness.subscribeGitChanged).toHaveBeenCalledTimes(1);
      expect(incrementGitRefreshVersion).toHaveBeenCalledWith("/tmp/repo/.worktrees/task-1");

      stopBindings();
      expect(harness.unsubscribe).toHaveBeenCalledTimes(1);
      expect(workspaceFilesHarness.unsubscribe).toHaveBeenCalledTimes(1);
      expect(daemonConnectionHarness.unsubscribe).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forces file tree and git refresh after daemon reconnect", async () => {
    vi.useFakeTimers();
    try {
      const gitHarness = createGitChangedHarness();
      const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
      const inAppNotificationHarness = createInAppNotificationHarness();
      const daemonConnectionHarness = createDaemonConnectionStatusHarness();
      const incrementFileTreeRefreshVersion = vi.fn();
      const incrementGitRefreshVersion = vi.fn();
      const loadWorkspaceSnapshot = vi.fn(async () => undefined);
      const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
      const recordWorkspaceUnreadNotification = vi.fn();
      const dispatchSystemNotification = vi.fn(async () => undefined);
      const playNotificationSound = vi.fn(async () => undefined);

      const startBindings = createWorkspaceEventHandlers({
        subscribe: testBus.subscribe,
        subscribeDaemonConnectionStatus: daemonConnectionHarness.subscribeDaemonConnectionStatus,
        listWorkspaceWorktreePaths: () => ["/tmp/repo/.worktrees/task-1"],
        refreshWorkspaceLists: loadWorkspaceSnapshot,
        incrementFileTreeRefreshVersion,
        incrementGitRefreshVersion,
      });

      const stopBindings = startBindings();
      daemonConnectionHarness.emit("connected");
      daemonConnectionHarness.emit("disconnected");
      daemonConnectionHarness.emit("connecting");
      daemonConnectionHarness.emit("connected");
      await Promise.resolve();
      vi.advanceTimersByTime(2_000);

      expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
      expect(incrementFileTreeRefreshVersion).toHaveBeenCalledWith("/tmp/repo/.worktrees/task-1", []);
      expect(incrementGitRefreshVersion).toHaveBeenCalledWith("/tmp/repo/.worktrees/task-1");

      stopBindings();
    } finally {
      vi.useRealTimers();
    }
  });

  it("logs clear diagnostics when reconnect recovery fails", async () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const daemonConnectionHarness = createDaemonConnectionStatusHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);
    const loadWorkspaceSnapshot = vi.fn(async () => undefined);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      subscribeDaemonConnectionStatus: daemonConnectionHarness.subscribeDaemonConnectionStatus,
      listWorkspaceWorktreePaths: () => {
        throw new Error("failed to enumerate workspaces");
      },
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
      refreshWorkspaceLists: loadWorkspaceSnapshot,
    });

    const stopBindings = startBindings();
    daemonConnectionHarness.emit("connected");
    daemonConnectionHarness.emit("disconnected");
    daemonConnectionHarness.emit("connected");
    await Promise.resolve();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "[backendEventStoreBindings] Failed to recover workspace views after daemon reconnect",
      expect.any(Error),
    );

    stopBindings();
    consoleErrorSpy.mockRestore();
  });

  it("forwards workspace file updates to file tree and git refresh actions", () => {
    vi.useFakeTimers();
    try {
      const gitHarness = createGitChangedHarness();
      const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
      const inAppNotificationHarness = createInAppNotificationHarness();
      const incrementFileTreeRefreshVersion = vi.fn();
      const incrementGitRefreshVersion = vi.fn();
      const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
      const recordWorkspaceUnreadNotification = vi.fn();
      const dispatchSystemNotification = vi.fn(async () => undefined);
      const playNotificationSound = vi.fn(async () => undefined);

      const startBindings = createWorkspaceEventHandlers({
        subscribe: testBus.subscribe,
        incrementFileTreeRefreshVersion,
        incrementGitRefreshVersion,
      });

      const stopBindings = startBindings();
      workspaceFilesHarness.emit("ws-1", "/tmp/repo/.worktrees/task-1", ["src/test.md"]);
      vi.advanceTimersByTime(2_000);

      expect(incrementFileTreeRefreshVersion).toHaveBeenCalledTimes(1);
      expect(incrementFileTreeRefreshVersion).toHaveBeenCalledWith("/tmp/repo/.worktrees/task-1", ["src/test.md"]);
      expect(incrementGitRefreshVersion).toHaveBeenCalledTimes(1);
      expect(incrementGitRefreshVersion).toHaveBeenCalledWith("/tmp/repo/.worktrees/task-1");

      stopBindings();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stores workspace pull request updates", () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const prHarness = createWorkspacePullRequestUpdatedHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const setWorkspacePullRequest = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
      setWorkspacePullRequest,
    });

    const stopBindings = startBindings();
    prHarness.emit({
      workspaceId: "workspace-1",
      workspaceWorktreePath: "/tmp/repo",
      pullRequest: { number: 42, title: "PR" },
    });

    expect(setWorkspacePullRequest).toHaveBeenCalledWith("workspace-1", { number: 42, title: "PR" });

    stopBindings();
  });

  it("refreshes workspace snapshot on matching organization invalidation", async () => {
    vi.useFakeTimers();
    try {
      const gitHarness = createGitChangedHarness();
      const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
      const inAppNotificationHarness = createInAppNotificationHarness();
      const snapshotHarness = createWorkspaceSnapshotChangedHarness();
      const incrementFileTreeRefreshVersion = vi.fn();
      const incrementGitRefreshVersion = vi.fn();
      const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
      const recordWorkspaceUnreadNotification = vi.fn();
      const dispatchSystemNotification = vi.fn(async () => undefined);
      const playNotificationSound = vi.fn(async () => undefined);
      const loadWorkspaceSnapshot = vi.fn(async () => undefined);

      const startBindings = createWorkspaceEventHandlers({
        subscribe: testBus.subscribe,
        incrementFileTreeRefreshVersion,
        incrementGitRefreshVersion,
        refreshWorkspaceLists: loadWorkspaceSnapshot,
        getSelectedOrganizationId: () => "org-1",
      });

      const stopBindings = startBindings();
      snapshotHarness.emit({
        organizationId: "org-1",
        resource: "workspace",
        change: "created",
        projectId: "project-1",
        workspaceId: "workspace-1",
      });
      vi.advanceTimersByTime(300);
      await Promise.resolve();

      expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
      stopBindings();
    } finally {
      vi.useRealTimers();
    }
  });

  it("still refreshes workspace snapshot when selected organization is unavailable", async () => {
    vi.useFakeTimers();
    try {
      const gitHarness = createGitChangedHarness();
      const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
      const inAppNotificationHarness = createInAppNotificationHarness();
      const snapshotHarness = createWorkspaceSnapshotChangedHarness();
      const incrementFileTreeRefreshVersion = vi.fn();
      const incrementGitRefreshVersion = vi.fn();
      const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
      const recordWorkspaceUnreadNotification = vi.fn();
      const dispatchSystemNotification = vi.fn(async () => undefined);
      const playNotificationSound = vi.fn(async () => undefined);
      const loadWorkspaceSnapshot = vi.fn(async () => undefined);

      const startBindings = createWorkspaceEventHandlers({
        subscribe: testBus.subscribe,
        incrementFileTreeRefreshVersion,
        incrementGitRefreshVersion,
        refreshWorkspaceLists: loadWorkspaceSnapshot,
        getSelectedOrganizationId: () => undefined,
      });

      const stopBindings = startBindings();
      snapshotHarness.emit({
        organizationId: "org-1",
        resource: "workspace",
        change: "created",
        projectId: "project-1",
        workspaceId: "workspace-1",
      });
      vi.advanceTimersByTime(300);
      await Promise.resolve();

      expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
      stopBindings();
    } finally {
      vi.useRealTimers();
    }
  });

  it("coalesces invalidations before a pending refresh starts and refreshes again for later ones", async () => {
    vi.useFakeTimers();
    try {
      const gitHarness = createGitChangedHarness();
      const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
      const inAppNotificationHarness = createInAppNotificationHarness();
      const snapshotHarness = createWorkspaceSnapshotChangedHarness();
      const incrementFileTreeRefreshVersion = vi.fn();
      const incrementGitRefreshVersion = vi.fn();
      const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
      const recordWorkspaceUnreadNotification = vi.fn();
      const dispatchSystemNotification = vi.fn(async () => undefined);
      const playNotificationSound = vi.fn(async () => undefined);
      const loadWorkspaceSnapshot = vi.fn(async () => undefined);

      const startBindings = createWorkspaceEventHandlers({
        subscribe: testBus.subscribe,
        incrementFileTreeRefreshVersion,
        incrementGitRefreshVersion,
        refreshWorkspaceLists: loadWorkspaceSnapshot,
        getSelectedOrganizationId: () => "org-1",
      });

      const stopBindings = startBindings();
      snapshotHarness.emit({
        organizationId: "org-1",
        resource: "workspace",
        change: "created",
        projectId: "project-1",
        workspaceId: "workspace-1",
      });
      snapshotHarness.emit({
        organizationId: "org-1",
        resource: "workspace",
        change: "updated",
        projectId: "project-1",
        workspaceId: "workspace-1",
      });

      vi.advanceTimersByTime(300);
      await Promise.resolve();
      expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(300);
      expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);

      snapshotHarness.emit({
        organizationId: "org-1",
        resource: "workspace",
        change: "updated",
        projectId: "project-1",
        workspaceId: "workspace-1",
      });
      vi.advanceTimersByTime(300);
      await Promise.resolve();
      expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
      stopBindings();
    } finally {
      vi.useRealTimers();
    }
  });

  it("refreshes workspace snapshot when create completion arrives before the placeholder exists", async () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const createCompletedHarness = createWorkspaceCreateCompletedHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);
    const loadWorkspaceSnapshot = vi.fn(async () => undefined);

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
      refreshWorkspaceLists: loadWorkspaceSnapshot,
    });

    const stopBindings = startBindings();
    createCompletedHarness.emit({
      workspaceId: "workspace-1",
      worktreePath: "/tmp/repo/.worktrees/feature-a",
    });
    await Promise.resolve();

    expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    stopBindings();
  });

  it("shows the setup script warnings that arrive with create completion", async () => {
    const createCompletedHarness = createWorkspaceCreateCompletedHarness();
    seedWorkspaces([
      {
        id: "workspace-1",
        projectId: "project-1",
        repoId: "project-1",
        name: "Feature A",
        title: "Feature A",
        summaryId: "workspace-1",
        sourceBranch: "main",
        branch: "feature-a",
      },
    ]);
    const stopBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion: vi.fn(),
      incrementGitRefreshVersion: vi.fn(),
      refreshWorkspaceLists: vi.fn(async () => undefined),
    })();

    createCompletedHarness.emit({
      workspaceId: "workspace-1",
      worktreePath: "/tmp/repo/.worktrees/feature-a",
      lifecycleScriptWarnings: [
        {
          scriptKind: "setup",
          timedOut: false,
          message: "pnpm install failed",
          command: "pnpm install",
          stdoutExcerpt: "",
          stderrExcerpt: "ERR",
          exitCode: 1,
          signal: null,
          logFilePath: null,
        },
      ],
    });

    expect(workspaceLifecycleNoticeStore.getState().noticeQueue).toEqual([
      expect.objectContaining({ workspaceName: "Feature A" }),
    ]);
    stopBindings();
    workspaceLifecycleNoticeStore.setState({ noticeQueue: [] });
  });

  it("does not mutate a server-backed provisioning row on completion and triggers snapshot reload", async () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const createProgressHarness = createWorkspaceCreateProgressHarness();
    const createCompletedHarness = createWorkspaceCreateCompletedHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);
    const loadWorkspaceSnapshot = vi.fn(async () => undefined);

    seedWorkspaces([
      {
        id: "workspace-1",
        organizationId: "org-1",
        projectId: "project-1",
        repoId: "project-1",
        name: "feature-a",
        title: "feature-a",
        sourceBranch: "main",
        branch: "feature-a",
        summaryId: "workspace-1",
        worktreePath: "",
        nodeId: "node-1",
        kind: "managed",
        status: "provisioning",
      },
    ]);

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
      refreshWorkspaceLists: loadWorkspaceSnapshot,
    });

    const stopBindings = startBindings();
    createProgressHarness.emit({
      workspaceId: "workspace-1",
      stepId: "worktree",
      label: "Fetch & create worktree",
      status: "running",
      createdAt: "2026-06-28T01:00:00.000Z",
    });
    createCompletedHarness.emit({
      workspaceId: "workspace-1",
      worktreePath: "/tmp/repo/.worktrees/feature-a",
    });
    await Promise.resolve();

    expect(getWorkspaces()).toEqual([
      expect.objectContaining({
        id: "workspace-1",
        worktreePath: "",
        status: "provisioning",
      }),
    ]);
    expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    stopBindings();
  });

  it("does not mutate a server-backed provisioning row when completion has no progress entry", async () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const createCompletedHarness = createWorkspaceCreateCompletedHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);
    const loadWorkspaceSnapshot = vi.fn(async () => undefined);

    seedWorkspaces([
      {
        id: "workspace-1",
        organizationId: "org-1",
        projectId: "project-1",
        repoId: "project-1",
        name: "feature-a",
        title: "feature-a",
        sourceBranch: "main",
        branch: "feature-a",
        summaryId: "workspace-1",
        worktreePath: "",
        nodeId: "node-1",
        kind: "managed",
        status: "provisioning",
      },
    ]);

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
      refreshWorkspaceLists: loadWorkspaceSnapshot,
    });

    const stopBindings = startBindings();
    createCompletedHarness.emit({
      workspaceId: "workspace-1",
      worktreePath: "/tmp/repo/.worktrees/feature-a",
    });
    await Promise.resolve();

    expect(getWorkspaces()).toEqual([
      expect.objectContaining({
        id: "workspace-1",
        worktreePath: "",
        status: "provisioning",
      }),
    ]);
    expect(workspaceCreateProgressStore.getState().progressByWorkspaceId["workspace-1"]).toBeUndefined();
    expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    stopBindings();
  });

  it("does not add a workspace row on create start, tracks progress, and reloads snapshot on completion", async () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const createStartedHarness = createWorkspaceCreateStartedHarness();
    const createProgressHarness = createWorkspaceCreateProgressHarness();
    const createCompletedHarness = createWorkspaceCreateCompletedHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);
    const loadWorkspaceSnapshot = vi.fn(async () => undefined);

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
      refreshWorkspaceLists: loadWorkspaceSnapshot,
    });

    const stopBindings = startBindings();
    createStartedHarness.emit({
      workspaceId: "workspace-1",
      organizationId: "org-1",
      projectId: "project-1",
      workspaceName: "feature-a",
      sourceBranch: "main",
      branch: "feature-a",
      nodeId: "node-1",
    });
    createProgressHarness.emit({
      workspaceId: "workspace-1",
      stepId: "worktree",
      label: "Fetch & create worktree",
      status: "running",
      createdAt: "2026-06-28T01:00:00.000Z",
    });
    createCompletedHarness.emit({
      workspaceId: "workspace-1",
      worktreePath: "/tmp/repo/.worktrees/feature-a",
    });
    await Promise.resolve();

    expect(getWorkspaces()).toEqual([]);
    expect(workspaceCreateProgressStore.getState().progressByWorkspaceId["workspace-1"]).toBeUndefined();
    // Snapshot reload always fires on completion to pick up authoritative API
    // status and clear the provisioning spinner (even if daemon PATCH event
    // was dropped).
    expect(loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);

    stopBindings();
  });

  it("shows an agent chat when workspace-create completion carries a task-run session", () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const terminalSessionHarness = createTerminalSessionChangedHarness();
    const createCompletedHarness = createWorkspaceCreateCompletedHarness();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);

    workspaceSelectionStore.setState({
      activeWorkspaceId: "workspace-1",
    });
    seedWorkspaces([
      {
        id: "workspace-1",
        name: "Workspace 1",
        title: "Workspace 1",
        repoId: "repo-1",
        sourceBranch: "main",
        branch: "main",
        summaryId: "summary-1",
        status: "provisioning",
        preserveOnMissingSnapshot: true,
        worktreePath: "",
      },
    ]);
    tabStore.setState({
      ...tabStore.getState(),
      tabs: [],
      selectedTabId: "",
      selectedTabIdByWorkspaceId: {},
    });

    const startBindings = createWorkspaceEventHandlers({
      subscribe: testBus.subscribe,
      incrementFileTreeRefreshVersion,
      incrementGitRefreshVersion,
    });

    const stopBindings = startBindings();
    createCompletedHarness.emit({
      workspaceId: "workspace-1",
      worktreePath: "/tmp/workspace-1",
      taskRunSessionId: "chat-task-1",
      taskRunTitle: "Task: investigate bug",
      taskRunStatus: "started",
    } as DaemonEventPayload<"workspace.create.completed">);

    // The daemon runs the task under this session id: the chat resumes (attaches), it is not a fresh chat.
    expect(Object.values(agentSessionStore.getState().sessions)).toEqual([
      {
        id: "chat-task-1",
        workspaceId: "workspace-1",
        title: "Task: investigate bug",
        cwd: "/tmp/workspace-1",
        view: "full",
        status: "live",
        reveal: true,
      },
    ]);

    stopBindings();
  });
});
