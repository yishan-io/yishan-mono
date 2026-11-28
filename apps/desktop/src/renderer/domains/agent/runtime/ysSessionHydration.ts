import { generateId } from "@shared/ids/generateId";
import {
  getAgentSessionMessages,
  getAgentSessionStats,
  listAgentSessionModels,
} from "../daemon/daemonAgentSessionProcedures";
import type { AgentSessionMessage, AgentSessionSnapshot } from "../daemon/daemonAgentSessionTypes";
import { agentChatStore } from "../state/agentChatStore";
import { cloneAgentMessage } from "../subscriptions/agentChatStreamMessages";
import { toAgentMessage, toAgentModel, toPendingUiRequest, toSessionStats } from "../subscriptions/ysWireMapping";

/**
 * Loads a Yishan agent session's state into the chat store: its snapshot,
 * transcript, the selectable models and its stats.
 */

/** The daemon's largest page. */
const MESSAGE_PAGE_SIZE = 500;
/** Pages loaded when a tab opens; older messages stay out of the chat. */
const MAX_MESSAGE_PAGES = 4;

const statsSequenceByTabId = new Map<string, number>();

/** Applies a start or attach snapshot: model, thinking level, run state, queue and any pending question. */
export function applyYsSnapshot(tabId: string, snapshot: AgentSessionSnapshot): void {
  const store = agentChatStore.getState();
  if (snapshot.model) {
    store.setCurrentModel(tabId, toAgentModel(snapshot.model));
  }
  store.setThinkingLevel(tabId, snapshot.thinkingLevel);
  store.setQueue(tabId, { steering: [...snapshot.queue.steering], followUp: [...snapshot.queue.followUp] });
  if (snapshot.isStreaming) {
    store.setSessionState(tabId, "running");
  } else {
    store.setCompactionReason(tabId, null);
    store.setSessionState(tabId, "idle");
  }
  if (snapshot.pendingUiRequest) {
    store.setPendingUiRequest(tabId, toPendingUiRequest(snapshot.pendingUiRequest));
  } else {
    store.clearPendingUiRequest(tabId);
  }
  store.markStateLoaded(tabId);
}

/** Replaces the tab's transcript with the session's newest messages. */
export async function loadYsMessages(tabId: string, sessionId: string): Promise<void> {
  const requestId = generateId();
  const store = agentChatStore.getState();
  if (!store.recordHistoryRequest(tabId, sessionId, requestId)) return;
  const response = { requestId, sessionId };
  try {
    const wire = await fetchNewestMessages(sessionId);
    const messages = wire.flatMap((message) => {
      const mapped = toAgentMessage(message);
      return mapped ? [cloneAgentMessage(mapped)] : [];
    });
    agentChatStore.getState().replaceMessages(tabId, messages, response);
  } catch (error) {
    agentChatStore.getState().clearHistoryRequest(tabId, response);
    throw error;
  }
}

async function fetchNewestMessages(sessionId: string): Promise<AgentSessionMessage[]> {
  let messages: AgentSessionMessage[] = [];
  let beforeEntryId: string | undefined;
  for (let page = 0; page < MAX_MESSAGE_PAGES; page++) {
    const result = await getAgentSessionMessages({ sessionId, beforeEntryId, limit: MESSAGE_PAGE_SIZE });
    messages = [...result.messages, ...messages];
    beforeEntryId = result.messages[0]?.entryId;
    if (!result.hasMore || !beforeEntryId) break;
  }
  return messages;
}

/**
 * Loads the models the user can switch to. A failed first load still marks
 * the models loaded (as none), so the chat does not wait on them forever.
 */
export async function loadYsModels(tabId: string): Promise<void> {
  try {
    const models = await listAgentSessionModels();
    agentChatStore.getState().setAvailableModels(tabId, models.map(toAgentModel));
  } catch (error) {
    if (agentChatStore.getState().sessionsByTabId[tabId]?.hasLoadedModels === false) {
      agentChatStore.getState().setAvailableModels(tabId, []);
    }
    throw error;
  }
}

/** Clears the stats while a run produces tokens; a refresh in flight is discarded. */
export function invalidateYsSessionStats(tabId: string): void {
  statsSequenceByTabId.set(tabId, (statsSequenceByTabId.get(tabId) ?? 0) + 1);
  agentChatStore.getState().setSessionStats(tabId, null);
}

/** Reloads the stats; the result is dropped if a newer refresh or run started meanwhile. */
export async function refreshYsSessionStats(tabId: string, sessionId: string): Promise<void> {
  const sequence = (statsSequenceByTabId.get(tabId) ?? 0) + 1;
  statsSequenceByTabId.set(tabId, sequence);
  const requestId = `ys-stats-${sequence}`;
  agentChatStore.getState().recordSessionStatsRequest(tabId, requestId);
  const stats = await getAgentSessionStats({ sessionId });
  const session = agentChatStore.getState().sessionsByTabId[tabId];
  if (statsSequenceByTabId.get(tabId) !== sequence || session?.sessionId !== sessionId) return;
  if (session.state === "running" || session.state === "compacting") return;
  agentChatStore
    .getState()
    .setSessionStats(tabId, toSessionStats(stats, session.currentModel?.contextWindow), requestId);
}

/** Forgets a closed tab's stats sequence. */
export function clearYsSessionStats(tabId: string): void {
  statsSequenceByTabId.delete(tabId);
}
