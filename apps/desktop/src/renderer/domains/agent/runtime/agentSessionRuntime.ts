import { delay } from "@shared/async/delay";
/**
 * AgentSessionRuntime — one owner for Pi session handles and lifecycle races.
 *
 * Owns the module-level `activePiSessions`/`closingSessions` maps, the
 * start/attach/stop/reopen races, and the state-hydration sends
 * (fetchAgentState / fetchAgentMessages / fetchAgentModels / stats refresh)
 * so recovery sequences can compose them without a commands↔runtime cycle.
 *
 * React mounts attach UI to this Runtime; they do not own Pi process
 * lifecycle. UI-intent commands (`features/agent/commands/agentChatCommands.ts`)
 * delegate here; the Pi event decode adapter lives in
 * `features/agent/subscriptions/agentChatEventRouter.ts` and the reduction in
 * `features/agent/subscriptions/agentChatPiEventHandler.ts`.
 *
 * Pi RPC sessions outlive React component mounts so that Strict Mode
 * double-mounts reuse the same Pi process instead of starting a second one.
 */
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import {
  attachPiSession as attachPiSessionProcedure,
  sendPiCommand as sendPiCommandProcedure,
  startPiSession as startPiSessionProcedure,
  stopPiSession as stopPiSessionProcedure,
} from "../daemon/daemonAgentProcedures";
import { agentChatStore } from "../state/agentChatStore";
import { type AgentSession, agentSessionStore } from "../state/agentSessionStore";
import { agentSettingsStore } from "../state/agentSettingsStore";
import { ensureAgentChatEventRouterReady, registerAgentChatEventRouter } from "../subscriptions/agentChatEventRouter";
import { handleAgentPiEvent } from "../subscriptions/agentChatPiEventHandler";
import { clearAgentChatSessionStatsSequence, refreshAgentSessionStats } from "../subscriptions/agentChatPiEventShared";
import { disposeAgentChatStreamBuffer, flushAgentChatStreamBuffer } from "./agentChatStreamBuffer";

/** One handle per Pi session, keyed by the session id (which is also the tab id sent to the daemon). */
type PiSessionHandle = {
  unsubscribe: (() => void) | null;
  state: "starting" | "running" | "closing";
  closeRequested: boolean;
  ownsSessionOnClose: boolean;
  /** Set by releasePiSession: the renderer drops its hold and never stops the process. */
  releaseRequested?: boolean;
  startPromise: Promise<void> | null;
};

const activePiSessions = new Map<string, PiSessionHandle>();
// closingSessions tracks in-flight pi.stop teardowns by session id so a fast
// reopen of the same history session waits for the teardown instead of racing
// it (pi.start would hit ErrSessionExists and attach to a process being killed).
const closingSessions = new Map<string, Promise<void>>();
const PI_SESSION_EXISTS_RPC_CODE = -32003;
const PI_SESSION_NOT_FOUND_RPC_CODE = -32004;
// CLOSING_SESSION_WAIT_TIMEOUT_MS bounds how long a reopen waits for an
// in-flight pi.stop of the same session id before proceeding anyway.
const CLOSING_SESSION_WAIT_TIMEOUT_MS = 6_000;

/**
 * Ensures a Pi RPC session exists for an agent chat. Idempotent — subsequent
 * calls for the same session id return the existing handle.
 *
 * Returns whether the session process was already alive (attached or reused)
 * rather than freshly started, so callers can classify pre-existing transcript
 * history as interrupted when the previous owner process is gone.
 *
 * `fresh` marks a chat that was never started: it creates the Pi session with
 * the default model. Any other session id may still run on the daemon, so it
 * attaches first and starts (Pi resumes it from its session file) only when
 * the daemon does not know it.
 */
