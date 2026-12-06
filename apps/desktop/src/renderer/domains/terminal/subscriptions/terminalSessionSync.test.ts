// @vitest-environment jsdom

import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { createDaemonEventTestBus } from "@renderer/transport/daemon/events.testUtils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";
import { closeSession } from "../features/terminal-tab/closeSession";
import { terminalQueries } from "../queries/terminalQueries";
import { rememberClosedSession, resetClosedSessionsForTests } from "../state/closedSessions";
import { terminalSessionStore } from "../state/terminalSessionStore";
import { resetWaitingSessionsForTests } from "./daemonSessions";
import { startTerminalSessionSync } from "./terminalSessionSync";

const mocks = vi.hoisted(() => ({
  closeSession: vi.fn(async (_sessionId: string) => undefined),
  disposeTerminal: vi.fn(),
  reconnectTerminals: vi.fn(),
  refreshWorkspaceLists: vi.fn(async () => undefined),
}));

vi.mock("@renderer/domains/workspace/queries/workspaceCache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/workspace/queries/workspaceCache")>()),
  refreshWorkspaceLists: mocks.refreshWorkspaceLists,
}));

vi.mock("../mutations/terminalMutations", () => ({ stopSession: mocks.closeSession }));
vi.mock("../runtime/terminals", () => ({
  disposeTerminal: mocks.disposeTerminal,
  reconnectTerminals: mocks.reconnectTerminals,
}));

type ConnectionStatus = Parameters<Parameters<typeof daemonClient.subscribeConnectionStatus>[0]>[0];
type SessionChanged = DaemonEventPayload<"terminal.session.changed">;

let testBus = createDaemonEventTestBus();
const initialSessionState = terminalSessionStore.getState();
const sessions = () => terminalSessionStore.getState().sessions;

const workspace = (id: string) => ({ id, name: id, projectId: "repo-1", sourceBranch: "main", branch: "main" });

