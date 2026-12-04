import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatPreference } from "../queries/chatPreference";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { clearPiSessionHandle, ensurePiSession, releasePiSession, stopPiSession } from "./agentSessionRuntime";
import { sendAgentPrompt } from "./piCommands";

const initialAgentChatStoreState = agentChatStore.getState();
const initialAgentSessionState = agentSessionStore.getState();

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

vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: vi.fn(() => () => {}),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "pi.attach": mocks.attach,
    "pi.getSessionFile": mocks.getSessionFile,
    "pi.listActiveSessions": mocks.listActiveSessions,
    "agent.listModels": mocks.listModels,
    "pi.listProviders": mocks.listProviders,
    "pi.listSessions": mocks.listSessions,
    "pi.removeProvider": mocks.removeProvider,
    "pi.rename": mocks.rename,
    "pi.saveProvider": mocks.saveProvider,
    "pi.send": mocks.send,
    "pi.start": mocks.start,
    "pi.stop": mocks.stop,
  })),
);

beforeEach(() => seedPreference(chatPreference));

afterEach(() => {
  rendererQueryClient.clear();
  agentChatStore.setState(initialAgentChatStoreState, true);
  agentSessionStore.setState(initialAgentSessionState, true);
  // The reopen test leaves a deferred pi.stop implementation behind; reset it so
  // later tests never hang on an unresolved stop.
  mocks.stop.mockReset();
  vi.clearAllMocks();
});

const base = { workspaceId: "workspace-1", cwd: "/tmp/project" };

