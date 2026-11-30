// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import { chatStore } from "../../../domains/agent/state/chatStore";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { workspaceCreateProgressStore } from "../../../domains/workspace/state/workspaceCreateProgressStore";
import { createDaemonEventTestBus } from "../../../events/daemonEvents.testUtils";
import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  recordExplicitlyClosedTerminalTabId,
} from "../../terminal/runtime/terminalCloseTombstones";

import { createNotificationEventHandlers } from "../../notification/subscriptions/notificationEventHandlers";
import { clearAgentStatusForSession } from "./agentSessionLifecycle";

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
const initialWorkspaceCreateProgressStoreState = workspaceCreateProgressStore.getState();

describe("clearAgentStatusForSession", () => {
  beforeEach(() => {
    tabStore.setState(initialTabStoreState, true);
    workspaceCreateProgressStore.setState(initialWorkspaceCreateProgressStoreState, true);
    __resetExplicitlyClosedTerminalTabIdsForTests();
  });

  afterEach(() => {
    tabStore.setState(initialTabStoreState, true);
    workspaceCreateProgressStore.setState(initialWorkspaceCreateProgressStoreState, true);
    __resetExplicitlyClosedTerminalTabIdsForTests();
  });

  it("clearAgentStatusForSession removes lifecycle entries for a closed tab and clears workspace status", async () => {
    const gitHarness = createGitChangedHarness();
    const workspaceFilesHarness = createWorkspaceFilesChangedHarness();
    const inAppNotificationHarness = createInAppNotificationHarness();
    const setWorkspaceAgentStatusByWorkspaceId = vi.fn();
    const incrementFileTreeRefreshVersion = vi.fn();
    const incrementGitRefreshVersion = vi.fn();
    const recordWorkspaceUnreadNotification = vi.fn();
    const dispatchSystemNotification = vi.fn(async () => undefined);
    const playNotificationSound = vi.fn(async () => undefined);

    const initialChatState = chatStore.getState();
    chatStore.setState({
      setWorkspaceAgentStatusByWorkspaceId,
    });

    const startBindings = createNotificationEventHandlers({
      subscribe: testBus.subscribe,
      setWorkspaceAgentStatusByWorkspaceId,
      recordWorkspaceUnreadNotification,
      dispatchSystemNotification,
      playNotificationSound,
    });

    const stopBindings = startBindings();

    inAppNotificationHarness.emit({
      id: "notif-1",
      title: "Run started",
      tone: "success",
      createdAt: "2026-06-26T10:00:00.000Z",
      workspaceId: "workspace-1",
      silent: true,
      observerStatus: {
        normalizedEventType: "start",
        sessionKey: "workspace-1:tab-agent-1:pane-1",
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(setWorkspaceAgentStatusByWorkspaceId).toHaveBeenLastCalledWith({ "workspace-1": "running" });

    clearAgentStatusForSession("tab-agent-1");

    expect(setWorkspaceAgentStatusByWorkspaceId).toHaveBeenLastCalledWith({});

    stopBindings();
    chatStore.setState(initialChatState, true);
  });
});
