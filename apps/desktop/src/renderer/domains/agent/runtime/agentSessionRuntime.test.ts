// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { splitPaneStore } from "../../../domains/workbench/state/splitPaneStore";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { sendAgentPrompt } from "../commands/agentChatCommands";
import { agentChatStore } from "../state/agentChatStore";
import { ensureAgentChatEventRouterReady, registerAgentChatEventRouter } from "../subscriptions/agentChatEventRouter";
import { handleAgentPiEvent } from "../subscriptions/agentChatPiEventHandler";
import { registerAgentSession } from "../subscriptions/agentChatPiEventShared";
import { clearPiSessionHandle, ensurePiSession, releasePiSession, stopPiSession } from "./agentSessionRuntime";

const initialAgentChatStoreState = agentChatStore.getState();
const initialTabStoreState = tabStore.getState();
const initialSplitPaneStoreState = splitPaneStore.getState();

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  attach: vi.fn(),
  stop: vi.fn(),
  send: vi.fn(),
  listSessions: vi.fn(),
  listActiveSessions: vi.fn(),
  getSessionFile: vi.fn(),
  listModels: vi.fn(),
  listProviders: vi.fn(),
  removeProvider: vi.fn(),
  rename: vi.fn(),
  runChatPrompt: vi.fn(),
  saveProvider: vi.fn(),
  closeAgentSession: vi.fn(),
  ensureChatSession: vi.fn(),
  getDetectionStatuses: vi.fn(),
  listDetectionStatuses: vi.fn(),
}));

vi.mock("@shared/ids/generateId", () => ({
  generateId: vi.fn(() => "generated-session-id"),
}));

vi.mock("../subscriptions/agentChatEventRouter", () => ({
  ensureAgentChatEventRouterReady: vi.fn(() => Promise.resolve()),
  registerAgentChatEventRouter: vi.fn(() => () => {}),
}));

vi.mock("../../../domains/agent/daemon/daemonAgentProcedures", () => ({
  attachPiSession: mocks.attach,
  closeAgentSession: mocks.closeAgentSession ?? vi.fn(),
  ensureWorkspaceChatSession: mocks.ensureChatSession ?? vi.fn(),
  getPiSessionFile: mocks.getSessionFile ?? vi.fn(),
  listActivePiSessions: mocks.listActiveSessions ?? vi.fn(),
  listAgentDetectionStatuses: mocks.listDetectionStatuses ?? vi.fn(),
  listAgentModels: mocks.listModels ?? vi.fn(),
  listPiProviders: mocks.listProviders ?? vi.fn(),
  listPiSessions: mocks.listSessions ?? vi.fn(),
  removePiProvider: mocks.removeProvider ?? vi.fn(),
  renamePiSession: mocks.rename ?? vi.fn(),
  runWorkspaceChatPrompt: mocks.runChatPrompt ?? vi.fn(),
  savePiProvider: mocks.saveProvider ?? vi.fn(),
  sendPiCommand: mocks.send ?? vi.fn(),
  startPiSession: mocks.start ?? vi.fn(),
  stopPiSession: mocks.stop ?? vi.fn(),
}));

