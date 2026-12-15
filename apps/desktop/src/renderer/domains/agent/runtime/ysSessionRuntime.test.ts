// @vitest-environment jsdom

import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import type { AgentSessionEventEnvelope } from "@yishan-io/core/daemon";
import type { SessionSnapshot } from "@yishan-io/core/daemon/generated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { type AgentSession, DEFAULT_AGENT_CHAT_TITLE, agentSessionStore } from "../state/agentSessionStore";
import {
  dropYsSessionHandle,
  recoverYsChatSession,
  releaseYsSession,
  startYsChatSession,
  stopYsSession,
} from "./ysSessionRuntime";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  attach: vi.fn(),
  stop: vi.fn(),
  openSubagent: vi.fn(),
  openScheduled: vi.fn(),
  getMessages: vi.fn(),
  getStats: vi.fn(),
  listModels: vi.fn(),
  listeners: new Set<(envelope: AgentSessionEventEnvelope) => void>(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.start": mocks.start,
    "agentSession.attach": mocks.attach,
    "agentSession.stop": mocks.stop,
    "agentSession.openSubagent": mocks.openSubagent,
    "agentSession.openScheduled": mocks.openScheduled,
    "agentSession.getMessages": mocks.getMessages,
    "agentSession.getStats": mocks.getStats,
    "agentSession.listModels": mocks.listModels,
  })),
);

vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: (_topic: string, listener: (envelope: AgentSessionEventEnvelope) => void) => {
    mocks.listeners.add(listener);
    return () => mocks.listeners.delete(listener);
  },
}));

vi.mock("@renderer/domains/preferences", () => ({
  toFields: (stored: unknown) => stored ?? {},
}));

const initialState = agentChatStore.getState();
const initialSessionState = agentSessionStore.getState();
const ID = "s1";

function snapshot(seq: number, overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    protocol: 1,
    sessionId: ID,
    agent: "ys",
    seq,
    cwd: "/repo",
    thinkingLevel: "medium",
    isStreaming: false,
    queue: { steering: [], followUp: [] },
    ...overrides,
  };
}

function envelope(seq: number, event: AgentSessionEventEnvelope["event"]): AgentSessionEventEnvelope {
  return { sessionId: ID, tabId: ID, workspaceId: "ws", seq, event };
}

function deliver(seq: number, turnIndex = seq): void {
  for (const listener of mocks.listeners) listener(envelope(seq, { type: "turn_start", turnIndex }));
}

function rpcError(reason: string): Error {
  return Object.assign(new Error(reason), { data: { reason } });
}

const userMessage = (id: string) => ({
  role: "user" as const,
  messageId: id,
  entryId: id,
  timestamp: 1,
  content: [{ type: "text" as const, text: id }],
});

const session = () => agentChatStore.getState().sessionsByTabId[ID];
const chat = () => agentSessionStore.getState().sessions[ID];

function addChat(overrides: Partial<AgentSession> = {}): void {
  agentSessionStore.getState().add({
    id: ID,
    workspaceId: "ws",
    cwd: "/repo",
    title: DEFAULT_AGENT_CHAT_TITLE,
    view: "full",
    status: "live",
    ...overrides,
  });
}

beforeEach(() => {
  mocks.listModels.mockResolvedValue({
    models: [{ provider: "deepseek", id: "flash", name: "Flash", reasoning: true, supportsImages: false }],
  });
  mocks.getMessages.mockResolvedValue({ messages: [], hasMore: false });
  mocks.getStats.mockResolvedValue({
    messages: 0,
    userMessages: 0,
    assistantMessages: 0,
    toolCalls: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 },
  });
  mocks.stop.mockResolvedValue({ forced: false });
});

afterEach(async () => {
  await stopYsSession(ID);
  agentChatStore.setState(initialState, true);
  agentSessionStore.setState(initialSessionState, true);
  mocks.listeners.clear();
  vi.resetAllMocks();
});

