import { bindAgentChatTabSession, tabStore } from "@renderer/domains/workbench";
import { delay } from "@shared/async/delay";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { getAgentSessionErrorReason } from "../daemon/agentSessionErrors";
import { attachAgentSession, startAgentSession, stopAgentSession } from "../daemon/daemonAgentSessionProcedures";
import { AGENT_SESSION_PROTOCOL, type AgentSessionSnapshot } from "../daemon/daemonAgentSessionTypes";
import { agentChatStore } from "../state/agentChatStore";
import { agentSettingsStore } from "../state/agentSettingsStore";
import { applyYsSessionEvent } from "../subscriptions/ysSessionEventHandler";
import { registerYsSessionEventRoute } from "../subscriptions/ysSessionEventRouter";
import { disposeAgentChatStreamBuffer, flushAgentChatStreamBuffer } from "./agentChatStreamBuffer";
import { YsEventSequencer } from "./ysEventSequencer";
import {
  applyYsSnapshot,
  clearYsSessionStats,
  invalidateYsSessionStats,
  loadYsMessages,
  loadYsModels,
  refreshYsSessionStats,
} from "./ysSessionHydration";

/**
 * YsSessionRuntime — owns the Yishan agent's session handles per tab: start
 * or resume, event ordering, reattach after a reconnect, and stop. Handles
 * outlive React mounts, so a remount reuses the running session.
 */

type YsSessionHandle = {
  tabId: string;
  sessionId: string;
  workspaceId: string;
  sequencer: YsEventSequencer;
  unsubscribe: (() => void) | null;
  state: "starting" | "running" | "closing";
  closeRequested: boolean;
  startPromise: Promise<void> | null;
  resyncPromise: Promise<void> | null;
};

/** Input to open a tab's session. */
export type EnsureYsSessionInput = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  /** Resumes this stored session; absent starts a new one. */
  sessionId?: string;
  paneId?: string;
};

const handles = new Map<string, YsSessionHandle>();
// Stops in flight by session id, so reopening a session waits for its stop.
const closingSessions = new Map<string, Promise<void>>();
const CLOSING_SESSION_WAIT_TIMEOUT_MS = 6_000;

/** Returns the live session id of a tab, if it has a handle. */
export function getYsSessionId(tabId: string): string | undefined {
  return handles.get(tabId)?.sessionId;
}

/**
 * Opens the tab's session once; concurrent calls share the start. Resolves
 * after the session's state and transcript are loaded.
 */
export async function ensureYsSession(opts: EnsureYsSessionInput): Promise<{ sessionId: string }> {
  const existing = handles.get(opts.tabId);
  if (existing) {
    await existing.startPromise?.catch(() => undefined);
    if (handles.get(opts.tabId) !== existing) {
      return ensureYsSession(opts);
    }
    return { sessionId: existing.sessionId };
  }
  const requestedSessionId = opts.sessionId?.trim();
  const handle = createHandle(opts.tabId, requestedSessionId || generateId(), opts.workspaceId);
  agentChatStore.getState().initSession(opts.tabId, handle.sessionId);
  handles.set(opts.tabId, handle);
  const startPromise = openHandle(handle, opts, Boolean(requestedSessionId));
  handle.startPromise = startPromise;
  await startPromise;
  return { sessionId: handle.sessionId };
}

/** Stops the tab's session and drops its chat state. Called when the tab closes. */
export async function stopYsSession(tabId: string): Promise<void> {
  flushAgentChatStreamBuffer(tabId);
  disposeAgentChatStreamBuffer(tabId);
  const handle = handles.get(tabId);
  if (!handle) {
    const sessionId = agentChatStore.getState().sessionsByTabId[tabId]?.sessionId ?? tabSessionId(tabId);
    if (sessionId) {
      await trackClosing(sessionId, stopAgentSession({ sessionId }));
    }
    forgetTab(tabId);
    return;
  }
  handle.closeRequested = true;
  handle.unsubscribe?.();
  handle.unsubscribe = null;
  await handle.startPromise?.catch(() => undefined);
  if (handles.get(tabId) === handle) {
    await closeHandle(handle);
  } else {
    forgetTab(tabId);
  }
}

/**
 * Recovers a tab after the daemon connection came back: reattaches and fills
 * the missed events (or reloads), and resumes the stored session when the
 * daemon no longer has it open.
 */
export async function recoverYsSessionAfterReconnect(
  opts: EnsureYsSessionInput & { sessionId: string },
): Promise<void> {
  const handle = handles.get(opts.tabId);
  try {
    if (!handle || handle.state === "closing") {
      await ensureYsSession(opts);
      return;
    }
    await resync(handle);
    void loadYsModels(opts.tabId).catch(warn("models"));
  } catch (error) {
    if (handle && getAgentSessionErrorReason(error) === "SESSION_NOT_FOUND") {
      dropHandle(handle);
      await ensureYsSession(opts).catch((resumeError) => {
        agentChatStore.getState().setSessionError(opts.tabId, getErrorMessage(resumeError));
      });
      return;
    }
    agentChatStore.getState().setSessionError(opts.tabId, getErrorMessage(error));
  }
}

// ─── handle lifecycle ────────────────────────────────────────────────────────