afterEach(() => {
  agentChatStore.setState(initialAgentChatStoreState, true);
  tabStore.setState(initialTabStoreState, true);
  splitPaneStore.setState(initialSplitPaneStoreState, true);
  // The reopen test leaves a deferred pi.stop implementation behind; reset it so
  // later tests never hang on an unresolved stop.
  mocks.stop.mockReset();
  vi.clearAllMocks();
});
describe("agentSessionRuntime.ensurePiSession", () => {
  it("passes paneId through to pi.start", async () => {
    mocks.start.mockResolvedValue({ sessionId: "generated-session-id" });

    await ensurePiSession({
      tabId: "tab-pane-explicit",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      paneId: "pane-1",
    });

    expect(registerAgentChatEventRouter).toHaveBeenCalledWith({
      tabId: "tab-pane-explicit",
      sessionId: "generated-session-id",
      onEvent: expect.any(Function),
    });
    expect(ensureAgentChatEventRouterReady).toHaveBeenCalled();

    expect(mocks.start).toHaveBeenCalledWith({
      sessionId: "generated-session-id",
      tabId: "tab-pane-explicit",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      paneId: "pane-1",
      resume: undefined,
    });
  });

  it("uses a deterministic pane fallback when paneId is omitted", async () => {
    mocks.start.mockResolvedValue({ sessionId: "pi-session-2" });

    await ensurePiSession({
      tabId: "tab-pane-fallback",
      workspaceId: "workspace-2",
      cwd: "/tmp/project-2",
    });

    expect(registerAgentChatEventRouter).toHaveBeenCalledWith({
      tabId: "tab-pane-fallback",
      sessionId: "generated-session-id",
      onEvent: expect.any(Function),
    });
    expect(ensureAgentChatEventRouterReady).toHaveBeenCalled();

    expect(mocks.start).toHaveBeenCalledWith({
      sessionId: "generated-session-id",
      tabId: "tab-pane-fallback",
      workspaceId: "workspace-2",
      cwd: "/tmp/project-2",
      paneId: "pane-tab-pane-fallback",
      resume: undefined,
    });
  });

  it("reopens history sessions by attaching first and starting with the existing session id when not found", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "history-session-1" });

    const result = await ensurePiSession({
      tabId: "tab-history-resume",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      sessionId: "history-session-1",
      paneId: "pane-history",
    });
    expect(registerAgentChatEventRouter).toHaveBeenCalledWith({
      tabId: "tab-history-resume",
      sessionId: "history-session-1",
      onEvent: expect.any(Function),
    });
    expect(ensureAgentChatEventRouterReady).toHaveBeenCalled();

    expect(mocks.attach).toHaveBeenCalledTimes(1);
    expect(mocks.attach).toHaveBeenCalledWith({
      sessionId: "history-session-1",
      tabId: "tab-history-resume",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });
    expect(mocks.start).toHaveBeenCalledWith({
      sessionId: "history-session-1",
      tabId: "tab-history-resume",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      paneId: "pane-history",
      resume: undefined,
    });
    expect(result.attached).toBe(false);
  });

  it("attaches without starting when the requested session is live on the daemon", async () => {
    mocks.attach.mockResolvedValue({ ok: true });

    const result = await ensurePiSession({
      tabId: "tab-reattach",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      sessionId: "live-session-1",
    });

    expect(registerAgentChatEventRouter).toHaveBeenCalledWith({
      tabId: "tab-reattach",
      sessionId: "live-session-1",
      onEvent: expect.any(Function),
    });
    expect(ensureAgentChatEventRouterReady).toHaveBeenCalled();
    expect(mocks.attach).toHaveBeenCalledWith({
      sessionId: "live-session-1",
      tabId: "tab-reattach",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });
    expect(mocks.start).not.toHaveBeenCalled();
    expect(result.attached).toBe(true);
  });

  it("attaches after all when start reports the session was started by someone else meanwhile", async () => {
    mocks.attach
      .mockRejectedValueOnce({ code: -32004, message: "agent session not found" })
      .mockResolvedValueOnce({ ok: true });
    mocks.start.mockRejectedValue(Object.assign(new Error("agent session already exists"), { code: -32003 }));

    const result = await ensurePiSession({
      tabId: "tab-race",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      sessionId: "raced-session-1",
    });

    expect(mocks.attach).toHaveBeenCalledTimes(2);
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(result.attached).toBe(true);
  });

  it("propagates attach errors other than not-found without starting", async () => {
    mocks.attach.mockRejectedValue(new Error("daemon unavailable"));

    await expect(
      ensurePiSession({
        tabId: "tab-attach-failure",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        sessionId: "missing-session-1",
      }),
    ).rejects.toThrow("daemon unavailable");

    expect(mocks.start).not.toHaveBeenCalled();
    expect(registerAgentChatEventRouter).toHaveBeenCalledWith({
      tabId: "tab-attach-failure",
      sessionId: "missing-session-1",
      onEvent: expect.any(Function),
    });
    expect(ensureAgentChatEventRouterReady).toHaveBeenCalled();
  });

  it("propagates start errors other than already-exists after a not-found attach", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockRejectedValue(new Error("pi session file missing"));

    await expect(
      ensurePiSession({
        tabId: "tab-start-failure",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        sessionId: "missing-session-2",
      }),
    ).rejects.toThrow("pi session file missing");

    expect(mocks.attach).toHaveBeenCalledTimes(1);
  });

  it("prefers explicit session ids over stale local chat-session state", async () => {
    agentChatStore.getState().initSession("tab-explicit-live", "stale-session");
    mocks.attach.mockResolvedValue({ ok: true });

    await ensurePiSession({
      tabId: "tab-explicit-live",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      sessionId: "live-session-2",
    });

    expect(registerAgentChatEventRouter).toHaveBeenCalledWith({
      tabId: "tab-explicit-live",
      sessionId: "live-session-2",
      onEvent: expect.any(Function),
    });
    expect(ensureAgentChatEventRouterReady).toHaveBeenCalled();

    expect(mocks.attach).toHaveBeenCalledWith({
      sessionId: "live-session-2",
      tabId: "tab-explicit-live",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("clears the previous turn error when sending a new prompt", async () => {
    agentChatStore.getState().initSession("tab-send", "session-send");
    agentChatStore.getState().setTurnError("tab-send", "previous turn failed");

    await sendAgentPrompt({
      tabId: "tab-send",
      sessionId: "session-send",
      message: "try again",
    });

    expect(mocks.send).toHaveBeenCalledWith({
      sessionId: "session-send",
      command: {
        type: "prompt",
        message: "try again",
        streamingBehavior: undefined,
      },
    });
    expect(agentChatStore.getState().sessionsByTabId["tab-send"]?.turnError).toBeNull();
  });

  it("unsubscribes and still stops the backend session after clearing a stale local handle", async () => {
    const unsubscribe = vi.fn();
    mocks.start.mockResolvedValue({ sessionId: "generated-session-id" });

    await ensurePiSession({
      tabId: "tab-clear-handle",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });
    registerAgentSession({ tabId: "tab-clear-handle", sessionId: "generated-session-id" });

    clearPiSessionHandle("tab-clear-handle");
    await stopPiSession("tab-clear-handle");

    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "generated-session-id" });
  });

  it("stops a Pi session even when the tab closes while pi.start is still in flight", async () => {
    let resolveStart: ((value: { sessionId: string }) => void) | undefined;
    mocks.start.mockImplementation(
      () =>
        new Promise((resolve: (value: { sessionId: string }) => void) => {
          resolveStart = resolve;
        }),
    );

    const ensurePromise = ensurePiSession({
      tabId: "tab-close-during-start",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });

    await Promise.resolve();

    const stopPromise = stopPiSession("tab-close-during-start");
    expect(mocks.stop).not.toHaveBeenCalled();

    await vi.waitFor(() => {
      expect(mocks.start).toHaveBeenCalled();
    });
    resolveStart?.({ sessionId: "generated-session-id" });

    await ensurePromise;
    await stopPromise;

    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "generated-session-id" });
  });

  it("concurrent ensurePiSession calls await in-flight startup and return the same session ID", async () => {
    let resolveStart: ((value: { sessionId: string }) => void) | undefined;
    mocks.start.mockImplementation(
      () =>
        new Promise((resolve: (value: { sessionId: string }) => void) => {
          resolveStart = resolve;
        }),
    );

    // First call starts Pi but hasn't resolved yet.
    const firstPromise = ensurePiSession({
      tabId: "tab-concurrent",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });

    // Yield to let the first call register its handle before the second starts.
    await Promise.resolve();

    // Second call (simulates Strict Mode remount) finds the in-flight handle.
    const secondPromise = ensurePiSession({
      tabId: "tab-concurrent",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });

    // Pi hasn't started yet — second call must be waiting, not resolved.
    let secondResolved = false;
    void secondPromise.then(() => {
      secondResolved = true;
    });
    await Promise.resolve();
    expect(secondResolved).toBe(false);

    // Resolve Pi startup.
    await vi.waitFor(() => {
      expect(mocks.start).toHaveBeenCalled();
    });
    resolveStart?.({ sessionId: "generated-session-id" });

    const [id1, id2] = await Promise.all([firstPromise, secondPromise]);

    expect(id1.sessionId).toBe("generated-session-id");
    expect(id2.sessionId).toBe("generated-session-id");
    expect(id1.attached).toBe(false);
    // Pi must have been started only once.
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });

  it("reopens a session id only after an in-flight stop for it has settled", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "history-close-reopen" });

    // Open the history session in a first tab.
    await ensurePiSession({
      tabId: "tab-close",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      sessionId: "history-close-reopen",
    });

    // Close the tab; pi.stop stays in flight until the test resolves it.
    let resolveStop: (() => void) | undefined;
    mocks.stop.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveStop = resolve;
        }),
    );
    const stopPromise = stopPiSession("tab-close");
    await vi.waitFor(() => {
      expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "history-close-reopen" });
    });

    // Reopen the same history session in a new tab while the stop is in flight.
    const reopenPromise = ensurePiSession({
      tabId: "tab-reopen",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      sessionId: "history-close-reopen",
    });

    // The reopen must wait for the teardown instead of racing pi.start.
    let reopenSettled = false;
    void reopenPromise.then(() => {
      reopenSettled = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(reopenSettled).toBe(false);
    expect(mocks.start).toHaveBeenCalledTimes(1); // only the first open so far
    expect(mocks.attach).toHaveBeenCalledTimes(1); // only the first open's attach

    // Finish the teardown; the reopen then attaches (not found) and starts afresh.
    resolveStop?.();
    await stopPromise;
    await reopenPromise;

    expect(reopenSettled).toBe(true);
    expect(mocks.attach).toHaveBeenCalledTimes(2);
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(mocks.attach).toHaveBeenLastCalledWith(
      expect.objectContaining({ sessionId: "history-close-reopen", tabId: "tab-reopen" }),
    );
    expect(mocks.start).toHaveBeenLastCalledWith(
      expect.objectContaining({ sessionId: "history-close-reopen", tabId: "tab-reopen" }),
    );
  });

  describe("subagent-detail sessions and releasePiSession", () => {
    const seedSubagentTab = (tabId: string, sessionId: string) => {
      tabStore.setState(
        {
          ...tabStore.getState(),
          tabs: [
            {
              id: tabId,
              workspaceId: "workspace-1",
              title: "Builder detail",
              pinned: false,
              kind: "agent-chat",
              data: { cwd: "/tmp/project", sessionId, sessionView: "subagent-detail" },
            },
          ],
        },
        true,
      );
    };

    it("stops the child session on close when the detail tab had to start its process", async () => {
      seedSubagentTab("subagent-started", "child-started");
      mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
      mocks.start.mockResolvedValue({ sessionId: "child-started" });
      mocks.stop.mockResolvedValue(undefined);

      await ensurePiSession({
        tabId: "subagent-started",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        sessionId: "child-started",
        sessionView: "subagent-detail",
      });
      await stopPiSession("subagent-started");

      expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "child-started" });
    });

    it("only releases the child session on close when the detail tab attached", async () => {
      seedSubagentTab("subagent-attached", "child-attached");
      mocks.attach.mockResolvedValue({ ok: true });

      await ensurePiSession({
        tabId: "subagent-attached",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
        sessionId: "child-attached",
        sessionView: "subagent-detail",
      });
      await stopPiSession("subagent-attached");

      expect(mocks.stop).not.toHaveBeenCalled();
      expect(agentChatStore.getState().sessionsByTabId["subagent-attached"]).toBeUndefined();
    });

    it("closes subagent-detail tabs without a handle without stopping the child session", async () => {
      seedSubagentTab("subagent-tab", "child-session-1");
      agentChatStore.getState().initSession("subagent-tab", "child-session-1");

      await stopPiSession("subagent-tab");

      expect(mocks.stop).not.toHaveBeenCalled();
      expect(agentChatStore.getState().sessionsByTabId["subagent-tab"]).toBeUndefined();
    });

    it("releasePiSession drops a started full chat without calling pi.stop", async () => {
      mocks.start.mockResolvedValue({ sessionId: "generated-session-id" });
      await ensurePiSession({ tabId: "tab-release", workspaceId: "workspace-1", cwd: "/tmp/project" });
      expect(agentChatStore.getState().sessionsByTabId["tab-release"]).toBeDefined();

      releasePiSession("tab-release");
      await Promise.resolve();

      expect(mocks.stop).not.toHaveBeenCalled();
      expect(agentChatStore.getState().sessionsByTabId["tab-release"]).toBeUndefined();
    });

    it("releasePiSession without a handle only removes the chat store entry", () => {
      agentChatStore.getState().initSession("tab-no-handle", "session-no-handle");

      releasePiSession("tab-no-handle");

      expect(mocks.stop).not.toHaveBeenCalled();
      expect(agentChatStore.getState().sessionsByTabId["tab-no-handle"]).toBeUndefined();
    });

    it("releasePiSession while pi.start is in flight releases on completion without pi.stop", async () => {
      let resolveStart: ((value: { sessionId: string }) => void) | undefined;
      mocks.start.mockImplementation(
        () =>
          new Promise((resolve: (value: { sessionId: string }) => void) => {
            resolveStart = resolve;
          }),
      );
      const ensurePromise = ensurePiSession({
        tabId: "tab-release-in-flight",
        workspaceId: "workspace-1",
        cwd: "/tmp/project",
      });
      await vi.waitFor(() => {
        expect(mocks.start).toHaveBeenCalled();
      });

      releasePiSession("tab-release-in-flight");
      resolveStart?.({ sessionId: "generated-session-id" });
      await ensurePromise.catch(() => undefined);
      await vi.waitFor(() => {
        expect(agentChatStore.getState().sessionsByTabId["tab-release-in-flight"]).toBeUndefined();
      });

      expect(mocks.stop).not.toHaveBeenCalled();
    });
  });
});
