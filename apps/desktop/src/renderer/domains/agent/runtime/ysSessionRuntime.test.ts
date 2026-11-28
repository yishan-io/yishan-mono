// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionEventEnvelope, AgentSessionSnapshot } from "../daemon/daemonAgentSessionTypes";
import { agentChatStore } from "../state/agentChatStore";
import { ensureYsSession, getYsSessionId, recoverYsSessionAfterReconnect, stopYsSession } from "./ysSessionRuntime";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  attach: vi.fn(),
  stop: vi.fn(),
  getMessages: vi.fn(),
  getStats: vi.fn(),
  listModels: vi.fn(),
  routes: new Map<string, (envelope: AgentSessionEventEnvelope) => void>(),
}));

vi.mock("@shared/ids/generateId", () => ({ generateId: vi.fn(() => "generated-id") }));

vi.mock("../daemon/daemonAgentSessionProcedures", () => ({
  startAgentSession: mocks.start,
  attachAgentSession: mocks.attach,
  stopAgentSession: mocks.stop,
  getAgentSessionMessages: mocks.getMessages,
  getAgentSessionStats: mocks.getStats,
  listAgentSessionModels: mocks.listModels,
}));

vi.mock("../subscriptions/ysSessionEventRouter", () => ({
  registerYsSessionEventRoute: (opts: { tabId: string; onEnvelope: (envelope: AgentSessionEventEnvelope) => void }) => {
    mocks.routes.set(opts.tabId, opts.onEnvelope);
    return () => mocks.routes.delete(opts.tabId);
  },
}));

const initialState = agentChatStore.getState();
const TAB = "tab-1";
const input = { tabId: TAB, workspaceId: "ws", cwd: "/repo" };

function snapshot(seq: number, overrides: Partial<AgentSessionSnapshot> = {}): AgentSessionSnapshot {
  return {
    protocol: 1,
    sessionId: "s1",
    seq,
    cwd: "/repo",
    thinkingLevel: "medium",
    isStreaming: false,
    queue: { steering: [], followUp: [] },
    ...overrides,
  };
}

function deliver(seq: number, turnIndex = seq): void {
  mocks.routes.get(TAB)?.({
    sessionId: "s1",
    tabId: TAB,
    workspaceId: "ws",
    seq,
    event: { type: "turn_start", turnIndex },
  });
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

const session = () => agentChatStore.getState().sessionsByTabId[TAB];

beforeEach(() => {
  mocks.listModels.mockResolvedValue([
    { provider: "deepseek", id: "flash", name: "Flash", reasoning: true, supportsImages: false },
  ]);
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
  await stopYsSession(TAB);
  agentChatStore.setState(initialState, true);
  mocks.routes.clear();
  vi.clearAllMocks();
});

describe("ysSessionRuntime", () => {
  it("starts a new session once, applies its snapshot and the events after it", async () => {
    mocks.start.mockImplementation(async () => {
      deliver(3); // already covered by the snapshot
      deliver(4); // arrives before the start response
      return snapshot(3, { thinkingLevel: "high" });
    });
    const [first, second] = await Promise.all([ensureYsSession(input), ensureYsSession(input)]);
    expect(first.sessionId).toBe("generated-id");
    expect(second.sessionId).toBe("generated-id");
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.start.mock.calls[0]?.[0]).toMatchObject({
      protocol: 1,
      sessionId: "generated-id",
      tabId: TAB,
      cwd: "/repo",
    });
    expect(session()?.thinkingLevel).toBe("high");
    expect(session()?.isTurnActive).toBe(true);
    expect(mocks.getMessages).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(session()?.availableModels).toHaveLength(1));
  });

  it("resumes a stored session with its transcript, attaching when it is already open", async () => {
    mocks.start.mockRejectedValue(rpcError("SESSION_EXISTS"));
    mocks.attach.mockResolvedValue({ snapshot: snapshot(7), replay: [] });
    mocks.getMessages.mockResolvedValue({ messages: [userMessage("e1"), userMessage("e2")], hasMore: false });
    await ensureYsSession({ ...input, sessionId: "s1" });
    expect(mocks.attach).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s1", tabId: TAB }));
    expect(session()?.messages.map((message) => message.id)).toEqual(["e1", "e2"]);
    expect(getYsSessionId(TAB)).toBe("s1");
  });

  it("fills a seq gap from the attach replay", async () => {
    mocks.start.mockResolvedValue(snapshot(0));
    mocks.getMessages.mockResolvedValue({ messages: [], hasMore: false });
    await ensureYsSession({ ...input, sessionId: "s1" });
    mocks.attach.mockResolvedValue({
      snapshot: snapshot(3),
      replay: [2, 3].map((seq) => ({
        sessionId: "s1",
        tabId: TAB,
        workspaceId: "ws",
        seq,
        event: { type: "turn_end", turnIndex: seq },
      })),
    });
    deliver(1);
    deliver(3, 9); // seq 2 is missing
    await vi.waitFor(() => expect(mocks.attach).toHaveBeenCalledWith(expect.objectContaining({ afterSeq: 1 })));
    await vi.waitFor(() => expect(session()?.isTurnActive).toBe(false));
  });

  it("reloads the transcript when the replay is gone after a reconnect", async () => {
    mocks.start.mockResolvedValue(snapshot(0));
    mocks.getMessages.mockResolvedValue({ messages: [], hasMore: false });
    await ensureYsSession({ ...input, sessionId: "s1" });
    mocks.attach.mockResolvedValue({ snapshot: snapshot(40), replay: null });
    mocks.getMessages.mockResolvedValue({ messages: [userMessage("e9")], hasMore: false });
    await recoverYsSessionAfterReconnect({ ...input, sessionId: "s1" });
    expect(mocks.attach).toHaveBeenCalledWith(expect.objectContaining({ afterSeq: 0 }));
    expect(session()?.messages.map((message) => message.id)).toEqual(["e9"]);
    deliver(40);
    deliver(41);
    expect(session()?.isTurnActive).toBe(true);
  });

  it("resumes from the stored session when the daemon no longer has it open", async () => {
    mocks.start.mockResolvedValue(snapshot(0));
    mocks.getMessages.mockResolvedValue({ messages: [], hasMore: false });
    await ensureYsSession({ ...input, sessionId: "s1" });
    mocks.attach.mockRejectedValue(rpcError("SESSION_NOT_FOUND"));
    await recoverYsSessionAfterReconnect({ ...input, sessionId: "s1" });
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(session()?.state).not.toBe("error");
  });

  it("stops the session and drops the tab's chat state", async () => {
    mocks.start.mockResolvedValue(snapshot(0));
    await ensureYsSession(input);
    await stopYsSession(TAB);
    expect(mocks.stop).toHaveBeenCalledWith({ sessionId: "generated-id" });
    expect(session()).toBeUndefined();
    expect(getYsSessionId(TAB)).toBeUndefined();
  });

  it("stops a session whose tab closed while it was starting", async () => {
    let resolveStart: (value: AgentSessionSnapshot) => void = () => undefined;
    mocks.start.mockReturnValue(
      new Promise((resolve) => {
        resolveStart = resolve;
      }),
    );
    const opening = ensureYsSession(input);
    const stopping = stopYsSession(TAB);
    resolveStart(snapshot(0));
    await opening;
    await stopping;
    expect(mocks.stop).toHaveBeenCalledTimes(1);
    expect(session()).toBeUndefined();
  });
});
