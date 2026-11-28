// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionEvent, AgentSessionMessage } from "../daemon/daemonAgentSessionTypes";
import { disposeAgentChatStreamBuffer } from "../runtime/agentChatStreamBuffer";
import { agentChatStore } from "../state/agentChatStore";
import { applyYsSessionEvent } from "./ysSessionEventHandler";

const initialState = agentChatStore.getState();
const TAB = "tab-1";

const effects = { refreshStats: vi.fn(), invalidateStats: vi.fn() };

function apply(...events: AgentSessionEvent[]): void {
  for (const event of events) applyYsSessionEvent(TAB, event, effects);
}

function session() {
  const current = agentChatStore.getState().sessionsByTabId[TAB];
  if (!current) throw new Error("no session");
  return current;
}

type AssistantMessage = Extract<AgentSessionMessage, { role: "assistant" }>;

const assistant = (content: AssistantMessage["content"], entryId = ""): AssistantMessage => ({
  role: "assistant",
  messageId: "live-1",
  entryId,
  timestamp: 2,
  content,
  provider: "deepseek",
  model: "flash",
  stopReason: "stop",
});

beforeEach(() => {
  agentChatStore.getState().initSession(TAB, "session-1");
});

afterEach(() => {
  disposeAgentChatStreamBuffer(TAB);
  agentChatStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("applyYsSessionEvent", () => {
  it("streams an assistant message from deltas and commits the final content", () => {
    apply(
      { type: "agent_start" },
      { type: "turn_start", turnIndex: 0 },
      { type: "message_start", message: assistant([]) },
      { type: "message_delta", messageId: "live-1", contentIndex: 0, kind: "text", phase: "start" },
      { type: "message_delta", messageId: "live-1", contentIndex: 0, kind: "text", phase: "delta", delta: "Hel" },
      { type: "message_delta", messageId: "live-1", contentIndex: 0, kind: "text", phase: "delta", delta: "lo" },
      { type: "message_end", message: assistant([{ type: "text", text: "Hello!" }], "entry-2") },
      { type: "turn_end", turnIndex: 0 },
    );
    expect(session().messages).toHaveLength(1);
    expect(session().messages[0]).toMatchObject({
      id: "live-1",
      role: "assistant",
      content: [{ type: "text", text: "Hello!" }],
    });
    expect(session().streamingMessage).toBeNull();
    expect(session().state).toBe("running");
    expect(effects.invalidateStats).toHaveBeenCalled();

    apply({ type: "agent_settled" });
    expect(session().state).toBe("idle");
    expect(effects.refreshStats).toHaveBeenCalledTimes(1);
  });

  it("stores committed messages under their entry id and keeps one copy", () => {
    const user: AgentSessionMessage = {
      role: "user",
      messageId: "live-0",
      entryId: "entry-1",
      timestamp: 1,
      content: [{ type: "text", text: "hi" }],
    };
    apply({ type: "message_end", message: user }, { type: "message_end", message: user });
    expect(session().messages.map((message) => message.id)).toEqual(["entry-1"]);

    // An assistant whose start this tab missed (e.g. after a reload) is committed, once.
    apply(
      { type: "message_end", message: assistant([{ type: "text", text: "ok" }], "entry-2") },
      { type: "message_end", message: assistant([{ type: "text", text: "ok" }], "entry-2") },
    );
    expect(session().messages.map((message) => message.id)).toEqual(["entry-1", "entry-2"]);
  });

  it("shows a question until its request ends", () => {
    apply({ type: "ui_request", request: { requestId: "q1", question: { kind: "confirm", text: "Proceed?" } } });
    expect(session().pendingUiRequest).toMatchObject({ id: "q1", method: "confirm", title: "Proceed?" });
    apply({ type: "ui_request_end", requestId: "other", outcome: "expired" });
    expect(session().pendingUiRequest?.id).toBe("q1");
    apply({ type: "ui_request_end", requestId: "q1", outcome: "cancelled" });
    expect(session().pendingUiRequest).toBeNull();
  });

  it("tracks model, thinking level, queue and compaction", () => {
    apply(
      {
        type: "model_changed",
        model: {
          provider: "deepseek",
          id: "flash",
          name: "Flash",
          reasoning: true,
          supportsImages: false,
          contextWindow: 1000,
        },
      },
      { type: "thinking_level_changed", level: "high" },
      { type: "queue_update", steering: ["s"], followUp: ["f"] },
      { type: "compaction_start", reason: "manual" },
    );
    expect(session().currentModel).toMatchObject({ provider: "deepseek", id: "flash", contextWindow: 1000 });
    expect(session().thinkingLevel).toBe("high");
    expect(session().queue).toEqual({ steering: ["s"], followUp: ["f"] });
    expect(session().state).toBe("compacting");
    apply({ type: "compaction_end", reason: "manual" });
    expect(session().state).toBe("idle");
    expect(effects.refreshStats).toHaveBeenCalledTimes(1);
  });

  it("puts the tab in error only when the session ended on its own", () => {
    apply({ type: "session_end", reason: "stopped" });
    expect(session().state).not.toBe("error");
    apply({ type: "session_end", reason: "crashed", errorMessage: "host panic" });
    expect(session().state).toBe("error");
    expect(session().error).toBe("host panic");
  });
});