export async function ensurePiSession(opts: {
  sessionId: string;
  workspaceId: string;
  cwd: string;
  view?: AgentSession["view"];
  fresh?: boolean;
}): Promise<{ attached: boolean }> {
  const { sessionId } = opts;
  const existing = activePiSessions.get(sessionId);
  if (existing) {
    // If Pi startup is still in flight, wait before declaring the session ready.
    // Without this, a concurrent call (e.g. React Strict Mode remount) would
    // return and immediately try to send commands before Pi exists.
    if (existing.state === "closing") {
      // The same session is being stopped (it was closed and opened again at once): wait for the
      // teardown, then start over instead of reusing the handle of a process that is going away.
      await closingSessions.get(sessionId)?.catch(() => undefined);
      if (activePiSessions.get(sessionId) === existing) activePiSessions.delete(sessionId);
      return ensurePiSession(opts);
    }
    if (existing.startPromise) {
      await existing.startPromise.catch(() => {
        // Startup failed — handle was removed. Fall through to create a new session.
      });
      if (activePiSessions.get(sessionId) !== existing) {
        return ensurePiSession(opts);
      }
    }
    return { attached: true };
  }

  agentChatStore.getState().initSession(sessionId, sessionId);
  let didAttach = false;
  const routerDispose = registerAgentChatEventRouter({
    tabId: sessionId,
    sessionId,
    onEvent: (payload) => handleAgentPiEvent(payload),
  });
  // Place a deferred startPromise on the handle before any await so that
  // stopPiSession can await it even while startup is still in flight.
  let resolveDeferredStart: (() => void) | null = null;
  const deferredStartPromise = new Promise<void>((resolve) => {
    resolveDeferredStart = resolve;
  });
  const handle: PiSessionHandle = {
    unsubscribe: routerDispose,
    state: "starting",
    closeRequested: false,
    ownsSessionOnClose: opts.view !== "subagent",
    startPromise: deferredStartPromise,
  };
  activePiSessions.set(sessionId, handle);
  await ensureAgentChatEventRouterReady();
  // A previous tab may have just been closed for this session id; wait for its
  // teardown to finish so pi.start spawns a fresh process instead of falling
  // back to attaching to a process that is being killed.
  await closingSessions.get(sessionId)?.catch(() => undefined);
  const startPiSession = async (): Promise<{ sessionId: string } | { ok: boolean }> => {
    // Unhydrated settings are not an absent preference. Keep this await within
    // the startup promise so failures follow the same handle cleanup path.
    if (opts.fresh && !agentSettingsStore.persist.hasHydrated()) {
      await agentSettingsStore.persist.rehydrate();
    }
    const defaultModel = opts.fresh ? agentSettingsStore.getState().defaultModel : undefined;
    return await startPiSessionProcedure({
      ...defaultModel,
      sessionId,
      tabId: sessionId,
      paneId: `pane-${sessionId}`,
      workspaceId: opts.workspaceId,
      cwd: opts.cwd,
    });
  };
  const attachSession = () =>
    attachPiSessionProcedure({ sessionId, tabId: sessionId, workspaceId: opts.workspaceId, cwd: opts.cwd });

  const attachOrStart = async (): Promise<unknown> => {
    if (opts.fresh) return await startPiSession();
    try {
      const attached = await attachSession();
      didAttach = true;
      return attached;
    } catch (error) {
      if (!isPiSessionNotFoundError(error)) throw error;
      return await startPiSession().catch(async (startError) => {
        // Started by someone else in between: attach to it after all.
        if (!isPiSessionAlreadyRunningError(startError)) throw startError;
        didAttach = true;
        return await attachSession();
      });
    }
  };

  const startPromise = attachOrStart()
    .then(async () => {
      handle.startPromise = null;
      // Whoever starts the process stops it: a subagent detail that had to start the child's
      // process (to read a finished child's transcript) owns it; one that attached does not.
      if (!didAttach && !handle.releaseRequested) handle.ownsSessionOnClose = true;
      if (opts.fresh) agentSessionStore.getState().update(sessionId, { fresh: undefined });

      if (handle.closeRequested) {
        if (handle.ownsSessionOnClose) {
          await closePiSessionHandle(sessionId, handle);
        } else {
          releasePiSessionHandle(sessionId, handle);
        }
        return;
      }

      handle.state = "running";
    })
    .catch((error) => {
      handle.unsubscribe?.();
      if (activePiSessions.get(sessionId) === handle) {
        activePiSessions.delete(sessionId);
      }
      throw error;
    });

  // Resolve the deferred startPromise when the real startPromise settles.
  startPromise.then(
    () => resolveDeferredStart?.(),
    () => resolveDeferredStart?.(),
  );
  await startPromise;
  return { attached: didAttach };
}