function seedWorkspace() {
  seedWorkspaces([
    {
      id: "workspace-1",
      name: "Workspace 1",
      projectId: "repo-1",
      sourceBranch: "main",
      branch: "main",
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

describe("startTerminalSessionSync", () => {
  beforeEach(() => {
    testBus = createDaemonEventTestBus();
    terminalSessionStore.setState(initialSessionState, true);
    resetClosedSessionsForTests();
    resetWaitingSessionsForTests();
    vi.clearAllMocks();
    seedWorkspace();
  });

  afterEach(() => {
    terminalSessionStore.setState(initialSessionState, true);
    resetClosedSessionsForTests();
  });

  it("binds a created terminal session back onto the requesting session without opening a duplicate", () => {
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal", paneId: "pane-tab-1" });
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({ action: "created", sessionId: "term-1", tabId: "tab-1", paneId: "pane-tab-1" });

    expect(Object.keys(sessions())).toEqual(["tab-1"]);
    expect(sessions()["tab-1"]).toMatchObject({ daemonSessionId: "term-1" });
    stop();
  });

  it("takes lifecycle title and agent kind from a created event", () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal" });
    const stop = startTerminalSessionSync(testBus.subscribe);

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
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({ action: "created", sessionId: "term-1", tabId: "tab-1" });
    emitSession({ action: "destroyed", sessionId: "term-1", tabId: "tab-1", status: "exited" });

    expect(Object.keys(sessions())).toEqual(["tab-2"]);
    stop();
  });

  it("ignores late created terminal events for explicitly closed tabs and cleans up the orphan session", async () => {
    rememberClosedSession("tab-closed-1");
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({ action: "created", sessionId: "term-orphan-1", tabId: "tab-closed-1" });
    await Promise.resolve();

    expect(Object.keys(sessions())).toHaveLength(0);
    expect(mocks.closeSession).toHaveBeenCalledWith("term-orphan-1");
    stop();
  });

  it("remembers that a session was closed, so a late created does not reopen the session", async () => {
    terminalSessionStore
      .getState()
      .add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal", daemonSessionId: "sess-1" });
    const stop = startTerminalSessionSync(testBus.subscribe);

    closeSession("tab-1");
    emitSession({ action: "destroyed", sessionId: "sess-1", tabId: "tab-1", status: "exited" });
    emitSession({ action: "created", sessionId: "sess-2", tabId: "tab-1" });
    await Promise.resolve();

    expect(Object.keys(sessions())).toHaveLength(0);
    expect(mocks.closeSession).toHaveBeenCalledWith("sess-2");
    stop();
  });

  it("adds backend-driven sessions from lifecycle metadata without title-based reuse", () => {
    const stop = startTerminalSessionSync(testBus.subscribe);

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
        shouldSelect: true,
      },
      {
        id: "task-tab-2",
        workspaceId: "workspace-1",
        title: "Task: investigate bug",
        daemonSessionId: "term-task-2",
        paneId: "pane-task-2",
        agentKind: "opencode",
        shouldSelect: true,
      },
    ]);
    stop();
  });

  it("sets the agent kind of the session from terminal.agent.changed and clears it for an unknown agent", () => {
    terminalSessionStore.getState().add({ id: "tab-1", workspaceId: "workspace-1", title: "Terminal" });
    const stop = startTerminalSessionSync(testBus.subscribe);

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
    const stop = startTerminalSessionSync(testBus.subscribe);
    stop();

    expect(testBus.unsubscribed("terminal.session.changed")).toHaveBeenCalledTimes(1);
    expect(testBus.unsubscribed("terminal.agent.changed")).toHaveBeenCalledTimes(1);
  });

  it("sets the title and agent of a shown session, and keeps them when the event has none", () => {
    terminalSessionStore.getState().add({
      id: "tab-1",
      workspaceId: "workspace-1",
      daemonSessionId: "term-1",
      title: "Custom",
      agentKind: "claude",
    });
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({ action: "created", sessionId: "term-1", title: "  ", agentKind: "" });
    expect(sessions()["tab-1"]).toMatchObject({ title: "Custom", agentKind: "claude" });

    emitSession({ action: "created", sessionId: "term-1", title: "New title", agentKind: "codex" });
    expect(sessions()["tab-1"]).toMatchObject({ title: "New title", agentKind: "codex" });
    stop();
  });

  it("ignores sessions of unknown workspaces and the end of unknown sessions", () => {
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({ action: "created", sessionId: "term-1", tabId: "tab-1", workspaceId: "unknown" });
    emitSession({ action: "destroyed", sessionId: "term-2", tabId: "tab-2" });

    expect(Object.keys(sessions())).toEqual([]);
    stop();
  });

  it("shows a session of a workspace that is not listed yet once the lists show it", () => {
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({
      action: "created",
      sessionId: "term-1",
      tabId: "task-new-workspace",
      workspaceId: "new-workspace",
      agentKind: "claude",
    });
    // The refresh it asks for may be cancelled by another; the session waits for whichever lists the workspace.
    expect(mocks.refreshWorkspaceLists).toHaveBeenCalledOnce();
    expect(sessions()).toEqual({});

    seedWorkspaces([workspace("workspace-1"), workspace("new-workspace")]);

    expect(sessions()["task-new-workspace"]).toMatchObject({
      workspaceId: "new-workspace",
      daemonSessionId: "term-1",
      agentKind: "claude",
      shouldSelect: true,
    });
    stop();
  });

  it("does not show a waiting session that ended before its workspace was listed", () => {
    const stop = startTerminalSessionSync(testBus.subscribe);

    emitSession({ action: "created", sessionId: "term-1", tabId: "task-new", workspaceId: "new-workspace" });
    emitSession({ action: "destroyed", sessionId: "term-1", tabId: "task-new", workspaceId: "new-workspace" });
    seedWorkspaces([workspace("workspace-1"), workspace("new-workspace")]);

    expect(sessions()).toEqual({});
    stop();
  });

  it("ends the sessions of a closed workspace and disposes their terminals", () => {
    seedWorkspaces([workspace("w1"), workspace("w2")]);
    terminalSessionStore.getState().add({ id: "s1", workspaceId: "w1", title: "One" });
    terminalSessionStore.getState().add({ id: "s2", workspaceId: "w2", title: "Two" });
    const stop = startTerminalSessionSync(testBus.subscribe);
    seedWorkspaces([workspace("w1"), workspace("w2")]);

    seedWorkspaces([workspace("w1")]);

    expect(Object.keys(sessions())).toEqual(["s1"]);
    expect(mocks.disposeTerminal).toHaveBeenCalledExactlyOnceWith("s2");
    stop();
  });

  it("drops ended sessions, then connects the terminals again after a lost connection, not on the first one", async () => {
    let report: (status: ConnectionStatus) => void = () => undefined;
    const spy = vi.spyOn(daemonClient, "subscribeConnectionStatus").mockImplementation((listener) => {
      report = listener;
      return () => undefined;
    });
    const stop = startTerminalSessionSync(testBus.subscribe);

    report("connecting");
    report("connected");
    expect(mocks.reconnectTerminals).not.toHaveBeenCalled();

    report("disconnected");
    terminalSessionStore
      .getState()
      .add({ id: "s1", workspaceId: "workspace-1", title: "Ended", daemonSessionId: "ended" });
    const call = vi.spyOn(daemonClient, "call").mockResolvedValue([]);
    mocks.reconnectTerminals.mockImplementation(() => expect(sessions()).toEqual({}));
    report("connected");
    report("connected");
    await vi.waitFor(() => expect(mocks.reconnectTerminals).toHaveBeenCalledOnce());
    expect(mocks.disposeTerminal).toHaveBeenCalledWith("s1");
    stop();
    spy.mockRestore();
    call.mockRestore();
  });

  it("keeps the detected ports current", () => {
    const stop = startTerminalSessionSync(testBus.subscribe);
    const ports = [
      { sessionId: "d1", workspaceId: "w1", pid: 1, port: 3000, address: "127.0.0.1", processName: "node" },
    ];

    testBus.emit("terminal.detectedPorts.changed", { ports });

    expect(rendererQueryClient.getQueryData(terminalQueries.ports().queryKey)).toEqual(ports);
    stop();
  });
});