describe("agentSessionRuntime.ensurePiSession", () => {
  it("handles the events of its own session until the handle is dropped", async () => {
    const unsubscribe = vi.fn();
    vi.mocked(subscribeDaemonEvent).mockReturnValueOnce(unsubscribe);
    mocks.start.mockResolvedValue({ sessionId: "events-chat" });
    await ensurePiSession({ ...base, sessionId: "events-chat", fresh: true });
    const listener = vi.mocked(subscribeDaemonEvent).mock.calls[0]?.[1] as (payload: unknown) => void;
    const state = () => agentChatStore.getState().sessionsByTabId["events-chat"]?.state;
    const event = { type: "agent_start" };

    listener({ sessionId: "other", tabId: "events-chat", workspaceId: "workspace-1", event });
    expect(state()).not.toBe("running");
    listener({ sessionId: "events-chat", tabId: "events-chat", workspaceId: "workspace-1", event });
    expect(state()).toBe("running");

    clearPiSessionHandle("events-chat");
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("starts a fresh chat under its own id with a deterministic pane id", async () => {
    mocks.start.mockResolvedValue({ sessionId: "fresh-chat-1" });

    const result = await ensurePiSession({ ...base, sessionId: "fresh-chat-1", fresh: true });

    expect(subscribeDaemonEvent).toHaveBeenCalledWith("agent.pi.event", expect.any(Function));
    expect(mocks.attach).not.toHaveBeenCalled();
    expect(mocks.start).toHaveBeenCalledWith({
      sessionId: "fresh-chat-1",
      tabId: "fresh-chat-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      paneId: "pane-fresh-chat-1",
      resume: undefined,
    });
    expect(result.attached).toBe(false);
  });

  it("marks a fresh chat as started once its process runs", async () => {
    mocks.start.mockResolvedValue({ sessionId: "fresh-chat-2" });
    agentSessionStore.getState().add({
      id: "fresh-chat-2",
      ...base,
      title: "Agent Chat",
      view: "full",
      agent: "pi",
      status: "live",
      fresh: true,
    });

    await ensurePiSession({ ...base, sessionId: "fresh-chat-2", fresh: true });

    expect(agentSessionStore.getState().sessions["fresh-chat-2"]?.fresh).toBeUndefined();
  });

  it("reopens history sessions by attaching first and starting with the existing session id when not found", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "history-session-1" });

    const result = await ensurePiSession({ ...base, sessionId: "history-session-1" });

    expect(subscribeDaemonEvent).toHaveBeenCalledWith("agent.pi.event", expect.any(Function));
    expect(mocks.attach).toHaveBeenCalledTimes(1);
    expect(mocks.attach).toHaveBeenCalledWith({
      sessionId: "history-session-1",
      tabId: "history-session-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
    });
    expect(mocks.start).toHaveBeenCalledWith({
      sessionId: "history-session-1",
      tabId: "history-session-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      paneId: "pane-history-session-1",
      resume: undefined,
    });
    expect(result.attached).toBe(false);
  });

  it("attaches without starting when the requested session is live on the daemon", async () => {
    mocks.attach.mockResolvedValue({ ok: true });

    const result = await ensurePiSession({ ...base, sessionId: "live-session-1" });

    expect(subscribeDaemonEvent).toHaveBeenCalledWith("agent.pi.event", expect.any(Function));
    expect(mocks.attach).toHaveBeenCalledWith({
      sessionId: "live-session-1",
      tabId: "live-session-1",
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

    const result = await ensurePiSession({ ...base, sessionId: "raced-session-1" });

    expect(mocks.attach).toHaveBeenCalledTimes(2);
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(result.attached).toBe(true);
  });

  it("propagates attach errors other than not-found without starting", async () => {
    mocks.attach.mockRejectedValue(new Error("daemon unavailable"));

    await expect(ensurePiSession({ ...base, sessionId: "missing-session-1" })).rejects.toThrow("daemon unavailable");

    expect(mocks.start).not.toHaveBeenCalled();
    expect(subscribeDaemonEvent).toHaveBeenCalledWith("agent.pi.event", expect.any(Function));
  });

  it("propagates start errors other than already-exists after a not-found attach", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockRejectedValue(new Error("pi session file missing"));

    await expect(ensurePiSession({ ...base, sessionId: "missing-session-2" })).rejects.toThrow(
      "pi session file missing",
    );

    expect(mocks.attach).toHaveBeenCalledTimes(1);
  });

  it("starts the chat session again from a clean transcript after its handle was cleared", async () => {
    agentChatStore.getState().initSession("restarted-session", "restarted-session");
    agentChatStore.getState().setSessionError("restarted-session", "boom");
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "restarted-session" });

    await ensurePiSession({ ...base, sessionId: "restarted-session" });

    expect(agentChatStore.getState().sessionsByTabId["restarted-session"]?.error).toBeNull();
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
    mocks.start.mockResolvedValue({ sessionId: "clear-handle" });

    await ensurePiSession({ ...base, sessionId: "clear-handle", fresh: true });

    clearPiSessionHandle("clear-handle");
    await stopPiSession("clear-handle");

    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "clear-handle" });
  });

  it("stops a Pi session even when the tab closes while pi.start is still in flight", async () => {
    let resolveStart: ((value: { sessionId: string }) => void) | undefined;
    mocks.start.mockImplementation(
      () =>
        new Promise((resolve: (value: { sessionId: string }) => void) => {
          resolveStart = resolve;
        }),
    );

    const ensurePromise = ensurePiSession({ ...base, sessionId: "close-during-start", fresh: true });

    await Promise.resolve();

    const stopPromise = stopPiSession("close-during-start");
    expect(mocks.stop).not.toHaveBeenCalled();

    await vi.waitFor(() => {
      expect(mocks.start).toHaveBeenCalled();
    });
    resolveStart?.({ sessionId: "close-during-start" });

    await ensurePromise;
    await stopPromise;

    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "close-during-start" });
  });

  it("concurrent ensurePiSession calls await in-flight startup and share one process", async () => {
    let resolveStart: ((value: { sessionId: string }) => void) | undefined;
    mocks.start.mockImplementation(
      () =>
        new Promise((resolve: (value: { sessionId: string }) => void) => {
          resolveStart = resolve;
        }),
    );

    // First call starts Pi but hasn't resolved yet.
    const firstPromise = ensurePiSession({ ...base, sessionId: "tab-concurrent", fresh: true });

    // Yield to let the first call register its handle before the second starts.
    await Promise.resolve();

    // Second call (simulates Strict Mode remount) finds the in-flight handle.
    const secondPromise = ensurePiSession({ ...base, sessionId: "tab-concurrent", fresh: true });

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
    resolveStart?.({ sessionId: "tab-concurrent" });

    const [first, second] = await Promise.all([firstPromise, secondPromise]);

    expect(first.attached).toBe(false);
    expect(second.attached).toBe(true);
    // Pi must have been started only once.
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });

  it("reopens a session id only after an in-flight stop for it has settled", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "history-close-reopen" });

    await ensurePiSession({ ...base, sessionId: "history-close-reopen" });

    // Close the tab; pi.stop stays in flight until the test resolves it.
    let resolveStop: (() => void) | undefined;
    mocks.stop.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveStop = resolve;
        }),
    );
    const stopPromise = stopPiSession("history-close-reopen");
    await vi.waitFor(() => {
      expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "history-close-reopen" });
    });

    // Reopen the same session (the same id, so the same handle key) while the stop is in flight.
    const reopenPromise = ensurePiSession({ ...base, sessionId: "history-close-reopen" });

    // The reopen must wait for the teardown instead of reusing the closing handle or racing pi.start.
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
  });

  describe("subagent views and releasePiSession", () => {
    const seedSubagentSession = (id: string) => {
      agentSessionStore.getState().add({
        id,
        ...base,
        title: "Builder detail",
        view: "subagent",
        parentSessionId: "parent-1",
        agent: "pi",
        status: "live",
      });
    };

    it("stops the child session on close when the detail view had to start its process", async () => {
      seedSubagentSession("child-started");
      mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
      mocks.start.mockResolvedValue({ sessionId: "child-started" });
      mocks.stop.mockResolvedValue(undefined);

      await ensurePiSession({ ...base, sessionId: "child-started", view: "subagent" });
      await stopPiSession("child-started");

      expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "child-started" });
    });

    it("only releases the child session on close when the detail view attached", async () => {
      seedSubagentSession("child-attached");
      mocks.attach.mockResolvedValue({ ok: true });

      await ensurePiSession({ ...base, sessionId: "child-attached", view: "subagent" });
      await stopPiSession("child-attached");

      expect(mocks.stop).not.toHaveBeenCalled();
      expect(agentChatStore.getState().sessionsByTabId["child-attached"]).toBeUndefined();
    });

    it("closes subagent views without a handle without stopping the child session", async () => {
      seedSubagentSession("child-no-handle");
      agentChatStore.getState().initSession("child-no-handle", "child-no-handle");

      await stopPiSession("child-no-handle");

      expect(mocks.stop).not.toHaveBeenCalled();
      expect(agentChatStore.getState().sessionsByTabId["child-no-handle"]).toBeUndefined();
    });

    it("releasePiSession drops a started full chat without calling pi.stop", async () => {
      mocks.start.mockResolvedValue({ sessionId: "tab-release" });
      await ensurePiSession({ ...base, sessionId: "tab-release", fresh: true });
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
      const ensurePromise = ensurePiSession({ ...base, sessionId: "tab-release-in-flight", fresh: true });
      await vi.waitFor(() => {
        expect(mocks.start).toHaveBeenCalled();
      });

      releasePiSession("tab-release-in-flight");
      resolveStart?.({ sessionId: "tab-release-in-flight" });
      await ensurePromise.catch(() => undefined);
      await vi.waitFor(() => {
        expect(agentChatStore.getState().sessionsByTabId["tab-release-in-flight"]).toBeUndefined();
      });

      expect(mocks.stop).not.toHaveBeenCalled();
    });
  });
});
