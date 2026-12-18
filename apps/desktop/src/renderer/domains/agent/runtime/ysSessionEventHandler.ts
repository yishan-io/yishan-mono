import { showToast } from "@renderer/toast/toastStore";
import type { AgentSessionEvent } from "@yishan-io/core/daemon";
import { PER_MESSAGE_UTF8_BYTES, truncateUtf8Bytes } from "../chat/inboundMessage";
import { parseToolExecution } from "../chat/toolExecution";
import { applySubagentEvent } from "../chat/ysSubagentRuns";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { clearAgentStatus } from "../state/agentStatus";
import { flushAgentChatStreamBuffer } from "./agentChatStreamBuffer";
import { applyMessageDelta, applyMessageEnd, applyMessageStart } from "./ysSessionMessageEvents";
import { toAgentModel, toPendingUiRequest } from "./ysWireMapping";

type EventOf<T extends AgentSessionEvent["type"]> = Extract<AgentSessionEvent, { type: T }>;

/** Side effects an event may trigger; the runtime supplies them. */
export type YsSessionEventEffects = {
  /** Stats changed: the run settled or compaction ended. */
  refreshStats: () => void;
  /** Stats are stale: a run produces new tokens. */
  invalidateStats: () => void;
  /** A subagent run started work in the child session: a view of it shows the run. */
  subagentRunning: (childSessionId: string) => void;
};

/** Applies one Yishan agent session event, in seq order, to the chat store. */
export function applyYsSessionEvent(tabId: string, event: AgentSessionEvent, effects: YsSessionEventEffects): void {
  if (!agentChatStore.getState().sessionsByTabId[tabId]) return;
  switch (event.type) {
    case "message_start":
      applyMessageStart(tabId, event);
      return;
    case "message_delta":
      applyMessageDelta(tabId, event);
      return;
    case "message_end":
      applyMessageEnd(tabId, event);
      return;
    case "tool_execution_start":
    case "tool_execution_update":
    case "tool_execution_end": {
      const execution = parseToolExecution(event);
      if (execution) agentChatStore.getState().applyToolExecution(tabId, execution);
      return;
    }
    default:
      applyLifecycleEvent(tabId, event, effects);
      return;
  }
}

function applyLifecycleEvent(tabId: string, event: AgentSessionEvent, effects: YsSessionEventEffects): void {
  const store = agentChatStore.getState();
  switch (event.type) {
    case "agent_start":
      store.setCompactionReason(tabId, null);
      store.setSessionState(tabId, "running");
      effects.invalidateStats();
      return;
    case "turn_start":
      store.setTurnActive(tabId, true);
      store.setActiveCoreTurnAssistantId(tabId, null);
      effects.invalidateStats();
      return;
    case "turn_end":
      applyTurnEnd(tabId);
      return;
    case "agent_end":
      flushAgentChatStreamBuffer(tabId);
      return;
    case "agent_settled":
      applySettled(tabId, effects);
      return;
    case "compaction_start":
      store.startCompaction(tabId, event.reason);
      return;
    case "compaction_end":
      applyCompactionEnd(tabId, event, effects);
      return;
    default:
      applyStateEvent(tabId, event, effects);
      return;
  }
}

