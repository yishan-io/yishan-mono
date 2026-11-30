// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import { createDaemonEventTestBus } from "../../../events/daemonEvents.testUtils";
import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  recordExplicitlyClosedTerminalTabId,
} from "../runtime/terminalCloseTombstones";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { createTerminalEventHandlers } from "./terminalEventHandlers";

vi.mock("../daemon/daemonTerminalClient", () => ({
  terminalRpc: () => ({ closeSession: vi.fn(async () => undefined) }),
}));

type SessionChanged = DaemonEventPayload<"terminal.session.changed">;

let testBus = createDaemonEventTestBus();
const initialSessionState = terminalSessionStore.getState();
const sessions = () => terminalSessionStore.getState().sessions;

function seedWorkspace() {
  seedWorkspaces([
    {
      id: "workspace-1",
      name: "Workspace 1",
      title: "Workspace 1",
      repoId: "repo-1",
      sourceBranch: "main",
      branch: "main",
      summaryId: "summary-1",
    },
  ]);
}

function emitSession(payload: Partial<SessionChanged> & Pick<SessionChanged, "action" | "sessionId">) {
  testBus.emit("terminal.session.changed", {
    workspaceId: "workspace-1",
    pid: 1234,
    status: "running",
    ...payload,
  } as SessionChanged);
}

describe("createTerminalEventHandlers", () => {
  beforeEach(() => {
    testBus = createDaemonEventTestBus();
    terminalSessionStore.setState(initialSessionState, true);
    __resetExplicitlyClosedTerminalTabIdsForTests();
    seedWorkspace();
  });

  afterEach(() => {
    terminalSessionStore.setState(initialSessionState, true);
    __resetExplicitlyClosedTerminalTabIdsForTests();
  });

  it("binds a created terminal session back onto the requesting session without opening a duplicate", () => {
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal", paneId: "pane-tab-1" });
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();

    emitSession({ action: "created", sessionId: "term-1", tabId: "tab-1", paneId: "pane-tab-1" });

    expect(Object.keys(sessions())).toEqual(["tab-1"]);
    expect(sessions()["tab-1"]).toMatchObject({ daemonSessionId: "term-1" });
    stop();
  });

  it("takes lifecycle title and agent kind from a created event", () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal" });
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();

    emitSession({
      action: "created",
      sessionId: "term-1",
      tabId: "tab-1",
      title: "Task: investigate bug",
      agentKind: "opencode",
    });

    expect(sessions()["tab-1"]).toMatchObject({
      title: "Task: investigate bug",
      agentKind: "opencode",
      daemonSessionId: "term-1",
    });
    stop();
  });

  it("ends only the single correlated session after created and destroyed events", () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal" });
    terminalSessionStore
      .getState()
      .add({ id: "tab-2", workspaceId: "workspace-1", title: "Other", daemonSessionId: "term-2" });
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();

    emitSession({ action: "created", sessionId: "term-1", tabId: "tab-1" });
    emitSession({ action: "destroyed", sessionId: "term-1", tabId: "tab-1", status: "exited" });

    expect(Object.keys(sessions())).toEqual(["tab-2"]);
    stop();
  });

  it("ignores late created terminal events for explicitly closed tabs and cleans up the orphan session", async () => {
    const closeTerminalSession = vi.fn(async () => undefined);
    recordExplicitlyClosedTerminalTabId("tab-closed-1");
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe, closeTerminalSession })();

    emitSession({ action: "created", sessionId: "term-orphan-1", tabId: "tab-closed-1" });
    await Promise.resolve();

    expect(Object.keys(sessions())).toHaveLength(0);
    expect(closeTerminalSession).toHaveBeenCalledWith("term-orphan-1");
    stop();
  });

  it("records a tombstone on close so a late created does not reopen the session", async () => {
    const closeTerminalSession = vi.fn(async () => undefined);
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal", daemonSessionId: "sess-1" });
    const { closeTerminalSession: closeFlow } = await import("../terminalSessionFlows");
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe, closeTerminalSession })();

    closeFlow("tab-1");
    emitSession({ action: "destroyed", sessionId: "sess-1", tabId: "tab-1", status: "exited" });
    emitSession({ action: "created", sessionId: "sess-2", tabId: "tab-1" });
    await Promise.resolve();

    expect(Object.keys(sessions())).toHaveLength(0);
    expect(closeTerminalSession).toHaveBeenCalledWith("sess-2");
    stop();
  });

  it("adds backend-driven sessions from lifecycle metadata without title-based reuse", () => {
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();

    for (const n of [1, 2]) {
      emitSession({
        action: "created",
        sessionId: `term-task-${n}`,
        tabId: `task-tab-${n}`,
        paneId: `pane-task-${n}`,
        title: "Task: investigate bug",
        agentKind: "opencode",
      });
    }

    expect(Object.values(sessions())).toMatchObject([
      {
        id: "task-tab-1",
        workspaceId: "workspace-1",
        title: "Task: investigate bug",
        daemonSessionId: "term-task-1",
        paneId: "pane-task-1",
        agentKind: "opencode",
        reveal: true,
      },
      {
        id: "task-tab-2",
        workspaceId: "workspace-1",
        title: "Task: investigate bug",
        daemonSessionId: "term-task-2",
        paneId: "pane-task-2",
        agentKind: "opencode",
        reveal: true,
      },
    ]);
    stop();
  });

  it("binds the replacement session of a restarted daemon onto the same session without a duplicate", () => {
    // After a daemon restart the session still holds its old daemon id; the created event names the new one.
    terminalSessionStore.getState().add({
      id: "tab-1",
      workspaceId: "workspace-1",
      title: "Terminal",
      daemonSessionId: "old-session-1",
      paneId: "pane-tab-1",
    });
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();

    emitSession({ action: "created", sessionId: "new-session-1", tabId: "tab-1", paneId: "pane-tab-1", pid: 5678 });

    expect(Object.keys(sessions())).toEqual(["tab-1"]);
    expect(sessions()["tab-1"]?.daemonSessionId).toBe("new-session-1");
    stop();
  });

  it("sets the agent kind of the session from terminal.agent.changed and clears it for an unknown agent", () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal" });
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();

    testBus.emit("terminal.agent.changed", { tabId: "tab-1", agent: "claude" });
    expect(sessions()["tab-1"]?.agentKind).toBe("claude");

    testBus.emit("terminal.agent.changed", { tabId: "tab-1", agent: "not-an-agent" });
    expect(sessions()["tab-1"]?.agentKind).toBeUndefined();

    testBus.emit("terminal.agent.changed", { tabId: "  ", agent: "claude" });
    testBus.emit("terminal.agent.changed", { tabId: "missing", agent: "claude" });
    expect(Object.keys(sessions())).toEqual(["tab-1"]);
    stop();
  });

  it("unsubscribes from both topics on teardown", () => {
    const stop = createTerminalEventHandlers({ subscribe: testBus.subscribe })();
    stop();

    expect(testBus.unsubscribed("terminal.session.changed")).toHaveBeenCalledTimes(1);
    expect(testBus.unsubscribed("terminal.agent.changed")).toHaveBeenCalledTimes(1);
  });
});
