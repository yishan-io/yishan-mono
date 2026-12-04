import { beforeEach, describe, expect, it } from "vitest";
import { MAX_PER_TAB_AGGREGATE_UTF8_BYTES } from "../chat/agentChatBudget";
import { MAX_MESSAGES_PER_TAB } from "../chat/agentChatRetention";
import type { AgentMessage } from "../chat/agentChatTypes";
import { agentChatStore } from "./agentChatStore";

const store = () => agentChatStore.getState();
const session = () => {
  const current = store().sessionsByTabId.tab;
  if (!current) throw new Error("Expected the test session to exist");
  return current;
};

const owner = (value: number): AgentMessage => ({
  id: "local-assistant",
  role: "assistant",
  startedAtMs: 100,
  content: [{ type: "toolCall", id: "call", name: "read", arguments: { value } }],
});

beforeEach(() => {
  agentChatStore.setState({ sessionsByTabId: {} });
  store().initSession("tab", "session");
});

describe("slice A: atomic live composition", () => {
  it("initializes and publishes raw/model together through streaming and final authority", () => {
    expect(session().rows).toEqual([]);
    const input = owner(1);
    const before = structuredClone(input);
    let notifications = 0;
    const unsubscribe = agentChatStore.subscribe((state) => {
      notifications++;
      const current = state.sessionsByTabId.tab;
      expect(current?.rows).toHaveLength(1);
      expect(current?.rows[0]).toMatchObject({
        blocks: [{ members: [{ toolCall: { arguments: { value: notifications === 1 ? 1 : 2 } } }] }],
      });
    });
    store().updateStreamingMessage("tab", input);
    store().updateStreamingMessage("tab", owner(2));
    store().finalizeStreamingMessage("tab");
    unsubscribe();
    expect(notifications).toBe(3);
    expect(input).toEqual(before);
    store().replaceMessages("tab", [owner(2)]);
    expect(session().messages).toEqual([owner(2)]);
    store().appendMessage("tab", { id: "answer", role: "assistant", content: "done" });
    expect(session().rows.at(-1)).toMatchObject({ kind: "turn", summary: { text: "done" } });
  });
});

describe("slice B: retained session projection", () => {
  it("refreshes working, timing, errors and isolates sessions", () => {
    store().initSession("other", "other-session");
    const other = store().sessionsByTabId.other;
    store().appendMessage("tab", { ...owner(1), content: "answer" });
    const turn = () => session().rows.find((row) => row.kind === "turn");
    store().setSessionState("tab", "running");
    store().setTurnActive("tab", true);
    expect(turn()).toMatchObject({ kind: "turn", isWorking: true });
    store().setActiveCoreTurnAssistantId("tab", "local-assistant");
    store().finalizeActiveCoreTurnAssistant("tab", 450);
    store().setTurnActive("tab", false);
    expect(turn()).toMatchObject({ kind: "turn", workedDurationMs: 350, isWorking: false });
    store().setSessionState("tab", "running");
    expect(turn()).toMatchObject({ kind: "turn", isWorking: false });
    store().setSessionError("tab", "disconnected");
    expect(turn()).toMatchObject({ kind: "turn", isWorking: false });
    store().replaceMessages("tab", [owner(0)]);
    expect(session().messages[0]?.durationMs).toBe(350);
    store().appendMessage("tab", {
      id: "completion",
      role: "custom",
      customType: "subagent-completion",
      display: true,
      content: "child done",
      details: { version: 1, agentId: "agent", agentName: "Reader", status: "completed" },
    });
    expect(session().rows.at(-1)).toMatchObject({
      kind: "completion",
      completion: { agentName: "Reader", status: "completed" },
    });
    expect(store().sessionsByTabId.other).toBe(other);
    store().removeSession("tab");
    store().initSession("tab", "new-session");
    expect(session().rows).toEqual([]);
  });

  it("keeps an active stream across reconnect and does not invent error execution", () => {
    store().setTurnActive("tab", true);
    store().updateStreamingMessage("tab", owner(2));
    store().replaceMessages("tab", [owner(0)]);
    expect(session().streamingMessage).toEqual(owner(2));
    expect(session().messages).toEqual([]);
    store().setSessionState("tab", "error");
    store().finalizeStreamingMessage("tab");
    store().replaceMessages("tab", [{ id: "result", role: "toolResult", toolCallId: "call", content: "ok" }]);
    expect(session().rows).toMatchObject([{ blocks: [{ members: [{ executionState: "succeeded" }] }] }]);
  });

  it("uses running AND active while treating an eligible stream independently", () => {
    store().appendMessage("tab", { ...owner(1), content: "answer" });
    const working = () => session().rows.find((row) => row.kind === "turn")?.isWorking;
    store().setSessionState("tab", "running");
    expect(working()).toBe(false);
    store().setTurnActive("tab", true);
    expect(working()).toBe(true);
    store().setSessionState("tab", "compacting");
    expect(working()).toBe(false);
    store().setSessionState("tab", "error");
    expect(session().isTurnActive).toBe(true);
    expect(working()).toBe(false);
    store().setSessionState("tab", "running");
    store().setTurnActive("tab", false);
    store().updateStreamingMessage("tab", owner(2));
    expect(working()).toBe(true);
    store().setSessionState("tab", "idle");
    expect(working()).toBe(false);
    store().setSessionState("tab", "running");
    expect(working()).toBe(true);
    store().setSessionError("tab", "lost");
    expect(working()).toBe(false);
  });

  it.each(["count", "bytes"])("prunes raw, entities and provenance together at the %s boundary", (boundary) => {
    store().appendMessage("tab", owner(1));
    store().appendMessage("tab", { id: "result", role: "toolResult", toolCallId: "call", content: "ok" });
    const messages: AgentMessage[] =
      boundary === "count"
        ? Array.from({ length: MAX_MESSAGES_PER_TAB }, (_, index) => ({
            id: `user-${index}`,
            role: "user",
            content: "x",
          }))
        : [{ id: "large", role: "user", content: "x".repeat(MAX_PER_TAB_AGGREGATE_UTF8_BYTES) }];
    // Existing final owner/result are preserved by merge; put the large suffix after them.
    store().replaceMessages("tab", [
      owner(0),
      { id: "result", role: "toolResult", toolCallId: "call", content: "ok" },
      ...messages,
    ]);
    expect(session().messages.some((message) => message.id === "local-assistant" || message.id === "result")).toBe(
      false,
    );
    expect(session().rows).toHaveLength(session().messages.length);
  });
});