/** Drops one local Pi-session handle so future startup can recreate or reattach it. */
export function clearPiSessionHandle(tabId: string): void {
  const session = activePiSessions.get(tabId);
  session?.unsubscribe?.();
  activePiSessions.delete(tabId);
}

/** Rebinds one live Pi session to the current daemon WebSocket connection. */
export async function reattachPiSession(tabId: string): Promise<void> {
  const session = activePiSessions.get(tabId);
  if (!session || session.state === "closing") {
    return;
  }

  const chat = agentSessionStore.getState().sessions[tabId];
  await attachPiSessionProcedure({
    sessionId: tabId,
    tabId,
    workspaceId: chat?.workspaceId,
    cwd: chat?.cwd,
  });
  // Events can be missed while disconnected. Let the immediately following
  // get_state response establish the current idle/running/compacting phase.
  agentChatStore.getState().setSessionState(tabId, "starting");
}

/**
 * Stops the Pi RPC session of a chat. Called when the user closes its tab; reads
 * the chat synchronously, so the caller may remove it right after the call.
 */
export async function stopPiSession(tabId: string): Promise<void> {
  flushAgentChatStreamBuffer(tabId);
  disposeAgentChatStreamBuffer(tabId);

  const isReadOnlySubagentView = agentSessionStore.getState().sessions[tabId]?.view === "subagent";
  const session = activePiSessions.get(tabId);
  if (!session) {
    if (!isReadOnlySubagentView) {
      const stopPromise = Promise.resolve(stopPiSessionProcedure({ sessionId: tabId })).catch(() => {});
      trackClosingSession(tabId, stopPromise);
      await stopPromise;
    }

    agentChatStore.getState().removeSession(tabId);
    clearAgentChatSessionStatsSequence(tabId);
    return;
  }

  session.closeRequested = true;
  session.unsubscribe?.();
  session.unsubscribe = null;

  if (session.startPromise) {
    await session.startPromise.catch(() => {});
  }

  if (activePiSessions.get(tabId) !== session) {
    agentChatStore.getState().removeSession(tabId);
    clearAgentChatSessionStatsSequence(tabId);
    return;
  }

  if (!session.ownsSessionOnClose) {
    releasePiSessionHandle(tabId, session);
    return;
  }

  await closePiSessionHandle(tabId, session);
}

/**
 * Drops the renderer's hold on a session without stopping it: its workspace
 * closed (the daemon stops the session itself) or left the current scope (an
 * organization switch; the session keeps running and is attached again later).
 */
export function releasePiSession(tabId: string): void {
  flushAgentChatStreamBuffer(tabId);
  disposeAgentChatStreamBuffer(tabId);
  const session = activePiSessions.get(tabId);
  if (!session) {
    agentChatStore.getState().removeSession(tabId);
    return;
  }
  // A start still in flight finishes by releasing, not stopping.
  session.ownsSessionOnClose = false;
  session.releaseRequested = true;
  session.closeRequested = true;
  session.unsubscribe?.();
  session.unsubscribe = null;
  if (!session.startPromise) releasePiSessionHandle(tabId, session);
}

/** Fetches available models from the pi session. Result arrives via agent.pi.event. */
export async function fetchAgentModels(opts: {
  tabId: string;
  sessionId: string;
}): Promise<void> {
  await sendPiCommandProcedure({
    sessionId: opts.sessionId,
    command: { type: "get_available_models" },
  });
}

/** Fetches session state (model, thinkingLevel) from the pi session. */
export async function fetchAgentState(opts: {
  tabId: string;
  sessionId: string;
}): Promise<void> {
  await sendPiCommandProcedure({
    sessionId: opts.sessionId,
    command: { type: "get_state" },
  });
}

