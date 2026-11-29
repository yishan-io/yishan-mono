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
import { clearTerminalAgentStatus } from "./agentSessionLifecycle";

let testBus = createDaemonEventTestBus();
beforeEach(() => {
  testBus = createDaemonEventTestBus();
});

function createGitChangedHarness() {
  return {
    subscribeGitChanged: testBus.subscribed("gitChanged"),
    unsubscribe: testBus.unsubscribed("gitChanged"),
    emit(workspaceId: string | undefined, workspaceWorktreePath: string, affectsBranch = true, currentBranch?: string) {
      testBus.emit("gitChanged", { workspaceId, workspaceWorktreePath, affectsBranch, currentBranch });
    },
  };
}

/**
 * Creates one in-memory workspace.files.changed subscription harness.
 */
function createWorkspaceFilesChangedHarness() {
  return {
    subscribeWorkspaceFilesChanged: testBus.subscribed("workspaceFilesChanged"),
    unsubscribe: testBus.unsubscribed("workspaceFilesChanged"),
    emit(workspaceId: string | undefined, workspaceWorktreePath: string, changedRelativePaths?: string[]) {
      testBus.emit("workspaceFilesChanged", { workspaceId, workspaceWorktreePath, changedRelativePaths });
    },
  };
}

/**
 * Creates one in-memory app.notification subscription harness.
 */
function createInAppNotificationHarness() {
  return {
    subscribeInAppNotification: testBus.subscribed("notificationEvent"),
    unsubscribe: testBus.unsubscribed("notificationEvent"),
    emit(payload: DaemonEventPayload<"notificationEvent">) {
      testBus.emit("notificationEvent", payload);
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
    subscribeWorkspacePullRequestUpdated: testBus.subscribed("workspacePullRequestUpdated"),
    unsubscribe: testBus.unsubscribed("workspacePullRequestUpdated"),
    emit(payload: DaemonEventPayload<"workspacePullRequestUpdated">) {
      testBus.emit("workspacePullRequestUpdated", payload);
    },
  };
}

function createWorkspaceSnapshotChangedHarness() {
  return {
    subscribeWorkspaceSnapshotChanged: testBus.subscribed("workspaceSnapshotChanged"),
    unsubscribe: testBus.unsubscribed("workspaceSnapshotChanged"),
    emit(payload: DaemonEventPayload<"workspaceSnapshotChanged">) {
      testBus.emit("workspaceSnapshotChanged", payload);
    },
  };
}

function createWorkspaceCreateCompletedHarness() {
  return {
    subscribeWorkspaceCreateCompleted: testBus.subscribed("workspaceCreateCompleted"),
    unsubscribe: testBus.unsubscribed("workspaceCreateCompleted"),
    emit(payload: DaemonEventPayload<"workspaceCreateCompleted">) {
      testBus.emit("workspaceCreateCompleted", payload);
    },
  };
}

function createWorkspaceCreateStartedHarness() {
  return {
    subscribeWorkspaceCreateStarted: testBus.subscribed("workspaceCreateStarted"),
    unsubscribe: testBus.unsubscribed("workspaceCreateStarted"),
    emit(payload: DaemonEventPayload<"workspaceCreateStarted">) {
      testBus.emit("workspaceCreateStarted", payload);
    },
  };
}

function createWorkspaceCreateProgressHarness() {
  return {
    subscribeWorkspaceCreateProgress: testBus.subscribed("workspaceCreateProgress"),
    unsubscribe: testBus.unsubscribed("workspaceCreateProgress"),
    emit(payload: DaemonEventPayload<"workspaceCreateProgress">) {
      testBus.emit("workspaceCreateProgress", payload);
    },
  };
}

function createTerminalSessionChangedHarness() {
  return {
    subscribeTerminalSessionChanged: testBus.subscribed("terminalSessionChanged"),
    unsubscribe: testBus.unsubscribed("terminalSessionChanged"),
    emit(payload: DaemonEventPayload<"terminalSessionChanged">) {
      testBus.emit("terminalSessionChanged", payload);
    },
  };
}

const initialTabStoreState = tabStore.getState();
const initialWorkspaceCreateProgressStoreState = workspaceCreateProgressStore.getState();

describe("clearTerminalAgentStatus", () => {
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

  it("clearTerminalAgentStatus removes lifecycle entries for a closed tab and clears workspace status", async () => {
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

    clearTerminalAgentStatus("tab-agent-1");

    expect(setWorkspaceAgentStatusByWorkspaceId).toHaveBeenLastCalledWith({});

    stopBindings();
    chatStore.setState(initialChatState, true);
  });
});