function createHandle(tabId: string, sessionId: string, workspaceId: string): YsSessionHandle {
  const handle: YsSessionHandle = {
    tabId,
    sessionId,
    workspaceId,
    unsubscribe: null,
    state: "starting",
    closeRequested: false,
    startPromise: null,
    resyncPromise: null,
    sequencer: new YsEventSequencer(
      (envelope) =>
        applyYsSessionEvent(tabId, envelope.event, {
          refreshStats: () => void refreshYsSessionStats(tabId, sessionId).catch(warn("stats")),
          invalidateStats: () => invalidateYsSessionStats(tabId),
        }),
      () => {
        void resync(handle).catch((error) => agentChatStore.getState().setSessionError(tabId, getErrorMessage(error)));
      },
    ),
  };
  handle.unsubscribe = registerYsSessionEventRoute({
    tabId,
    sessionId,
    onEnvelope: (envelope) => handle.sequencer.push(envelope),
  });
  return handle;
}

async function openHandle(handle: YsSessionHandle, opts: EnsureYsSessionInput, resume: boolean): Promise<void> {
  await closingSessions.get(handle.sessionId);
  let snapshot: AgentSessionSnapshot;
  try {
    snapshot = await startOrAttach(handle, opts, resume);
  } catch (error) {
    dropHandle(handle);
    throw error;
  }
  handle.startPromise = null;
  bindAgentChatTabSession({ tabId: handle.tabId, sessionId: handle.sessionId });
  if (handle.closeRequested) {
    await closeHandle(handle);
    return;
  }
  handle.state = "running";
  applyYsSnapshot(handle.tabId, snapshot);
  try {
    if (resume) {
      await loadYsMessages(handle.tabId, handle.sessionId);
    } else {
      agentChatStore.getState().replaceMessages(handle.tabId, []);
    }
    await loadYsModels(handle.tabId).catch(warn("models"));
  } finally {
    handle.sequencer.finishResync(snapshot.seq);
  }
  if (resume) {
    void refreshYsSessionStats(handle.tabId, handle.sessionId).catch(warn("stats"));
  }
}

/** Starts the session; a resumed session another tab or window already opened is attached instead. */
async function startOrAttach(
  handle: YsSessionHandle,
  opts: EnsureYsSessionInput,
  resume: boolean,
): Promise<AgentSessionSnapshot> {
  const input = {
    protocol: AGENT_SESSION_PROTOCOL,
    sessionId: handle.sessionId,
    tabId: handle.tabId,
    paneId: opts.paneId?.trim() || `pane-${handle.tabId}`,
    workspaceId: opts.workspaceId,
    cwd: opts.cwd,
  };
  try {
    const model = resume ? undefined : await defaultModel();
    if (!model) {
      return await startAgentSession(input);
    }
    return await startAgentSession({ ...input, model }).catch((error) => {
      const reason = getAgentSessionErrorReason(error);
      if (reason !== "MODEL_NOT_FOUND" && reason !== "PROVIDER_NOT_CONFIGURED") throw error;
      return startAgentSession(input);
    });
  } catch (error) {
    if (!resume || getAgentSessionErrorReason(error) !== "SESSION_EXISTS") throw error;
    const result = await attachAgentSession({
      protocol: AGENT_SESSION_PROTOCOL,
      sessionId: handle.sessionId,
      tabId: handle.tabId,
      workspaceId: opts.workspaceId,
    });
    return result.snapshot;
  }
}

async function defaultModel(): Promise<{ provider: string; id: string } | undefined> {
  if (!agentSettingsStore.persist.hasHydrated()) {
    await agentSettingsStore.persist.rehydrate();
  }
  const model = agentSettingsStore.getState().defaultModel;
  return model ? { provider: model.provider, id: model.modelId } : undefined;
}

/** Reattaches and applies the events missed since the last handled seq; reloads when they are gone. */
function resync(handle: YsSessionHandle): Promise<void> {
  handle.resyncPromise ??= (async () => {
    handle.sequencer.beginResync();
    try {
      const { snapshot, replay } = await attachAgentSession({
        protocol: AGENT_SESSION_PROTOCOL,
        sessionId: handle.sessionId,
        tabId: handle.tabId,
        workspaceId: handle.workspaceId,
        afterSeq: handle.sequencer.seq,
      });
      applyYsSnapshot(handle.tabId, snapshot);
      if (replay) {
        handle.sequencer.finishResync(null, replay);
        return;
      }
      await loadYsMessages(handle.tabId, handle.sessionId);
      handle.sequencer.finishResync(snapshot.seq);
      void refreshYsSessionStats(handle.tabId, handle.sessionId).catch(warn("stats"));
    } finally {
      handle.resyncPromise = null;
    }
  })();
  return handle.resyncPromise;
}

async function closeHandle(handle: YsSessionHandle): Promise<void> {
  if (handle.state === "closing") return;
  handle.state = "closing";
  handle.unsubscribe?.();
  handle.unsubscribe = null;
  await trackClosing(handle.sessionId, stopAgentSession({ sessionId: handle.sessionId }));
  if (handles.get(handle.tabId) === handle) {
    handles.delete(handle.tabId);
  }
  forgetTab(handle.tabId);
}

/** Drops a handle without stopping its session. */
function dropHandle(handle: YsSessionHandle): void {
  handle.unsubscribe?.();
  handle.unsubscribe = null;
  if (handles.get(handle.tabId) === handle) {
    handles.delete(handle.tabId);
  }
}

function forgetTab(tabId: string): void {
  agentChatStore.getState().removeSession(tabId);
  clearYsSessionStats(tabId);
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

function tabSessionId(tabId: string): string | undefined {
  const tab = tabStore.getState().tabs.find((candidate) => candidate.id === tabId);
  return tab?.kind === "agent-chat" ? tab.data.sessionId : undefined;
}

function warn(what: string): (error: unknown) => void {
  return (error) => console.warn(`Failed to load the agent session ${what}`, error);
}
