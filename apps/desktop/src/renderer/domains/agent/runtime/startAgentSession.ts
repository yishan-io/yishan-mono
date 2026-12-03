import { delay } from "@shared/async/delay";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { isAgentSessionBusy } from "../chat/agentChatTypes";
import { agentChatStore } from "../state/agentChatStore";
import { agentSessionStore } from "../state/agentSessionStore";
import { refreshAgentSessionStats } from "../subscriptions/agentChatPiEventShared";
import {
  ensurePiSession,
  fetchAgentMessages,
  fetchAgentModels,
  fetchAgentState,
  stopPiSession,
} from "./agentSessionRuntime";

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
    const isChildFinished =
      parentSession?.transcript.childRuns?.get(sessionId)?.isComplete ||
      parentSession?.finishedSubagents.some((subagent) => subagent.childSessionId === sessionId);
    const isParentTrackingChild =
      !isChildFinished &&
      cachedActivity !== "terminal" &&
      cachedActivity !== "interrupted" &&
      parentSession?.state !== "error" &&
      Boolean(
        parentSession?.subagentLiveTranscripts[sessionId] ||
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

const PROVIDER_VISIBLE_WAIT_MS = 1_500;
const PROVIDER_VISIBLE_POLL_MS = 100;
const PROVIDER_VISIBLE_POLL_ITERATIONS = Math.ceil(PROVIDER_VISIBLE_WAIT_MS / PROVIDER_VISIBLE_POLL_MS);

/**
 * Restarts one Pi session after a provider save when the new provider's models
 * stay invisible to the live session. Preserves the session id so history
 * resumes; never restarts a busy session or a session that is no longer the one
 * the provider was saved into.
 */
export async function restartAgentSessionForProvider(opts: {
  tabId: string;
  workspaceId: string;
  cwd: string;
  sessionId: string;
  providerId: string;
}): Promise<void> {
  const { tabId, workspaceId, cwd, sessionId, providerId } = opts;
  let restartAttempted = false;
  try {
    await fetchAgentModels({ tabId, sessionId });

    // fetchAgentModels resolves on the pi.send ack, before the
    // get_available_models response event populates the store, so poll the
    // store briefly instead of reading it synchronously.
    const normalizedProviderId = providerId.trim().toLowerCase();
    let providerVisible = false;
    for (let attempt = 0; attempt < PROVIDER_VISIBLE_POLL_ITERATIONS; attempt += 1) {
      const models = agentChatStore.getState().sessionsByTabId[tabId]?.availableModels ?? [];
      if (models.some((model) => model.provider?.trim().toLowerCase() === normalizedProviderId)) {
        providerVisible = true;
        break;
      }
      await delay(PROVIDER_VISIBLE_POLL_MS);
    }
    if (providerVisible) {
      return;
    }

    // Re-check live state right before the restart: a turn may have started or
    // the tab may have closed during the poll. Never kill a running turn, and
    // never restart a session that is no longer the one the provider was saved
    // into.
    const liveSession = agentChatStore.getState().sessionsByTabId[tabId];
    if (!agentSessionStore.getState().sessions[tabId] || !liveSession || isAgentSessionBusy(liveSession.state)) {
      return;
    }

    restartAttempted = true;
    await stopPiSession(tabId);
    await ensurePiSession({ sessionId, workspaceId, cwd });
    await fetchAgentState({ tabId, sessionId });
    await fetchAgentMessages({ tabId, sessionId });
    await fetchAgentModels({ tabId, sessionId });
    await refreshAgentSessionStats(sessionId);
  } catch (error) {
    const message = getErrorMessage(error);
    const sessionExists = Boolean(agentChatStore.getState().sessionsByTabId[tabId]);
    if (restartAttempted && sessionExists) {
      // The restart failed mid-way; escalate to the session error UI so the tab
      // is recoverable instead of stuck unloaded.
      agentChatStore.getState().setSessionError(tabId, message);
    } else {
      agentChatStore.getState().setTurnError(tabId, message);
    }
  }
}