/** Fetches all conversation messages from the pi session. */
export async function fetchAgentMessages(opts: {
  tabId: string;
  sessionId: string;
}): Promise<void> {
  const requestId = generateId();
  if (!agentChatStore.getState().recordHistoryRequest(opts.tabId, opts.sessionId, requestId)) return;
  try {
    await sendPiCommandProcedure({
      sessionId: opts.sessionId,
      command: { type: "get_messages", id: requestId },
    });
  } catch (error) {
    agentChatStore.getState().clearHistoryRequest(opts.tabId, { requestId, sessionId: opts.sessionId });
    throw error;
  }
}

/**
 * Recovers one agent chat after a daemon reconnect: reattaches the live
 * session, rehydrates state/messages/models/stats, and falls back to a fresh
 * start when the daemon no longer holds the session. Owned by the Runtime so
 * React mounts never run the recovery race themselves.
 */
export async function recoverAgentSessionAfterReconnect(opts: {
  sessionId: string;
  workspaceId: string;
  cwd: string;
  view: AgentSession["view"];
}): Promise<void> {
  const { sessionId } = opts;
  const hydrate = async () => {
    await fetchAgentState({ tabId: sessionId, sessionId });
    await fetchAgentMessages({ tabId: sessionId, sessionId });
    await fetchAgentModels({ tabId: sessionId, sessionId });
    await refreshAgentSessionStats(sessionId);
  };
  try {
    await reattachPiSession(sessionId);
    // The process survived the connection drop; rows stay live.
    agentChatStore.getState().setSubagentSessionEndedAt(sessionId, null);
    await hydrate();
  } catch {
    // The daemon no longer holds the session (e.g. it was re-run and started
    // fresh). Drop the stale handle and re-start the session so the tab heals
    // itself instead of staying broken.
    clearPiSessionHandle(sessionId);
    try {
      const { attached } = await ensurePiSession(opts);
      // Fresh start resets the session; classify pre-existing rows as
      // interrupted when the previous process is gone.
      agentChatStore.getState().setSubagentSessionEndedAt(sessionId, attached ? null : Date.now());
      await hydrate();
    } catch (recoveryError) {
      agentChatStore.getState().setSessionError(sessionId, getErrorMessage(recoveryError));
    }
  }
}

// ─── Private helpers ──────────────────────────────────────────────────────────

function isPiSessionNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === PI_SESSION_NOT_FOUND_RPC_CODE;
}

function isPiSessionAlreadyRunningError(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error && error.code === PI_SESSION_EXISTS_RPC_CODE) {
    return true;
  }

  return getErrorMessage(error).includes("agent session already exists");
}

/** Records an in-flight pi.stop so a concurrent reopen can await it. */
function trackClosingSession(sessionId: string, stopPromise: Promise<unknown>): void {
  // Bound the wait: a hung stop RPC (transport timeout is 30s) must not stall
  // reopens of the same session id; the daemon serializes start-during-stop
  // itself, so the frontend only needs a responsive fast path.
  const tracked = Promise.race([stopPromise.then(() => undefined), delay(CLOSING_SESSION_WAIT_TIMEOUT_MS)]).catch(
    () => undefined,
  );
  closingSessions.set(sessionId, tracked);
  void tracked.finally(() => {
    if (closingSessions.get(sessionId) === tracked) {
      closingSessions.delete(sessionId);
    }
  });
}

function releasePiSessionHandle(tabId: string, session: PiSessionHandle): void {
  if (activePiSessions.get(tabId) === session) {
    activePiSessions.delete(tabId);
  }
  agentChatStore.getState().removeSession(tabId);
  clearAgentChatSessionStatsSequence(tabId);
}

async function closePiSessionHandle(tabId: string, session: PiSessionHandle): Promise<void> {
  if (session.state === "closing") {
    return;
  }

  session.state = "closing";

  const stopPromise = Promise.resolve(stopPiSessionProcedure({ sessionId: tabId })).catch(() => {});
  trackClosingSession(tabId, stopPromise);
  await stopPromise;

  if (activePiSessions.get(tabId) === session) {
    activePiSessions.delete(tabId);
  }
  agentChatStore.getState().removeSession(tabId);
  clearAgentChatSessionStatsSequence(tabId);
}
