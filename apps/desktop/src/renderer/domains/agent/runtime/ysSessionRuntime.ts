import { getPreference } from "@renderer/domains/preferences";
import { daemonClient } from "@renderer/transport/daemon";
import { subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { delay } from "@shared/async/delay";
import type { AgentSessionEventEnvelope } from "@shared/contracts/agentSession";
import type { ModelRef, SessionSnapshot } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { chatPreference } from "../queries/chatPreference";
import { agentChatStore } from "../state/agentChatStore";
import { type AgentSession, agentSessionStore } from "../state/agentSessionStore";
import { disposeAgentChatStreamBuffer, flushAgentChatStreamBuffer } from "./agentChatStreamBuffer";
import { getAgentSessionErrorReason } from "./agentSessionErrors";
import { YsEventSequencer } from "./ysEventSequencer";
import { applyYsSessionEvent } from "./ysSessionEventHandler";
import {
  applyYsSnapshot,
  clearYsSessionStats,
  invalidateYsSessionStats,
  loadYsMessages,
  loadYsModels,
  refreshYsSessionStats,
} from "./ysSessionHydration";

/**
 * YsSessionRuntime — owns the Yishan agent's session handles: start or resume,
 * event ordering, reattach after a reconnect, and stop. Handles outlive React
 * mounts, so a remount reuses the running session.
 */

type YsSessionHandle = {
  sessionId: string;
  workspaceId: string;
  sequencer: YsEventSequencer;
  unsubscribe: (() => void) | null;
  state: "starting" | "running" | "closing";
  /** The chat went away while it started: the start ends by stopping the session, or only by letting it go. */
  closeRequested: "stop" | "release" | null;
  startPromise: Promise<void> | null;
  resyncPromise: Promise<void> | null;
};

/** Protocol version this desktop speaks. */
const AGENT_SESSION_PROTOCOL = 1;

const handles = new Map<string, YsSessionHandle>();
// Stops in flight by session id, so reopening a session waits for its stop.
const closingSessions = new Map<string, Promise<void>>();
const CLOSING_SESSION_WAIT_TIMEOUT_MS = 6_000;

/** Opens the chat's session and loads it; a failure puts the chat in error. */
export async function startYsChatSession(sessionId: string): Promise<void> {
  const chat = agentSessionStore.getState().sessions[sessionId];
  if (!chat) return;
  try {
    await ensureYsSession(chat);
  } catch (error) {
    // Closed while it started: nothing shows the error.
    if (!agentSessionStore.getState().sessions[sessionId]) return;
    agentChatStore.getState().initSession(sessionId, sessionId);
    agentChatStore.getState().setSessionError(sessionId, getErrorMessage(error));
  }
}

/**
 * Stops the chat's session and drops its chat state. Called when the user closes the chat. Closing a
 * subagent's view only lets it go: its run goes on, and its parent stops it.
 */
export async function stopYsSession(sessionId: string): Promise<void> {
  if (agentSessionStore.getState().sessions[sessionId]?.view === "subagent") {
    releaseYsSession(sessionId);
    return;
  }

  flushAgentChatStreamBuffer(sessionId);
  disposeAgentChatStreamBuffer(sessionId);
  const handle = handles.get(sessionId);
  if (!handle) {
    await trackClosing(sessionId, daemonClient.call("agentSession.stop", { sessionId }));
    forgetChat(sessionId);
    return;
  }
  handle.closeRequested = "stop";
  unsubscribe(handle);
  // Only when it starts: a running session must count as closing at once.
  if (handle.startPromise) await handle.startPromise.catch(() => undefined);
  if (handles.get(sessionId) === handle) {
    await closeHandle(handle);
  } else {
    forgetChat(sessionId);
  }
}

/**
 * Drops the renderer's hold on a session without stopping it: its workspace
 * closed, and the daemon stops the session itself.
 */
export function releaseYsSession(sessionId: string): void {
  flushAgentChatStreamBuffer(sessionId);
  disposeAgentChatStreamBuffer(sessionId);
  const handle = handles.get(sessionId);
  if (handle?.startPromise) {
    // The start in flight finishes by releasing.
    handle.closeRequested = "release";
    unsubscribe(handle);
    return;
  }

  dropYsSessionHandle(sessionId);
  forgetChat(sessionId);
}

/** Drops a chat's handle without stopping its session, so the next start resumes it. */
export function dropYsSessionHandle(sessionId: string): void {
  const handle = handles.get(sessionId);
  if (handle) dropHandle(handle);
}

/**
 * Recovers a chat after the daemon connection came back: reattaches and fills
 * the missed events (or reloads), and resumes the stored session when the
 * daemon no longer has it open.
 */
export async function recoverYsChatSession(sessionId: string): Promise<void> {
  const chat = agentSessionStore.getState().sessions[sessionId];
  if (!chat) return;
  const handle = handles.get(sessionId);
  try {
    if (!handle || handle.state === "closing") {
      await ensureYsSession(chat);
      return;
    }
    // A start in flight may have lost its connection; it fails or finishes first.
    await handle.startPromise?.catch(() => undefined);
    if (handles.get(sessionId) !== handle) {
      await ensureYsSession(chat);
      return;
    }
    await resync(handle);
    void loadYsModels(sessionId).catch(warn("models"));
  } catch (error) {
    if (handle && getAgentSessionErrorReason(error) === "SESSION_NOT_FOUND") {
      dropHandle(handle);
      await startYsChatSession(sessionId);
      return;
    }
    agentChatStore.getState().setSessionError(sessionId, getErrorMessage(error));
  }
}

// ─── handle lifecycle ────────────────────────────────────────────────────────

/**
 * Opens the chat's session once; concurrent calls share the start. Resolves
 * after the session's state and transcript are loaded.
 */
async function ensureYsSession(chat: AgentSession): Promise<void> {
  const existing = handles.get(chat.id);
  if (existing) {
    if (existing.state === "closing") {
      await closingSessions.get(chat.id);
      dropHandle(existing);
      return ensureYsSession(chat);
    }
    await existing.startPromise?.catch(() => undefined);
    if (handles.get(chat.id) !== existing) {
      return ensureYsSession(chat);
    }
    return;
  }
  const handle = createHandle(chat);
  agentChatStore.getState().initSession(chat.id, chat.id);
  handles.set(chat.id, handle);
  handle.startPromise = openHandle(handle, chat).finally(() => {
    handle.startPromise = null;
  });
  await handle.startPromise;
}

function createHandle({ id: sessionId, workspaceId }: AgentSession): YsSessionHandle {
  const handle: YsSessionHandle = {
    sessionId,
    workspaceId,
    unsubscribe: null,
    state: "starting",
    closeRequested: null,
    startPromise: null,
    resyncPromise: null,
    sequencer: new YsEventSequencer(
      (envelope) =>
        applyYsSessionEvent(sessionId, envelope.event, {
          refreshStats: () => void refreshYsSessionStats(sessionId).catch(warn("stats")),
          invalidateStats: () => invalidateYsSessionStats(sessionId),
          subagentRunning: reopenSubagentView,
        }),
      () => {
        void resync(handle).catch((error) =>
          agentChatStore.getState().setSessionError(sessionId, getErrorMessage(error)),
        );
      },
    ),
  };
  handle.unsubscribe = subscribeDaemonEvent("agent.session.event", (envelope) => {
    if (envelope.sessionId === sessionId) handle.sequencer.push(envelope);
  });
  return handle;
}

async function openHandle(handle: YsSessionHandle, chat: AgentSession): Promise<void> {
  const { sessionId } = handle;
  await closingSessions.get(sessionId);
  let snapshot: SessionSnapshot;
  try {
    snapshot = await startOrAttach(chat);
  } catch (error) {
    dropHandle(handle);
    if (handle.closeRequested) forgetChat(sessionId);
    throw error;
  }

  if (chat.fresh) agentSessionStore.getState().update(sessionId, { fresh: undefined });
  if (await endIfClosed(handle)) return;
  handle.state = "running";
  applyYsSnapshot(sessionId, snapshot);
  try {
    if (chat.fresh) {
      agentChatStore.getState().replaceMessages(sessionId, []);
    } else {
      await loadYsMessages(sessionId);
    }
    await loadYsModels(sessionId).catch(warn("models"));
  } catch (error) {
    // The session is open but not shown; without its handle the next start attaches and loads it again.
    dropHandle(handle);
    throw error;
  }

  if (await endIfClosed(handle)) return;
  handle.sequencer.finishResync(snapshot.seq);
  if (!chat.fresh) {
    void refreshYsSessionStats(sessionId).catch(warn("stats"));
  }
}

/**
 * Shows a run that started in a child whose view is open: a continued run
 * works in a session opened again, so the view opens it again too.
 */
function reopenSubagentView(childSessionId: string): void {
  const chat = agentSessionStore.getState().sessions[childSessionId];
  const handle = handles.get(childSessionId);
  if (chat?.view !== "subagent" || handle?.startPromise) return;
  if (handle) dropHandle(handle);
  void startYsChatSession(childSessionId);
}

/** Ends a start whose chat went away meanwhile. */
async function endIfClosed(handle: YsSessionHandle): Promise<boolean> {
  if (handle.closeRequested === "stop") {
    await closeHandle(handle);
  } else if (handle.closeRequested === "release") {
    dropHandle(handle);
    forgetChat(handle.sessionId);
  }
  return handle.closeRequested !== null;
}

/** Starts the session; one that is already open (a restored chat, another window) is attached instead. */
async function startOrAttach(chat: AgentSession): Promise<SessionSnapshot> {
  if (chat.view === "subagent") return await openSubagent(chat);
  if (chat.view === "scheduled") return await openScheduledRun(chat);
  const input = {
    protocol: AGENT_SESSION_PROTOCOL,
    sessionId: chat.id,
    tabId: chat.id,
    paneId: `pane-${chat.id}`,
    workspaceId: chat.workspaceId,
    cwd: chat.cwd,
  };
  try {
    const model = chat.fresh ? await defaultModel() : undefined;
    if (!model) {
      return await daemonClient.call("agentSession.start", input);
    }
    return await daemonClient.call("agentSession.start", { ...input, model }).catch((error) => {
      const reason = getAgentSessionErrorReason(error);
      if (reason !== "MODEL_NOT_FOUND" && reason !== "PROVIDER_NOT_CONFIGURED") throw error;
      return daemonClient.call("agentSession.start", input);
    });
  } catch (error) {
    if (getAgentSessionErrorReason(error) !== "SESSION_EXISTS") throw error;
    const { snapshot } = await daemonClient.call("agentSession.attach", {
      protocol: AGENT_SESSION_PROTOCOL,
      sessionId: chat.id,
      tabId: chat.id,
      workspaceId: chat.workspaceId,
    });
    return snapshot;
  }
}

/** Shows a subagent's session: the parent's run of it, at work or finished. It is never started here. */
async function openSubagent(chat: AgentSession): Promise<SessionSnapshot> {
  if (!chat.parentSessionId) throw new Error("A subagent view needs its parent chat.");
  const { snapshot } = await daemonClient.call("agentSession.openSubagent", {
    protocol: AGENT_SESSION_PROTOCOL,
    sessionId: chat.parentSessionId,
    childSessionId: chat.id,
    tabId: chat.id,
  });
  return snapshot;
}

/** Opens a scheduled job run's session read-only: attached while it runs, from its transcript after. */
async function openScheduledRun(chat: AgentSession): Promise<SessionSnapshot> {
  const { snapshot } = await daemonClient.call("agentSession.openScheduled", {
    protocol: AGENT_SESSION_PROTOCOL,
    sessionId: chat.id,
    tabId: chat.id,
    workspaceId: chat.workspaceId,
    cwd: chat.cwd,
  });
  return snapshot;
}

async function defaultModel(): Promise<ModelRef | undefined> {
  const { defaultModel: model } = await getPreference(chatPreference);
  return model ? { provider: model.provider, id: model.modelId } : undefined;
}

/** Reattaches and applies the events missed since the last handled seq; reloads when they are gone. */
function resync(handle: YsSessionHandle): Promise<void> {
  handle.resyncPromise ??= (async () => {
    const { sessionId, workspaceId, sequencer } = handle;
    sequencer.beginResync();
    try {
      const { snapshot, replay, isReplayComplete } = await daemonClient.call("agentSession.attach", {
        protocol: AGENT_SESSION_PROTOCOL,
        sessionId,
        tabId: sessionId,
        workspaceId,
        afterSeq: sequencer.seq,
      });
      applyYsSnapshot(sessionId, snapshot);
      if (isReplayComplete) {
        sequencer.finishResync(null, replay as AgentSessionEventEnvelope[]);
        return;
      }
      await loadYsMessages(sessionId);
      sequencer.finishResync(snapshot.seq);
      void refreshYsSessionStats(sessionId).catch(warn("stats"));
    } finally {
      handle.resyncPromise = null;
    }
  })();
  return handle.resyncPromise;
}

async function closeHandle(handle: YsSessionHandle): Promise<void> {
  if (handle.state === "closing") return;
  handle.state = "closing";
  unsubscribe(handle);
  const { sessionId } = handle;
  await trackClosing(sessionId, daemonClient.call("agentSession.stop", { sessionId }));
  if (handles.get(sessionId) !== handle) return;
  handles.delete(sessionId);
  forgetChat(sessionId);
}

function dropHandle(handle: YsSessionHandle): void {
  unsubscribe(handle);
  if (handles.get(handle.sessionId) === handle) {
    handles.delete(handle.sessionId);
  }
}

function unsubscribe(handle: YsSessionHandle): void {
  handle.unsubscribe?.();
  handle.unsubscribe = null;
}

function forgetChat(sessionId: string): void {
  agentChatStore.getState().removeSession(sessionId);
  clearYsSessionStats(sessionId);
}

/** Awaits a stop, bounded, and lets a reopen of the same session wait for it. */
async function trackClosing(sessionId: string, stop: Promise<unknown>): Promise<void> {
  const tracked = Promise.race([stop.then(() => undefined), delay(CLOSING_SESSION_WAIT_TIMEOUT_MS)]).catch(
    () => undefined,
  );
  closingSessions.set(sessionId, tracked);
  await tracked;
  if (closingSessions.get(sessionId) === tracked) {
    closingSessions.delete(sessionId);
  }
}

function warn(what: string): (error: unknown) => void {
  return (error) => console.warn(`Failed to load the agent session ${what}`, error);
}
