// @vitest-environment jsdom

import { toastStore } from "@renderer/toast/toastStore";
import type { AgentSessionEvent, AgentSessionMessage } from "@yishan-io/core/daemon";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { disposeAgentChatStreamBuffer } from "./agentChatStreamBuffer";
import { applyYsSessionEvent } from "./ysSessionEventHandler";

const initialState = agentChatStore.getState();
const initialSessionState = agentSessionStore.getState();
const TAB = "tab-1";

const effects = { refreshStats: vi.fn(), invalidateStats: vi.fn(), subagentRunning: vi.fn() };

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
  agentSessionStore.setState(initialSessionState, true);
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

  it("follows a Claude Code chat's permission mode", () => {
    expect(session().permissionMode).toBeNull();
    apply({ type: "permission_mode_changed", mode: "acceptEdits" });
    expect(session().permissionMode).toBe("acceptEdits");
  });

  it("shows the daemon's notices about a Claude Code chat, but not those of the Yishan agent's extensions", () => {
    const notice = { type: "ui_notify", level: "warning", message: "Writes are not recorded" } as const;
    agentSessionStore.getState().open({ sessionId: TAB, workspaceId: "w", cwd: "/w" });
    apply(notice);
    expect(toastStore.getState().queue).toEqual([]);

    agentSessionStore.getState().update(TAB, { agent: "claude" });
    apply(notice);
    expect(toastStore.getState().queue).toMatchObject([{ severity: "warning", message: "Writes are not recorded" }]);
    toastStore.setState({ queue: [] });
  });

  it("keeps a streamed reply once when its end arrives again or history is read", () => {
    apply(
      { type: "message_start", message: assistant([]) },
      { type: "message_end", message: assistant([{ type: "text", text: "Hello!" }], "entry-2") },
      // A replayed end finds the message by its entry id.
      { type: "message_end", message: assistant([{ type: "text", text: "Hello!" }], "entry-2") },
    );
    expect(session().messages.map((message) => message.id)).toEqual(["live-1"]);

    agentChatStore
      .getState()
      .replaceMessages(TAB, [{ id: "entry-2", role: "assistant", content: [{ type: "text", text: "Hello!" }] }]);
    expect(session().messages.map((message) => message.id)).toEqual(["entry-2"]);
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

  it.each([
    ["succeeds", undefined],
    ["fails", "Auto-compaction failed: overloaded"],
  ])("goes back to the open run when an automatic compaction %s", (_outcome, errorMessage) => {
    apply({ type: "agent_start" }, { type: "compaction_start", reason: "threshold" });
    expect(session()).toMatchObject({ state: "compacting", compactionReason: "threshold" });

    apply({ type: "compaction_end", reason: "threshold", errorMessage });
    expect(session()).toMatchObject({ state: "running", compactionReason: null, turnError: errorMessage ?? null });

    apply({ type: "agent_settled" });
    expect(session().state).toBe("idle");
  });

  it("does not show a run when an automatic compaction comes before one", () => {
    apply({ type: "compaction_start", reason: "threshold" }, { type: "compaction_end", reason: "threshold" });
    expect(session().state).toBe("idle");
  });

  it("ends the chat and keeps its transcript when the session ends under it", () => {
    agentSessionStore.getState().add({
      id: TAB,
      workspaceId: "ws",
      cwd: "/repo",
      title: "Chat",
      view: "full",
      status: "live",
    });
    apply(
      { type: "agent_start" },
      { type: "turn_start", turnIndex: 0 },
      { type: "message_start", message: assistant([]) },
      { type: "message_delta", messageId: "live-1", contentIndex: 0, kind: "text", phase: "start" },
      { type: "message_delta", messageId: "live-1", contentIndex: 0, kind: "text", phase: "delta", delta: "Hel" },
      { type: "session_end", reason: "crashed", errorMessage: "host panic" },
    );
    expect(agentSessionStore.getState().sessions[TAB]?.status).toBe("ended");
    expect(session()).toMatchObject({ state: "idle", turnError: "host panic", isTurnActive: false });
    expect(session().messages).toHaveLength(1);
    agentSessionStore.getState().remove(TAB);
  });

  it("keeps the subagent runs its events report and lists the ones at work", () => {
    const started = {
      type: "subagent_started" as const,
      runId: "run-1",
      childSessionId: "child-1",
      role: "explore",
      background: true,
      prompt: "find the config",
    };
    apply({ ...started, status: "queued" });
    expect(session().runningSubagents).toMatchObject([{ rowId: "child-1", agentId: "run-1", state: "queued" }]);

    expect(effects.subagentRunning).not.toHaveBeenCalled();

    apply({ ...started, status: "running" });
    expect(session().runningSubagents).toMatchObject([{ rowId: "child-1", state: "running" }]);
    expect(effects.subagentRunning).toHaveBeenCalledWith("child-1");

    apply({ type: "subagent_finished", runId: "run-1", childSessionId: "child-1", role: "explore", status: "failed" });
    expect(session().runningSubagents).toEqual([]);
    expect(session().subagentRuns["run-1"]).toMatchObject({ isComplete: true, state: "failed" });
  });

  it("keeps the background commands its events report, by the call that started them", () => {
    const command = { taskId: "b1", toolCallId: "call-1", description: "Sleep" };
    apply({ type: "background_command", ...command, status: "running" });
    expect(session().backgroundCommands).toEqual({
      "call-1": { status: "running", taskId: "b1", description: "Sleep" },
    });

    apply({ type: "background_command", ...command, status: "stopped", summary: "Sleep" });
    expect(session().backgroundCommands).toEqual({
      "call-1": { status: "stopped", taskId: "b1", description: "Sleep", summary: "Sleep" },
    });

    // A reload replaces them with the daemon's list.
    agentChatStore
      .getState()
      .replaceBackgroundCommands(TAB, [{ taskId: "b2", toolCallId: "call-2", status: "failed" }]);
    expect(session().backgroundCommands).toEqual({ "call-2": { status: "failed", taskId: "b2" } });
  });

  it("offers a prompt suggestion after a run and drops it when the next run starts", () => {
    apply(
      { type: "agent_start" },
      { type: "agent_settled" },
      { type: "prompt_suggestion", suggestion: "run the tests" },
    );
    expect(session().promptSuggestion).toBe("run the tests");

    apply({ type: "agent_start" });
    expect(session().promptSuggestion).toBeNull();
    // One that comes during the run is out of date.
    apply({ type: "prompt_suggestion", suggestion: "too late" });
    expect(session().promptSuggestion).toBeNull();
  });

  it("keeps a subagent's view readable when its session ends with its run", () => {
    agentSessionStore.getState().add({
      id: TAB,
      workspaceId: "ws",
      cwd: "/repo",
      title: "explore",
      view: "subagent",
      parentSessionId: "parent",
      status: "live",
    });
    apply({ type: "session_end", reason: "stopped" });
    expect(agentSessionStore.getState().sessions[TAB]?.status).toBe("live");
  });

  it("keeps a scheduled job run's view readable when its session ends with the run", () => {
    agentSessionStore.getState().add({
      id: TAB,
      workspaceId: "ws",
      cwd: "/repo",
      title: "nightly",
      view: "scheduled",
      status: "live",
    });
    apply({ type: "session_end", reason: "stopped" });
    expect(agentSessionStore.getState().sessions[TAB]?.status).toBe("live");
  });
});
