import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { refreshAgentSessionStats } from "./agentChatPiEventShared";
import { ensurePiSession, fetchAgentMessages, fetchAgentModels, fetchAgentState } from "./agentSessionRuntime";

/**
 * Starts the Pi session of one agent chat and hydrates its state. Handles the
 * read-only sub-agent fast path (transcript streamed from the parent) and
 * classifies pre-existing rows as interrupted when a fresh process starts.
 * Reads the chat from the agent session store.
 */
export async function startAgentChatSession(sessionId: string): Promise<void> {
  const chat = agentSessionStore.getState().sessions[sessionId];
  if (!chat) return;

  if (chat.view === "subagent") {
    const parentId = chat.parentSessionId;
    const parentSession = parentId ? agentChatStore.getState().sessionsByTabId[parentId] : undefined;
    const cachedActivity = parentSession?.subagentSnapshots[sessionId]?.activity;
    const isChildFinished = parentSession?.subagentRuns[sessionId]?.isComplete;
    const isParentTrackingChild =
      !isChildFinished &&
      cachedActivity !== "terminal" &&
      cachedActivity !== "interrupted" &&
      parentSession?.state !== "error" &&
      Boolean(
        parentSession?.subagentSnapshots[sessionId] ||
          parentSession?.subagentProgressTargets.some((target) => target.childSessionId === sessionId),
      );

    if (parentId && isParentTrackingChild) {
      agentChatStore.getState().initSession(sessionId, sessionId);
      if (parentSession?.subagentSnapshots[sessionId]) {
        agentChatStore.getState().applySubagentDetailSnapshot(sessionId, parentId, sessionId);
      } else {
        agentChatStore.getState().replaceMessages(sessionId, []);
      }
      agentChatStore.getState().setAvailableModels(sessionId, []);
      agentChatStore.getState().markStateLoaded(sessionId);
      return;
    }
  }

  try {
    const { attached } = await ensurePiSession({
      sessionId,
      workspaceId: chat.workspaceId,
      cwd: chat.cwd,
      view: chat.view,
      fresh: chat.fresh,
    });

    const session = agentChatStore.getState().sessionsByTabId[sessionId];
    const isSessionLoaded = session?.hasLoadedState && session.hasLoadedMessages && session.hasLoadedModels;
    if (isSessionLoaded) {
      // React remounts reuse the live session handle. Its snapshot is still in
      // the store, so only reconnect recovery should explicitly rehydrate it.
      return;
    }

    // A fresh process means the previous owner is gone: any sub-agent rows
    // started before this moment are interrupted history, not live runs.
    // An attach means the process is still alive, so rows stay live.
    agentChatStore.getState().setSubagentSessionEndedAt(sessionId, attached ? null : Date.now());

    await fetchAgentState({ tabId: sessionId, sessionId });
    await fetchAgentMessages({ tabId: sessionId, sessionId });
    await fetchAgentModels({ tabId: sessionId, sessionId });
    await refreshAgentSessionStats(sessionId);
  } catch (error) {
    agentChatStore.getState().initSession(sessionId, sessionId);
    agentChatStore.getState().setSessionError(sessionId, getErrorMessage(error));
  }
}
