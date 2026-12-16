import { daemonClient } from "@renderer/transport/daemon";
import { generateId } from "@shared/ids/generateId";
import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import type { BackgroundCommand, SessionSnapshot, SubagentRun } from "@yishan-io/core/daemon/generated";
import { cloneAgentMessage } from "../chat/streamMessages";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore, DEFAULT_AGENT_CHAT_TITLE } from "../state/agentSessionStore";
import { toAgentMessage, toAgentModel, toPendingUiRequest, toSessionStats } from "./ysWireMapping";

/**
 * Loads a Yishan agent session's state into the chat store: its snapshot,
 * transcript, the selectable models and its stats.
 */

/** The daemon's largest page. */
const MESSAGE_PAGE_SIZE = 500;

/** Pages loaded when a chat opens; older messages stay out of the chat. */
const MAX_MESSAGE_PAGES = 4;

const statsSequenceBySessionId = new Map<string, number>();

/**
 * Applies a start or attach snapshot: model, thinking level, run state, queue, any pending question, and what
 * the session's agent supports. A Claude Code session also brings the models it can switch to, and its own
 * slash commands and subagents.
 */
export function applyYsSnapshot(sessionId: string, snapshot: SessionSnapshot): void {
  const store = agentChatStore.getState();
  store.setUnsupportedMethods(sessionId, snapshot.unsupported ?? []);
  store.setAgentCatalog(sessionId, { commands: snapshot.commands ?? [], subagents: snapshot.subagents ?? [] });
  if (snapshot.models) {
    store.setAvailableModels(sessionId, snapshot.models.map(toAgentModel));
  }

  if (snapshot.model) {
    store.setCurrentModel(sessionId, toAgentModel(snapshot.model));
  }
  store.setThinkingLevel(sessionId, snapshot.thinkingLevel);
  store.setPermissionMode(sessionId, snapshot.permissionMode ?? null);
  store.setQueue(sessionId, { steering: [...snapshot.queue.steering], followUp: [...snapshot.queue.followUp] });
  const chat = agentSessionStore.getState().sessions[sessionId];
  // The daemon keeps the name; a restored chat knows it only from here.
  if (snapshot.name && chat?.title === DEFAULT_AGENT_CHAT_TITLE) {
    agentSessionStore.getState().update(sessionId, { title: snapshot.name });
  }

  if (snapshot.isStreaming) {
    store.setSessionState(sessionId, "running");
  } else {
    store.setCompactionReason(sessionId, null);
    store.setSessionState(sessionId, "idle");
  }

  if (snapshot.pendingUiRequest) {
    store.setPendingUiRequest(sessionId, toPendingUiRequest(snapshot.pendingUiRequest));
  } else {
    store.clearPendingUiRequest(sessionId);
  }
  store.markStateLoaded(sessionId);
}

/** Replaces the chat's transcript with the session's newest messages. */
export async function loadYsMessages(sessionId: string): Promise<void> {
  const requestId = generateId();
  const store = agentChatStore.getState();
  if (!store.recordHistoryRequest(sessionId, sessionId, requestId)) return;
  const response = { requestId, sessionId };
  try {
    const { messages: wire, subagents, backgroundCommands } = await fetchNewestMessages(sessionId);
    const messages = wire.flatMap((message) => {
      const mapped = toAgentMessage(message);
      return mapped ? [cloneAgentMessage(mapped)] : [];
    });
    agentChatStore.getState().replaceMessages(sessionId, messages, response);
    agentChatStore.getState().replaceYsSubagentRuns(sessionId, subagents);
    agentChatStore.getState().replaceBackgroundCommands(sessionId, backgroundCommands);
  } catch (error) {
    agentChatStore.getState().clearHistoryRequest(sessionId, response);
    throw error;
  }
}

/** The newest messages, and the session's subagent runs and background commands, which come with the first page. */
async function fetchNewestMessages(
  sessionId: string,
): Promise<{ messages: AgentSessionMessage[]; subagents: SubagentRun[]; backgroundCommands: BackgroundCommand[] }> {
  let messages: AgentSessionMessage[] = [];
  let subagents: SubagentRun[] = [];
  let backgroundCommands: BackgroundCommand[] = [];
  let beforeEntryId: string | undefined;
  for (let page = 0; page < MAX_MESSAGE_PAGES; page++) {
    const result = await daemonClient.call("agentSession.getMessages", {
      sessionId,
      beforeEntryId,
      limit: MESSAGE_PAGE_SIZE,
    });
    const pageMessages = result.messages as AgentSessionMessage[];
    if (page === 0) {
      subagents = result.subagents ?? [];
      backgroundCommands = result.backgroundCommands ?? [];
    }
    messages = [...pageMessages, ...messages];
    beforeEntryId = pageMessages[0]?.entryId;
    if (!result.hasMore || !beforeEntryId) break;
  }
  return { messages, subagents, backgroundCommands };
}

/**
 * Loads the models the user can switch to. A failed first load still marks
 * the models loaded (as none), so the chat does not wait on them forever.
 */
export async function loadYsModels(sessionId: string): Promise<void> {
  try {
    const { models } = await daemonClient.call("agentSession.listModels");
    agentChatStore.getState().setAvailableModels(sessionId, models.map(toAgentModel));
  } catch (error) {
    if (agentChatStore.getState().sessionsByTabId[sessionId]?.hasLoadedModels === false) {
      agentChatStore.getState().setAvailableModels(sessionId, []);
    }
    throw error;
  }
}

/** Clears the stats while a run produces tokens; a refresh in flight is discarded. */
export function invalidateYsSessionStats(sessionId: string): void {
  statsSequenceBySessionId.set(sessionId, (statsSequenceBySessionId.get(sessionId) ?? 0) + 1);
  agentChatStore.getState().setSessionStats(sessionId, null);
}

/** Reloads the stats; the result is dropped if a newer refresh or run started meanwhile. */
export async function refreshYsSessionStats(sessionId: string): Promise<void> {
  const sequence = (statsSequenceBySessionId.get(sessionId) ?? 0) + 1;
  statsSequenceBySessionId.set(sessionId, sequence);
  const requestId = `ys-stats-${sequence}`;
  agentChatStore.getState().recordSessionStatsRequest(sessionId, requestId);
  const stats = await daemonClient.call("agentSession.getStats", { sessionId });
  const session = agentChatStore.getState().sessionsByTabId[sessionId];
  if (statsSequenceBySessionId.get(sessionId) !== sequence || !session) return;
  if (session.state === "running" || session.state === "compacting") return;
  agentChatStore
    .getState()
    .setSessionStats(sessionId, toSessionStats(stats, session.currentModel?.contextWindow), requestId);
}

/** Forgets a closed chat's stats sequence. */
export function clearYsSessionStats(sessionId: string): void {
  statsSequenceBySessionId.delete(sessionId);
}