function applyStateEvent(tabId: string, event: AgentSessionEvent, effects: YsSessionEventEffects): void {
  const store = agentChatStore.getState();
  switch (event.type) {
    case "queue_update":
      store.setQueue(tabId, {
        steering: event.steering.map((text) => truncateUtf8Bytes(text, PER_MESSAGE_UTF8_BYTES)),
        followUp: event.followUp.map((text) => truncateUtf8Bytes(text, PER_MESSAGE_UTF8_BYTES)),
      });
      return;
    case "ui_request":
      store.setPendingUiRequest(tabId, toPendingUiRequest(event.request));
      return;
    case "ui_request_end":
      if (store.sessionsByTabId[tabId]?.pendingUiRequest?.id === event.requestId) {
        store.clearPendingUiRequest(tabId);
        store.clearPendingUiAutoResponse(tabId);
      }
      return;
    case "ui_notify":
      // Claude Code's are from the daemon, such as a sandbox it could not start; the Yishan agent's come from
      // its extensions and are not shown.
      if (agentSessionStore.getState().sessions[tabId]?.agent === "claude" && event.level !== "info")
        showToast({ severity: event.level, message: event.message });
      return;
    case "model_changed":
      store.setCurrentModel(tabId, toAgentModel(event.model));
      return;
    case "permission_mode_changed":
      store.setPermissionMode(tabId, event.mode);
      return;
    case "thinking_level_changed":
      store.setThinkingLevel(tabId, event.level);
      return;
    case "session_end":
      applySessionEnd(tabId, event);
      return;
    case "subagent_started":
    case "subagent_finished": {
      const previous = store.sessionsByTabId[tabId]?.ysSubagentRuns[event.runId];
      store.putYsSubagentRun(tabId, applySubagentEvent(previous, event, Date.now()));
      if (event.type === "subagent_started" && event.status === "running")
        effects.subagentRunning(event.childSessionId);
      return;
    }
    case "background_command": {
      const { type: _type, ...command } = event;
      store.putBackgroundCommand(tabId, command);
      return;
    }
    case "prompt_suggestion":
      store.setPromptSuggestion(tabId, event.suggestion);
      return;
    default:
      return;
  }
}

function applyTurnEnd(tabId: string): void {
  const store = agentChatStore.getState();
  flushAgentChatStreamBuffer(tabId);
  store.finalizeStreamingMessage(tabId);
  store.settleToolExecutions(tabId, "settled");
  store.clearPendingUiAutoResponse(tabId);
  store.finalizeActiveCoreTurnAssistant(tabId, Date.now());
  store.setTurnActive(tabId, false);
}

function applySettled(tabId: string, effects: YsSessionEventEffects): void {
  const store = agentChatStore.getState();
  flushAgentChatStreamBuffer(tabId);
  store.finalizeStreamingMessage(tabId);
  store.settleToolExecutions(tabId, "settled");
  store.clearPendingUiRequest(tabId);
  store.clearPendingUiAutoResponse(tabId);
  store.setCompactionReason(tabId, null);
  store.setTurnActive(tabId, false);
  store.setActiveCoreTurnAssistantId(tabId, null);
  store.setSessionState(tabId, "idle");
  effects.refreshStats();
}

function applyCompactionEnd(tabId: string, event: EventOf<"compaction_end">, effects: YsSessionEventEffects): void {
  const store = agentChatStore.getState();
  store.clearPendingUiAutoResponse(tabId);
  const errorMessage = event.errorMessage?.trim();
  if (errorMessage) {
    store.setTurnError(tabId, errorMessage);
  }

  // Manual compaction is the whole operation. An automatic one interrupts a run,
  // which goes on until agent_settled, or comes before a prompt's agent_start;
  // that prompt can still fail without agent_settled, so do not assume a run.
  store.endCompaction(tabId);
  if (event.reason === "manual") store.setSessionState(tabId, "idle");
  effects.refreshStats();
}

/** The session ended while the user kept the chat (a closed chat stops listening first): the user can continue it. */
function applySessionEnd(tabId: string, event: EventOf<"session_end">): void {
  const store = agentChatStore.getState();
  flushAgentChatStreamBuffer(tabId);
  store.finalizeStreamingMessage(tabId);
  store.settleToolExecutions(tabId, "interrupted");
  const errorMessage = event.errorMessage?.trim();
  if (errorMessage) {
    store.setTurnError(tabId, errorMessage);
  }
  store.clearPendingUiRequest(tabId);
  store.setCompactionReason(tabId, null);
  store.setSessionState(tabId, "idle");
  store.setTurnActive(tabId, false);
  clearAgentStatus(tabId);
  // A subagent's session ends with its run, and so does a scheduled job's: the view stays to be read.
  const view = agentSessionStore.getState().sessions[tabId]?.view;
  if (view === "subagent" || view === "scheduled") return;
  agentSessionStore.getState().update(tabId, { status: "ended" });
}