describe("ysSessionRuntime", () => {
  it("starts a new session once, applies its snapshot and the events after it", async () => {
    addChat({ fresh: true });
    mocks.start.mockImplementation(async () => {
      deliver(3); // already covered by the snapshot
      deliver(4); // arrives before the start response
      return snapshot(3, { thinkingLevel: "high" });
    });
    await Promise.all([startYsChatSession(ID), startYsChatSession(ID)]);
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.start).toHaveBeenCalledWith({
      protocol: 1,
      sessionId: ID,
      tabId: ID,
      paneId: `pane-${ID}`,
      workspaceId: "ws",
      cwd: "/repo",
    });
    expect(session()?.thinkingLevel).toBe("high");
    expect(session()?.isTurnActive).toBe(true);
    expect(session()?.availableModels).toHaveLength(1);
    expect(mocks.getMessages).not.toHaveBeenCalled();
    expect(chat()?.fresh).toBeUndefined();
  });

  it("starts a read-only chat as read-only", async () => {
    addChat({ fresh: true, readOnly: true, agent: "claude" });
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);

    expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ agent: "claude", readOnly: true }));
  });

  it("resumes a stored session with its transcript and name, attaching when it is already open", async () => {
    addChat();
    mocks.start.mockRejectedValue(rpcError("SESSION_EXISTS"));
    mocks.attach.mockResolvedValue({
      snapshot: snapshot(7, { name: "Fix it" }),
      replay: [],
      isReplayComplete: true,
    });
    mocks.getMessages.mockResolvedValue({ messages: [userMessage("e1"), userMessage("e2")], hasMore: false });
    await startYsChatSession(ID);
    expect(mocks.attach).toHaveBeenCalledWith(expect.objectContaining({ sessionId: ID, tabId: ID }));
    expect(session()?.messages.map((message) => message.id)).toEqual(["e1", "e2"]);
    expect(chat()?.title).toBe("Fix it");
  });

  it("fills a seq gap from the attach replay", async () => {
    addChat();
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    mocks.attach.mockResolvedValue({
      snapshot: snapshot(3),
      replay: [2, 3].map((seq) => envelope(seq, { type: "turn_end", turnIndex: seq })),
      isReplayComplete: true,
    });
    deliver(1);
    deliver(3, 9); // seq 2 is missing
    await vi.waitFor(() => expect(mocks.attach).toHaveBeenCalledWith(expect.objectContaining({ afterSeq: 1 })));
    await vi.waitFor(() => expect(session()?.isTurnActive).toBe(false));
  });

  it("shows the run, not the compaction, when the compaction ended while disconnected", async () => {
    addChat();
    mocks.start.mockResolvedValue(snapshot(1, { isStreaming: true }));
    await startYsChatSession(ID);
    for (const listener of mocks.listeners) {
      listener(envelope(2, { type: "compaction_start", reason: "threshold" }));
    }
    expect(session()?.state).toBe("compacting");

    mocks.attach.mockResolvedValue({
      snapshot: snapshot(4, { isStreaming: true }),
      replay: [
        envelope(3, { type: "compaction_end", reason: "threshold" }),
        envelope(4, { type: "turn_start", turnIndex: 1 }),
      ],
      isReplayComplete: true,
    });
    deliver(4);
    await vi.waitFor(() => expect(session()?.isTurnActive).toBe(true));
    expect(session()).toMatchObject({ state: "running", compactionReason: null });
  });

  it("reloads the transcript when the replay is incomplete after a reconnect", async () => {
    addChat();
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    // The daemon sends an empty list for an incomplete replay.
    mocks.attach.mockResolvedValue({ snapshot: snapshot(40), replay: [], isReplayComplete: false });
    mocks.getMessages.mockResolvedValue({ messages: [userMessage("e9")], hasMore: false });
    await recoverYsChatSession(ID);
    expect(mocks.attach).toHaveBeenCalledWith(expect.objectContaining({ afterSeq: 0 }));
    expect(session()?.messages.map((message) => message.id)).toEqual(["e9"]);
    deliver(40);
    deliver(41);
    expect(session()?.isTurnActive).toBe(true);
    expect(mocks.attach).toHaveBeenCalledTimes(1);
  });

  it("resumes from the stored session when the daemon no longer has it open", async () => {
    addChat();
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    mocks.attach.mockRejectedValue(rpcError("SESSION_NOT_FOUND"));
    await recoverYsChatSession(ID);
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(session()?.state).toBe("idle");
  });

  it("puts the chat in error when the session does not start", async () => {
    addChat({ fresh: true });
    mocks.start.mockRejectedValue(new Error("the Yishan agent is unavailable"));
    await startYsChatSession(ID);
    expect(session()).toMatchObject({ state: "error", error: "the Yishan agent is unavailable" });
  });

  it("opens a subagent's view through its parent and loads its runs and messages", async () => {
    addChat({ view: "subagent", parentSessionId: "parent" });
    mocks.openSubagent.mockResolvedValue({ snapshot: snapshot(5), replay: [], isReplayComplete: true });
    mocks.getMessages.mockResolvedValue({ messages: [userMessage("u1")], hasMore: false });

    await startYsChatSession(ID);

    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.openSubagent).toHaveBeenCalledWith({
      protocol: 1,
      sessionId: "parent",
      childSessionId: ID,
      tabId: ID,
    });
    expect(session()?.messages.map((message) => message.id)).toEqual(["u1"]);
  });

  it("lets a subagent's view go when it closes, without stopping the run", async () => {
    addChat({ view: "subagent", parentSessionId: "parent" });
    mocks.openSubagent.mockResolvedValue({ snapshot: snapshot(5), replay: [], isReplayComplete: true });
    await startYsChatSession(ID);

    await stopYsSession(ID);

    expect(mocks.stop).not.toHaveBeenCalled();
    expect(session()).toBeUndefined();
  });

  it("opens a scheduled job run's view read-only and stops it when it closes", async () => {
    addChat({ view: "scheduled" });
    mocks.openScheduled.mockResolvedValue({ snapshot: snapshot(3), replay: [], isReplayComplete: true });
    mocks.getMessages.mockResolvedValue({ messages: [userMessage("u1")], hasMore: false });

    await startYsChatSession(ID);

    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.openScheduled).toHaveBeenCalledWith({
      protocol: 1,
      sessionId: ID,
      tabId: ID,
      workspaceId: "ws",
      cwd: "/repo",
    });
    expect(session()?.messages.map((message) => message.id)).toEqual(["u1"]);

    await stopYsSession(ID);
    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: ID });
  });

  it("stops the session and drops the chat state", async () => {
    addChat({ fresh: true });
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    await stopYsSession(ID);
    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: ID });
    expect(session()).toBeUndefined();
    expect(mocks.listeners.size).toBe(0);
  });

  it("releases a session without stopping it", async () => {
    addChat({ fresh: true });
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    releaseYsSession(ID);
    expect(mocks.stop).not.toHaveBeenCalled();
    expect(session()).toBeUndefined();
    expect(mocks.listeners.size).toBe(0);
  });

  it("starts an ended session again after its handle is dropped", async () => {
    addChat();
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    dropYsSessionHandle(ID);
    await startYsChatSession(ID);
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(mocks.listeners.size).toBe(1);
  });

  it("waits for the stop of a session that is opened again at once", async () => {
    addChat();
    mocks.start.mockResolvedValue(snapshot(0));
    await startYsChatSession(ID);
    let resolveStop: () => void = () => undefined;
    mocks.stop.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveStop = resolve;
      }),
    );
    const stopping = stopYsSession(ID);
    const reopening = startYsChatSession(ID);
    await Promise.resolve();
    expect(mocks.start).toHaveBeenCalledTimes(1);
    resolveStop();
    await Promise.all([stopping, reopening]);
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(session()?.state).toBe("idle");
  });

  it.each([
    ["stops", stopYsSession, 1],
    ["releases", async (id: string) => releaseYsSession(id), 0],
  ])("%s a session whose chat went away while it was starting", async (_name, leave, stops) => {
    addChat({ fresh: true });
    let resolveStart: (value: SessionSnapshot) => void = () => undefined;
    mocks.start.mockReturnValue(
      new Promise((resolve) => {
        resolveStart = resolve;
      }),
    );
    const opening = startYsChatSession(ID);
    const leaving = leave(ID);
    agentSessionStore.getState().remove(ID);
    await vi.waitFor(() => expect(mocks.start).toHaveBeenCalled());
    resolveStart(snapshot(0));
    await Promise.all([opening, leaving]);
    expect(mocks.stop).toHaveBeenCalledTimes(stops);
    expect(session()).toBeUndefined();
    expect(mocks.listeners.size).toBe(0);
  });
});
